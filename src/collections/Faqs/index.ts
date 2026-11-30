import type { CollectionConfig } from 'payload'

import { moduleAccess } from '@/access/modules'

/** Product-page FAQ (« Questions fréquentes »). Empty collections list = shown on every collection's pages. */
export const Faqs: CollectionConfig = {
  slug: 'faqs',
  labels: { singular: 'FAQ', plural: 'FAQ' },
  access: moduleAccess('faqs', { publicRead: { active: { equals: true } } }),
  admin: { group: 'Website', useAsTitle: 'question', defaultColumns: ['question', 'categories', 'active', 'sortOrder'] },
  defaultSort: 'sortOrder',
  fields: [
    { name: 'question', type: 'text', required: true, maxLength: 200 },
    {
      name: 'answer',
      type: 'textarea',
      required: true,
      maxLength: 2000,
      admin: { description: 'Plain text. Separate paragraphs with a blank line. {whatsapp} becomes a link to the store’s WhatsApp. Only write what is true and confirmed.' },
    },
    {
      name: 'categories',
      label: 'Collections',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
      admin: { position: 'sidebar', description: 'Empty: every collection. Otherwise only on these collections’ product pages.' },
    },
    { name: 'active', type: 'checkbox', defaultValue: true, admin: { position: 'sidebar', description: 'Shown on the storefront.' } },
    { name: 'sortOrder', type: 'number', defaultValue: 0, admin: { position: 'sidebar' } },
  ],
}
