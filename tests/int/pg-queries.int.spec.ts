// @vitest-environment node
import config from '@/payload.config'
import { getPayload } from 'payload'
import { expect, it } from 'vitest'

it('serializes parallel validation reads on a transaction client and recovers after a failed query', async () => {
  const payload = await getPayload({ config: await config })
  const client = await payload.db.pool.connect()
  const warnings: string[] = []
  const capture = (warning: Error) => {
    if (warning.message.includes('Calling client.query()')) warnings.push(warning.message)
  }
  process.on('warning', capture)
  try {
    await client.query('BEGIN')
    const values = await Promise.all([1, 2, 3, 4].map(i => client.query('SELECT $1::int AS n', [i])))
    expect(values.map(result => result.rows[0].n)).toEqual([1, 2, 3, 4])
    await expect(client.query('SELECT 1/0')).rejects.toMatchObject({ code: '22012' })
    await client.query('ROLLBACK')
    expect((await client.query('SELECT 1 AS n')).rows[0].n).toBe(1)
    expect(warnings).toEqual([])
  } finally {
    process.off('warning', capture)
    client.release()
    await payload.destroy()
  }
})
