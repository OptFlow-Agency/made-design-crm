import type { CollectionAfterChangeHook, CollectionBeforeChangeHook } from 'payload'

import { sql } from '@payloadcms/db-postgres'
import { idOf } from '@/utilities/ids'

/** On create, find-or-create the Customer for this phone number within the tenant and link it. */
export const linkCustomer: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || data.customer) return data
  const tenant = idOf(data.tenant)
  if (!tenant || !data.phone) return data

  const existing = await req.payload.find({
    collection: 'customers',
    where: { and: [{ tenant: { equals: tenant } }, { phone: { equals: data.phone } }] },
    limit: 1,
    depth: 0,
    req,
  })

  const contact = { firstName: data.firstName, lastName: data.lastName, city: data.city, address: data.address, ...(data.email ? { email: data.email } : {}) }
  if (existing.docs[0]) {
    await req.payload.update({ collection: 'customers', id: existing.docs[0].id, data: contact, req })
    data.customer = existing.docs[0].id
  } else {
    const created = await req.payload.create({ collection: 'customers', data: { ...contact, phone: data.phone, tenant, source: data.source === 'landing-page' ? 'landing-page' : 'store' }, req })
    data.customer = created.id
  }
  return data
}

/** Keeps the customer's order count / lifetime value in sync and bumps promo usage on creation. */
export const refreshCustomerStats: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  const { payload } = req
  const tenant = idOf(doc.tenant)
  const customerId = idOf(doc.customer)
  const previous = idOf(previousDoc?.customer)
  const included = (status: string) => status !== 'cancelled' && status !== 'returned'
  const changed = operation === 'create' || previous !== customerId || doc.total !== previousDoc?.total ||
    doc.createdAt !== previousDoc?.createdAt || included(doc.status) !== included(previousDoc?.status)
  if (tenant && changed) {
    // Read through Payload's transaction so this save is included before commit.
    const db = req.transactionID
      ? payload.db.sessions?.[await req.transactionID]?.db as Pick<typeof payload.db.drizzle, 'execute'> | undefined
      : payload.db.drizzle
    if (!db) throw new Error('Missing order transaction')
    for (const id of new Set([customerId, previous])) {
      if (!id) continue
      const { rows } = await db.execute(sql`
        SELECT count(*)::int AS orders, coalesce(sum(total), 0) AS spent, max(created_at) AS latest
        FROM orders WHERE tenant_id = ${tenant} AND customer_id = ${id}
        AND status NOT IN ('cancelled', 'returned')
      `)
      await payload.update({
        collection: 'customers', id, req,
        data: {
          ordersCount: Number(rows[0].orders),
          totalSpent: Number(rows[0].spent),
          lastOrderAt: rows[0].latest ? new Date(String(rows[0].latest)).toISOString() : null,
        },
      })
    }
  }

  const promoId = idOf(doc.promoCode)
  if (operation === 'create' && promoId) {
    const promo = await payload.findByID({ collection: 'promo-codes', id: promoId as string, depth: 0, req })
    await payload.update({ collection: 'promo-codes', id: promoId as string, data: { usageCount: (promo.usageCount ?? 0) + 1 }, req })
  }
  return doc
}
