import type { CollectionConfig } from 'payload'

import { revalidateTag, unstable_cache } from 'next/cache'
import { idOf } from '@/utilities/ids'
import { scheduleCatalogRefresh } from './catalogCache'

const tag = (id: string) => `store-content:${id}`

// Cache public reads behind the short CDN TTL. Tenant checks, CORS, schedules and
// pricing remain outside this cache. Only cache known queries, never arbitrary filters.
export function publicRead<T>(tenant: string, key: string | null, seconds: number, load: () => Promise<T>): Promise<T> {
  if (!key || process.env.VERCEL !== '1' || process.env.NODE_ENV !== 'production') return load()
  return unstable_cache(load, [tag(tenant), key, process.env.VERCEL_DEPLOYMENT_ID ?? 'v1'], {
    tags: [tag(tenant)], revalidate: seconds,
  })()
}

function invalidate(...ids: (string | undefined)[]) {
  if (process.env.VERCEL !== '1' || process.env.NODE_ENV !== 'production') return
  for (const id of new Set(ids)) {
    if (id) revalidateTag(tag(id), { expire: 0 })
  }
}

export function withStoreInvalidation(config: CollectionConfig): CollectionConfig {
  return {
    ...config,
    hooks: {
      ...config.hooks,
      afterChange: [...(config.hooks?.afterChange ?? []), ({ doc, previousDoc, req }) => {
        if (config.slug === 'products' || (config.slug === 'media' && previousDoc?.id)) {
          scheduleCatalogRefresh(req, idOf(doc.tenant), idOf(previousDoc?.tenant))
        }
        // Related documents reference products by slug only. Stock changes are frequent.
        if (config.slug === 'products' && previousDoc?.slug === doc.slug && idOf(previousDoc?.tenant) === idOf(doc.tenant)) return doc
        invalidate(idOf(doc.tenant), idOf(previousDoc?.tenant))
        return doc
      }],
      afterDelete: [...(config.hooks?.afterDelete ?? []), ({ doc, req }) => {
        if (config.slug === 'products' || config.slug === 'media') scheduleCatalogRefresh(req, idOf(doc.tenant))
        invalidate(idOf(doc.tenant))
        return doc
      }],
    },
  }
}
