import type { PayloadRequest } from 'payload'

import { dangerouslyDeleteByTag } from '@vercel/functions'
import { after } from 'next/server'

export const catalogTag = (tenantID: string) => `store-products:${tenantID}`

// One notification per tenant per request, including bulk changes and tenant moves.
const pending = new WeakMap<PayloadRequest, Set<string>>()

export function scheduleCatalogRefresh(req: PayloadRequest, ...tenantIDs: (string | undefined)[]) {
  if (!req || process.env.VERCEL !== '1' || process.env.NODE_ENV !== 'production') return
  const ids = pending.get(req) ?? new Set<string>()
  for (const id of tenantIDs) if (id) ids.add(id)
  if (ids.size && !pending.has(req)) {
    pending.set(req, ids)
    // Payload's afterChange runs inside the transaction. Defer until the save commits.
    after(async () => {
      pending.delete(req)
      for (const id of ids) {
        try {
          await refreshCatalog(req, id)
        } catch (err) {
          req.payload.logger.error({ err, tenantID: id, msg: 'Catalog refresh failed' })
        }
      }
    })
  }
}

async function refreshCatalog(req: PayloadRequest, id: string) {
  // Purge the source first so the next storefront render cannot refill from an old API response.
  await dangerouslyDeleteByTag(catalogTag(id))
  const secret = process.env.CATALOG_REFRESH_SECRET
  const url = process.env.CATALOG_REFRESH_URL
  if (!secret || !url) return
  const tenant = await req.payload.findByID({
    collection: 'tenants', id, depth: 0, select: { slug: true }, overrideAccess: true,
  })
  if (tenant.slug !== (process.env.CATALOG_REFRESH_TENANT || 'maisonsabra')) return
  if (new URL(url).protocol !== 'https:') throw new Error('Catalog refresh requires HTTPS')
  const response = await fetch(url, {
    method: 'POST', headers: { Authorization: `Bearer ${secret}` },
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error(`Catalog refresh returned HTTP ${response.status}`)
}
