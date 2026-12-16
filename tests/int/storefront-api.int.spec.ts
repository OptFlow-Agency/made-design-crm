// @vitest-environment node
import { loadAgencyOverview, loadInventory, loadSales } from '@/admin/dashboard/queries'
import config from '@/payload.config'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

describe('storefront API', () => {
  let payload: Payload
  let bootstrapAdmin: any
  let tenant: any
  const stamp = `${Date.now()}${Math.floor(Math.random() * 10000)}`
  const slug = `zz-api-${stamp}`
  const ORIGIN = 'https://store.example.test'

  const call = async (method: 'get' | 'post' | 'options', path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const sanitized = await config
    const endpoint = sanitized.endpoints!.find((e) => e.method === method && e.path === `/store/:tenant/${path.split('?')[0]}`)!
    const url = `http://localhost:3000/api/store/${slug}/${path}`
    const req = Object.assign(new Request(url, { method: method.toUpperCase(), headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined }), {
      payload,
      routeParams: { tenant: slug },
    }) as unknown as PayloadRequest
    const res = await endpoint.handler(req)
    return { status: res.status, headers: res.headers, json: res.status === 204 ? null : await res.json() }
  }

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    if ((await payload.count({ collection: 'users' })).totalDocs === 0) {
      bootstrapAdmin = await payload.create({ collection: 'users', data: { email: `zz-api-admin-${stamp}@example.test`, password: 'Test-pass-123!' } as never })
    }
    tenant = await payload.create({ collection: 'tenants', data: { name: 'ZZ API', slug, domain: 'store.example.test', currency: 'MAD' } as never })
    const t = { tenant: tenant.id }
    const zman = await payload.create({ collection: 'categories', data: { title: 'Zman', slug: 'zman', ...t } as never })
    const bladi = await payload.create({ collection: 'categories', data: { title: 'Bladi', slug: 'bladi', ...t } as never })
    const mk = (title: string, categories: string[], extra = {}) =>
      payload.create({ collection: 'products', data: { title, slug: title.toLowerCase(), price: 549, compareAtPrice: 890, categories, active: true, ...t, ...extra } as never })
    await mk('Rouge', [zman.id], { sortOrder: 2 })
    await mk('Vert', [zman.id], { sortOrder: 1 })
    await mk('Cuir', [bladi.id], { sortOrder: 3 })
    await mk('Cache', [zman.id], { active: false })
    await payload.create({ collection: 'promo-codes', data: { code: 'GIFT64', percent: 25, secondItemOnly: true, ...t } as never })
    await payload.create({ collection: 'promo-codes', data: { code: 'BAG23', percent: 10, ...t } as never })
  })

  afterAll(async () => {
    if (tenant) await payload.delete({ collection: 'tenants', id: tenant.id })
    if (bootstrapAdmin) await payload.delete({ collection: 'users', id: bootstrapAdmin.id })
  })

  it('lists active products in the storefront row shape, sorted, filtered by collection', async () => {
    const all = await call('get', 'products')
    expect(all.status).toBe(200)
    expect(all.json.map((p: any) => p.slug)).toEqual(['vert', 'rouge', 'cuir']) // inactive hidden, sort_order asc
    expect(all.json[0]).toMatchObject({ name: 'Vert', price: 549, was_price: 890, collection: 'zman', is_new: false })
    expect(all.headers.get('cache-control')).toContain('s-maxage')

    const zman = await call('get', 'products?collection=zman')
    expect(zman.json.map((p: any) => p.slug)).toEqual(['vert', 'rouge'])
  })

  it('prices promos exactly like an order will', async () => {
    const items = [{ slug: 'rouge', qty: 1 }, { slug: 'vert', qty: 1 }]
    expect((await call('post', 'promo', { code: ' gift64 ', items })).json).toEqual({ percent: 25, discount: 137 })
    expect((await call('post', 'promo', { code: 'BAG23', items })).json).toEqual({ percent: 10, discount: 108 })
    expect((await call('post', 'promo', { code: 'NOPE', items })).json).toBeNull()
  })

  it('prices a batch independently, in order, and limits its size', async () => {
    const items = [{ slug: 'rouge', qty: 1 }]
    const checks = [
      { code: ' bag23 ', items },
      { code: 'GIFT64', items: [...items, { slug: 'vert', qty: 1 }] },
      { code: 'BAG23', items: [{ slug: 'ghost', qty: 1 }] },
      { code: 'unknown', items },
    ]
    expect((await call('post', 'promo', { checks })).json).toEqual([
      { percent: 10, discount: 54 }, { percent: 25, discount: 137 }, { error: 'invalid_items' }, null,
    ])
    expect((await call('post', 'promo', { checks: Array(9).fill(checks[0]) })).status).toBe(400)
  })

  it('honors schedule windows and includes global sections on the homepage', async () => {
    const section = { tenant: tenant.id, name: 'Window', active: true, type: 'announcement' as const, placement: 'global' as const }
    const past = '2020-01-01T00:00:00.000Z'
    await payload.create({ collection: 'content-sections', data: { ...section, startsAt: past, heading: 'Live' } })
    await payload.create({ collection: 'content-sections', data: { ...section, endsAt: past, heading: 'Expired' } })
    expect((await call('get', 'content?placement=home')).json.map((s: any) => s.heading)).toEqual(['Live'])
  })

  it('places an order, repricing server-side and returning the number', async () => {
    const customer = { firstName: 'Salma', lastName: 'B.', phone: '06 12 34 56 78', address: '12 rue des Orangers', city: 'Casablanca' }
    const res = await call('post', 'orders', { ...customer, items: [{ slug: 'rouge', qty: 1 }, { slug: 'vert', qty: 1 }], promo: 'gift64', source: 'landing-page', attribution: { utmSource: 'meta' } })
    expect(res.status).toBe(200)
    expect(res.json).toEqual({ order_number: 1, total: 1098 - 137, discount: 137 })

    const stored: any = (await payload.find({ collection: 'orders', where: { tenant: { equals: tenant.id } } })).docs[0]
    expect(stored).toMatchObject({ source: 'landing-page', phone: '0612345678', promoCodeText: 'GIFT64' })
    expect(stored.attribution.utmSource).toBe('meta')

    expect((await call('post', 'orders', { ...customer, items: [{ slug: 'cuir', qty: 1 }] })).json.order_number).toBe(2)
  })

  it('aggregates sales, customer spend and inventory within a tenant', async () => {
    const user = { roles: ['admin'] } as any
    const ctx = { payload, user, tenant }
    const customer = (await payload.find({ collection: 'customers', where: { tenant: { equals: tenant.id } } })).docs[0]
    expect(customer).toMatchObject({ ordersCount: 2, totalSpent: 1510 })
    expect((await loadSales(ctx, 7)).current).toEqual({ revenue: 1510, orders: 2 })
    expect((await loadAgencyOverview(ctx)).find(r => r.tenant.id === tenant.id)).toMatchObject({ orders: 2, pending: 2 })
    expect(await loadInventory(ctx)).toMatchObject({ total: 4, active: 3, alerts: [] })
    const other = { ...ctx, user: { roles: ['tenant-admin'], tenants: [] } as any }
    await expect(loadSales(other, 7)).rejects.toThrow()
    await expect(loadInventory(other)).rejects.toThrow()
    await expect(loadAgencyOverview(other)).rejects.toThrow()
  })

  it('rejects bad input with stable error codes', async () => {
    const ok = { firstName: 'A', lastName: 'B', phone: '0612345678', address: 'x street 12', city: 'Rabat', items: [{ slug: 'rouge', qty: 1 }] }
    const cases: [string, any, number, string][] = [
      ['bad phone', { ...ok, phone: '12345' }, 400, 'invalid_phone'],
      ['missing name', { ...ok, firstName: '' }, 400, 'invalid_customer'],
      ['unknown product', { ...ok, items: [{ slug: 'ghost', qty: 1 }] }, 400, 'invalid_items'],
      ['inactive product', { ...ok, items: [{ slug: 'cache', qty: 1 }] }, 400, 'invalid_items'],
      ['qty over 9', { ...ok, items: [{ slug: 'rouge', qty: 10 }] }, 400, 'invalid_items'],
      ['empty cart', { ...ok, items: [] }, 400, 'invalid_items'],
      ['unknown promo', { ...ok, promo: 'NOPE' }, 400, 'invalid_promo'],
      ['valid percent code on one item', { ...ok, promo: 'BAG23', items: [{ slug: 'rouge', qty: 1 }] }, 200, ''],
    ]
    for (const [name, body, status, error] of cases) {
      const res = await call('post', 'orders', body)
      expect(res.status, name).toBe(status)
      if (error) expect(res.json.error, name).toBe(error)
    }
  })

  it('rejects non-image media in product galleries and reports tracked variant totals', async () => {
    const t = { tenant: tenant.id }
    const audio = await payload.db.create({ collection: 'media', data: { ...t, alt: 'Audio', mimeType: 'audio/mpeg', filename: `sample-${stamp}.mp3` } })
    const image = await payload.db.create({ collection: 'media', data: { ...t, alt: 'Photo', mimeType: 'image/webp', filename: `sample-${stamp}.webp` } })
    const product = { ...t, title: 'Sample', slug: 'sample', price: 50, trackInventory: true, stock: 95,
      variants: [{ name: 'A', stock: 2, active: true }, { name: 'B', stock: 15, active: false }] }
    await expect(payload.create({ collection: 'products', data: { ...product, gallery: [{ image: audio.id }] } as never })).rejects.toThrow()
    await payload.create({ collection: 'products', data: { ...product, gallery: [{ image: image.id }] } as never })
    const { json } = await call('get', 'products?slug=sample')
    expect(json[0].images[0].url).toContain(`sample-${stamp}.webp`)
    expect(await loadInventory({ payload, user: { roles: ['admin'] } as any, tenant })).toMatchObject({
      tracked: 1, alerts: [{ title: 'Sample', quantity: 2, status: 'low_stock' }],
    })
  })

  it('persists audio attached by a review editor and publishes it only when approved', async () => {
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `zz-review-editor-${stamp}@example.test`,
        password: 'Test-pass-123!',
        roles: ['staff'],
        manageModules: ['website'],
        tenants: [{ tenant: tenant.id }],
      },
    })
    // Seed the media row directly so this test never writes a file to storage.
    const audio = await payload.db.create({
      collection: 'media',
      data: { tenant: tenant.id, alt: 'Review recording', mimeType: 'audio/mpeg', filename: `review-${stamp}.mp3`, filesize: 1024 },
    })
    const review = await payload.create({
      collection: 'reviews',
      data: { tenant: tenant.id, author: 'Salma', text: 'Merci pour ce beau sac.', status: 'pending' },
    })
    try {
      const access = { user: { ...editor, collection: 'users' as const }, overrideAccess: false }
      await payload.update({ collection: 'reviews', id: review.id, data: { audio: audio.id }, ...access })
      const reloaded = await payload.findByID({ collection: 'reviews', id: review.id, depth: 0, ...access })
      expect(reloaded.audio).toBe(audio.id)
      expect((await call('get', 'reviews')).json.reviews).toEqual([])

      await payload.update({ collection: 'reviews', id: review.id, data: { status: 'approved' }, ...access })
      const { json } = await call('get', 'reviews')
      expect(json.reviews).toEqual([expect.objectContaining({
        author: 'Salma',
        audio: expect.stringContaining(`review-${stamp}.mp3`),
      })])
    } finally {
      await payload.delete({ collection: 'reviews', id: review.id })
      await payload.db.deleteOne({ collection: 'media', where: { id: { equals: audio.id } } })
      await payload.delete({ collection: 'users', id: editor.id })
    }
  })

  it('only answers browsers from the store domain, and unknown stores 404', async () => {
    const allowed = await call('get', 'products', undefined, { origin: ORIGIN })
    expect(allowed.headers.get('access-control-allow-origin')).toBe(ORIGIN)

    const evil = await call('post', 'promo', { code: 'BAG23', items: [{ slug: 'rouge', qty: 1 }] }, { origin: 'https://evil.example' })
    expect(evil.status).toBe(403)
    expect(evil.headers.get('access-control-allow-origin')).toBeNull()

    const pre = await call('options', 'orders', undefined, { origin: ORIGIN })
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-methods')).toContain('POST')

    const sanitized = await config
    const endpoint = sanitized.endpoints!.find((e) => e.method === 'get' && e.path === '/store/:tenant/products')!
    const ghost = await endpoint.handler(Object.assign(new Request('http://localhost:3000/api/store/ghost/products'), { payload, routeParams: { tenant: 'ghost' } }) as never)
    expect(ghost.status).toBe(404)
  })
})
