// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { dangerouslyDeleteByTag } from '@vercel/functions'
import { after } from 'next/server'
import { withStoreInvalidation } from '@/endpoints/store/cache'
import { mediaOut } from '@/endpoints/store/serialize'

vi.mock('@vercel/functions', () => ({ dangerouslyDeleteByTag: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))

const hooks = withStoreInvalidation({ slug: 'products', fields: [] }).hooks!
const req = { payload: { findByID: vi.fn(), logger: { error: vi.fn() } } }
const doc = { tenant: 'a', slug: 'bag' }
const url = 'https://shop.example/api/refresh-catalog'
async function flush() {
  const job = vi.mocked(after).mock.calls[0][0]
  if (typeof job === 'function') await job()
}

beforeEach(() => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('CATALOG_REFRESH_SECRET', 'test-secret')
  vi.stubEnv('CATALOG_REFRESH_URL', url)
  vi.stubEnv('CATALOG_REFRESH_TENANT', 'maisonsabra')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  req.payload.findByID.mockResolvedValue({ slug: 'maisonsabra' })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('purges the API before notifying the storefront even when the product slug stays the same', async () => {
  await hooks.afterChange![0]({ req, doc, previousDoc: { ...doc, gallery: [] } } as never)
  await hooks.afterChange![0]({ req, doc, previousDoc: doc } as never)
  expect(after).toHaveBeenCalledTimes(1)
  expect(fetch).not.toHaveBeenCalled()
  await flush()
  expect(dangerouslyDeleteByTag).toHaveBeenCalledWith('store-products:a')
  expect(dangerouslyDeleteByTag).toHaveBeenCalledBefore(vi.mocked(fetch))
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({
    method: 'POST', headers: { Authorization: 'Bearer test-secret' }, redirect: 'error',
  }))
})

it('does not notify the storefront on another tenant’s deletion', async () => {
  req.payload.findByID.mockResolvedValue({ slug: 'other' })
  await hooks.afterDelete![0]({ req, doc } as never)
  await flush()
  expect(dangerouslyDeleteByTag).toHaveBeenCalledWith('store-products:a')
  expect(fetch).not.toHaveBeenCalled()
})

it('versions a replacement image and its derivatives, and logs delivery failures', async () => {
  const media = { id: 'image', tenant: 'a', url: 'https://img.example/a.webp', mimeType: 'image/webp',
    sizes: { thumb: { url: 'https://img.example/thumb.webp' } }, updatedAt: '2026-01-01T00:00:00Z' }
  const replacement = { ...media, updatedAt: '2026-01-01T00:00:01Z' }
  const before = mediaOut(req as never, media)!
  const next = mediaOut(req as never, replacement)!
  expect(before.url).not.toEqual(next.url)
  expect(before.sizes[480]).not.toEqual(next.sizes[480])
  vi.mocked(fetch).mockResolvedValue(new Response(null, {status: 503}))
  const mediaHooks = withStoreInvalidation({ slug: 'media', fields: [] }).hooks!
  await mediaHooks.afterChange![0]({ req, doc: replacement, previousDoc: media } as never)
  await flush()
  expect(req.payload.logger.error).toHaveBeenCalledOnce()
})
