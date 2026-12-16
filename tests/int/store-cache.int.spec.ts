// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { revalidateTag, unstable_cache } from 'next/cache'
import { publicRead, withStoreInvalidation } from '@/endpoints/store/cache'

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: vi.fn((load) => load),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('isolates public reads by tenant and skips arbitrary filters', async () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('NODE_ENV', 'production')
  const load = async () => ['ok']
  await publicRead('a', 'collections', 3600, load)
  await publicRead('b', 'collections', 3600, load)
  await publicRead('a', null, 3600, load)
  expect(unstable_cache).toHaveBeenCalledTimes(2)
  expect(vi.mocked(unstable_cache).mock.calls[0][1]).not.toEqual(vi.mocked(unstable_cache).mock.calls[1][1])
  expect(vi.mocked(unstable_cache).mock.calls[0][2]).toEqual({ tags: ['store-content:a'], revalidate: 3600 })
})

it('invalidates changed content on both sides of a move, but skips stock updates', async () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('NODE_ENV', 'production')
  const hooks = withStoreInvalidation({ slug: 'products', fields: [] }).hooks!
  const doc = { tenant: 'a', slug: 'bag' }
  await hooks.afterChange![0]({ doc, previousDoc: { ...doc, stock: 5 } } as never)
  expect(revalidateTag).not.toHaveBeenCalled()
  await hooks.afterChange![0]({ doc, previousDoc: { ...doc, tenant: 'b' } } as never)
  expect(revalidateTag).toHaveBeenCalledWith('store-content:a', { expire: 0 })
  expect(revalidateTag).toHaveBeenCalledWith('store-content:b', { expire: 0 })
  await hooks.afterDelete![0]({ doc } as never)
  expect(revalidateTag).toHaveBeenCalledTimes(3)
})
