import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  BoldFeature,
  EXPERIMENTAL_TableFeature,
  IndentFeature,
  ItalicFeature,
  LinkFeature,
  OrderedListFeature,
  UnderlineFeature,
  UnorderedListFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import path from 'path'
import sharp from 'sharp'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { Categories } from '@/collections/Categories'
import { ContentSections } from '@/collections/ContentSections'
import { Customers } from '@/collections/Customers'
import { Media } from '@/collections/Media'
import { Offers } from '@/collections/Offers'
import { Orders } from '@/collections/Orders'
import { Products } from '@/collections/Products'
import { PromoCodes } from '@/collections/PromoCodes'
import { Reviews } from '@/collections/Reviews'
import { ShippingZones } from '@/collections/ShippingZones'
import { Stories } from '@/collections/Stories'
import { StoreSettings } from '@/collections/StoreSettings'
import { Testimonials } from '@/collections/Testimonials'
import { Faqs } from '@/collections/Faqs'
import { PlatformMedia } from '@/collections/PlatformMedia'
import { Tenants } from '@/collections/Tenants'
import { Users } from '@/collections/Users'
import { PlatformSettings } from '@/globals/PlatformSettings'
import { withStoreInvalidation } from '@/endpoints/store/cache'
import { storeEndpoints } from '@/endpoints/store'
import { plugins } from './plugins'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/**
 * Supabase's pooler (Supavisor) speaks two modes on the same host:
 *  - :5432 session mode — every pool client pins one real Postgres connection for its whole life, and the
 *    total across ALL clients (local dev + every Vercel instance + Supabase services) is capped at the
 *    project's pool size. Once it's full, new connections fail ("max clients reached") and admin saves
 *    break with "Failed query: ... payload_locked_documents ...".
 *  - :6543 transaction mode — a server connection is borrowed only for one transaction, so many app
 *    clients share a few real connections. This is what serverless + Payload needs.
 * The app always runs on transaction mode. `payload migrate` keeps session mode (DDL / session state),
 * or uses DATABASE_MIGRATION_URL when set.
 */
const isMigrateCommand = process.argv.some((arg) => arg.startsWith('migrate'))

function resolveConnectionString(): string {
  const url = (isMigrateCommand && process.env.DATABASE_MIGRATION_URL) || process.env.DATABASE_URL || ''
  if (isMigrateCommand || !url) return url
  try {
    const parsed = new URL(url)
    if (parsed.hostname.endsWith('.pooler.supabase.com') && parsed.port === '5432') {
      parsed.port = '6543'
      return parsed.toString()
    }
  } catch {
    // Not a parseable URL — use as is.
  }
  return url
}

export default buildConfig({
  admin: {
    user: Users.slug,
    components: {
      header: ['@/branding/components/TenantTheme#default'],
      beforeLogin: ['@/branding/components/LoginTheme#default'],
      Nav: '@/admin/nav/AdminNav#default',
      actions: ['@/admin/nav/HeaderSearch#default'],
      views: { dashboard: { Component: '@/admin/dashboard/DashboardView#default' } },
      graphics: { Icon: '@/branding/components/TenantIcon#default', Logo: '@/branding/components/TenantLogo#default' },
    },
  },
  collections: [
    Tenants,
    Users,
    PlatformMedia,
    withStoreInvalidation(Media),
    withStoreInvalidation(Categories),
    withStoreInvalidation(Products),
    Customers,
    Orders,
    PromoCodes,
    Offers,
    Reviews,
    withStoreInvalidation(Stories),
    withStoreInvalidation(Testimonials),
    Faqs,
    withStoreInvalidation(ContentSections),
    withStoreInvalidation(ShippingZones),
    withStoreInvalidation(StoreSettings),
  ],
  globals: [PlatformSettings],
  db: postgresAdapter({
    // UUID primary keys on every table (ids are strings throughout the code).
    idType: 'uuid',
    // Never let `next dev` push schema changes: local dev points at the same Supabase database as production,
    // so a push from a differently-configured machine silently drops columns there. Schema changes go through
    // migrations only (`pnpm payload migrate:create`, applied by `payload migrate` in `vercel-build`).
    push: false,
    pool: {
      connectionString: resolveConnectionString(),
      // Payload validates relationship fields concurrently inside a single transaction.
      // Serialize Drizzle's promise queries per connection, leaving the pool free to run
      // other transactions in parallel. Keep the native callback and stream APIs intact.
      onConnect(client) {
        let ready = Promise.resolve()
        client.query = new Proxy(client.query, {
          apply(query, target, args) {
            if (typeof args.at(-1) === 'function' || args[0]?.submit || args[0]?.callback) {
              return Reflect.apply(query, target, args)
            }
            const result = ready.then(() => Reflect.apply(query, target, args))
            // Propagate errors to the caller, but allow the subsequent ROLLBACK to run.
            ready = result.then(() => undefined, () => undefined)
            return result
          },
        })
      },
      // Serverless: every instance has its own pool, and Supabase's pooler allows few clients in total.
      // Keep each instance small and release idle connections fast. Override with DATABASE_POOL_MAX. Local dev gets a bigger pool: an admin page fires several queries at once and a save holds a transaction.
      // Must be > 2: a save holds one client for its transaction while Payload runs other queries (e.g. the
      // document-lock check) on separate clients, and Vercel serves concurrent requests on one instance. With
      // max 2, two overlapping saves starve each other and pg-pool fails with "timeout exceeded when trying to
      // connect". Cheap on transaction mode (:6543): Supavisor multiplexes these onto a few server connections.
      max: Number(process.env.DATABASE_POOL_MAX) || 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    },
  }),
  editor: lexicalEditor({
    features: () => {
      return [
        UnderlineFeature(),
        BoldFeature(),
        ItalicFeature(),
        OrderedListFeature(),
        UnorderedListFeature(),
        LinkFeature({
          enabledCollections: [],
          fields: ({ defaultFields }) => {
            const defaultFieldsWithoutUrl = defaultFields.filter((field) => {
              if ('name' in field && field.name === 'url') return false
              return true
            })

            return [
              ...defaultFieldsWithoutUrl,
              {
                name: 'url',
                type: 'text',
                admin: {
                  condition: ({ linkType }) => linkType !== 'internal',
                },
                label: ({ t }) => t('fields:enterURL'),
                required: true,
              },
            ]
          },
        }),
        IndentFeature(),
        EXPERIMENTAL_TableFeature(),
      ]
    },
  }),
  //email: nodemailerAdapter(),
  endpoints: storeEndpoints,
  plugins,
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  // Sharp is now an optional dependency -
  // if you want to resize images, crop, set focal point, etc.
  // make sure to install it and pass it to the config.
  sharp,
})
