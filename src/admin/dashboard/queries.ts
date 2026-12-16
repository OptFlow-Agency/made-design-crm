import type { Payload, Where } from 'payload'

import { sql } from '@payloadcms/db-postgres'
import { canRead } from '@/access/modules'
import { checkRole } from '@/access/utilities'
import { idOf } from '@/utilities/ids'
import { DEFAULT_LOW_STOCK } from '@/utilities/pricing'
import type { Order, Tenant, User } from '@/payload-types'

export const RANGES = { '7d': 7, '30d': 30, '90d': 90 } as const
export type RangeKey = keyof typeof RANGES
export const parseRange = (v: unknown): RangeKey => (typeof v === 'string' && v in RANGES ? (v as RangeKey) : '30d')

/** Orders that no longer count as sales. */
const VOID = ['cancelled', 'returned']
const DAY = 86_400_000

export type Day = { date: string; revenue: number; orders: number }
export type RecentOrder = Pick<Order, 'id' | 'orderNumber' | 'firstName' | 'lastName' | 'createdAt' | 'total' | 'status' | 'paymentStatus' | 'currency'>
export type StockAlert = { id: string; title: string; sku: string | null; quantity: number; status: 'low_stock' | 'out_of_stock' }

type Ctx = { payload: Payload; user: User; tenant: Tenant }
// Direct aggregate queries must enforce module access AND membership before touching tenant rows.
function authorize(user: User, tenant: Tenant, collection: 'orders' | 'products') {
  if (checkRole(['admin'], user)) return
  if (!canRead(user, collection) || !user.tenants?.some(row => idOf(row.tenant) === tenant.id)) {
    throw new Error('No access to this store')
  }
}

const scope = (tenant: Tenant): Where => ({ tenant: { equals: tenant.id } })
const dayKey = (d: Date) => d.toISOString().slice(0, 10)

/** Revenue and order counts per day for the range, plus the same totals for the period before it (for a real comparison). */
export async function loadSales({ payload, user, tenant }: Ctx, days: number) {
  const todayStart = new Date(); todayStart.setUTCHours(0, 0, 0, 0)
  const start = new Date(todayStart.getTime() - (days - 1) * DAY)
  const prevStart = new Date(start.getTime() - days * DAY)

  authorize(user, tenant, 'orders')
  const { rows } = await payload.db.drizzle.execute(sql`
    SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
           count(*)::int AS orders, coalesce(sum(total), 0) AS revenue
    FROM orders WHERE tenant_id = ${tenant.id}
      AND created_at >= ${prevStart.toISOString()} AND status NOT IN ('cancelled', 'returned')
    GROUP BY 1
  `)

  const series: Day[] = Array.from({ length: days }, (_, i) => ({ date: dayKey(new Date(start.getTime() + i * DAY)), revenue: 0, orders: 0 }))
  const index = new Map(series.map((d, i) => [d.date, i]))
  const prev = { revenue: 0, orders: 0 }
  for (const row of rows) {
    const day = String(row.day)
    const i = index.get(day)
    const target = i != null ? series[i] : day < dayKey(start) ? prev : null
    if (target) {
      target.revenue += Number(row.revenue)
      target.orders += Number(row.orders)
    }
  }
  const current = series.reduce((a, d) => ({ revenue: a.revenue + d.revenue, orders: a.orders + d.orders }), { revenue: 0, orders: 0 })
  return { series, current, prev }
}

export async function loadOrderCounts({ payload, user, tenant }: Ctx) {
  const count = (extra: Where) => payload.count({ collection: 'orders', where: { and: [scope(tenant), extra] }, user, overrideAccess: false }).then((r) => r.totalDocs)
  const [pending, allTime] = await Promise.all([count({ status: { equals: 'new' } }), count({ status: { not_in: VOID } })])
  return { pending, allTime }
}

export async function loadRecentOrders({ payload, user, tenant }: Ctx, limit = 8): Promise<RecentOrder[]> {
  const { docs } = await payload.find({
    collection: 'orders',
    where: scope(tenant),
    select: { orderNumber: true, firstName: true, lastName: true, createdAt: true, total: true, status: true, paymentStatus: true, currency: true },
    sort: '-createdAt',
    limit,
    depth: 0,
    user,
    overrideAccess: false,
  })
  return docs as RecentOrder[]
}

/** Catalogue size and the tracked products that need restocking, judged by the same rules the storefront uses. */
export async function loadInventory({ payload, user, tenant }: Ctx) {
  authorize(user, tenant, 'products')
  // Match stockInfo: inactive variants contribute zero and product overrides take precedence.
  const { rows } = await payload.db.drizzle.execute(sql`
    WITH stock AS (
      SELECT p.id, p.title, p.sku, p.active, p.track_inventory,
        greatest(0, coalesce(v.quantity, p.stock, 0)) AS quantity,
        coalesce(p.low_stock_threshold,
          (SELECT low_stock_threshold FROM store_settings WHERE tenant_id = ${tenant.id} LIMIT 1),
          ${DEFAULT_LOW_STOCK}) AS threshold
      FROM products p LEFT JOIN LATERAL (
        SELECT sum(CASE WHEN active IS FALSE THEN 0 ELSE greatest(0, stock) END) AS quantity
        FROM products_variants WHERE _parent_id = p.id
      ) v ON p.track_inventory
      WHERE p.tenant_id = ${tenant.id}
    )
    SELECT count(*)::int AS total, count(*) FILTER (WHERE active)::int AS active,
      count(*) FILTER (WHERE track_inventory)::int AS tracked,
      json_agg(json_build_object('id', id, 'title', title, 'sku', sku, 'quantity', quantity,
        'status', CASE WHEN quantity = 0 THEN 'out_of_stock' ELSE 'low_stock' END)
        ORDER BY quantity, title) FILTER (WHERE track_inventory AND quantity <= greatest(0, threshold)) AS alerts
    FROM stock
  `)
  const row = rows[0]
  return { total: Number(row.total), active: Number(row.active), tracked: Number(row.tracked), alerts: (row.alerts ?? []) as StockAlert[] }
}

/** Agency view: one row per store with its order load. Platform admins only (caller checks). */
export async function loadAgencyOverview({ payload, user }: { payload: Payload; user: User }) {
  if (!checkRole(['admin'], user)) throw new Error('Platform admin required')
  const { docs: tenants } = await payload.find({ collection: 'tenants', limit: 100, depth: 0, sort: 'name', user, overrideAccess: false })
  if (!tenants.length) return []
  const { rows } = await payload.db.drizzle.execute(sql`
    SELECT tenant_id, count(*)::int AS orders, count(*) FILTER (WHERE status = 'new')::int AS pending
    FROM orders WHERE tenant_id IN (${sql.join(tenants.map(t => sql`${t.id}`), sql`, `)})
    GROUP BY tenant_id
  `)
  const counts = new Map(rows.map(row => [String(row.tenant_id), row]))
  return tenants.map(tenant => {
    const row = counts.get(tenant.id)
    return { tenant, orders: Number(row?.orders ?? 0), pending: Number(row?.pending ?? 0) }
  })
}

export const percentChange = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : null)
