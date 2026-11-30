import type { CollectionAfterChangeHook, CollectionConfig } from 'payload'

import { moduleAccess } from '@/access/modules'

/**
 * The offer's percentage is the one source of truth: saving the offer copies it onto the linked promo code,
 * which is what /promo and /orders charge. So the card and the checkout can never disagree.
 */
const syncCodePercent: CollectionAfterChangeHook = async ({ doc, req }) => {
  const codeId = typeof doc.promoCode === 'object' && doc.promoCode ? doc.promoCode.id : doc.promoCode
  const percent = Number(doc.discountPercent)
  if (!codeId || !(percent > 0)) return doc
  const code = await req.payload.findByID({ collection: 'promo-codes', id: codeId, depth: 0, req, overrideAccess: true })
  if (code && code.percent !== percent) {
    await req.payload.update({ collection: 'promo-codes', id: codeId, data: { percent }, req, overrideAccess: true })
  }
  return doc
}

const TOKENS = 'Placeholders: {prix} offer price, {prix_barre} price before discount, {pourcentage} discount, {quantite} bags, {collection} collection name, {livraison} delivery text.'

/** Landing-page bundles and post-order upsells (Maison Sabra's "Duo Signature" and 2nd-bag upsell). */
export const Offers: CollectionConfig = {
  slug: 'offers',
  access: moduleAccess('offers', { publicRead: { active: { equals: true } } }),
  admin: { group: 'Sales', useAsTitle: 'title', defaultColumns: ['title', 'type', 'quantity', 'discountPercent', 'active'] },
  defaultSort: 'sortOrder',
  hooks: { afterChange: [syncCodePercent] },
  fields: [
    { name: 'title', type: 'text', required: true, admin: { description: 'Card title, e.g. « Le Duo Signature ».' } },
    {
      name: 'subtitle',
      type: 'text',
      admin: { description: `First line of the card, e.g. « {quantite} Sacs {collection} au choix. ». Empty: the standard wording. ${TOKENS}` },
    },
    {
      name: 'advantage',
      type: 'text',
      admin: { description: `Discounted offers only, after « Avantage : », e.g. « {livraison} + −{pourcentage} % sur le 2ᵉ sac ». Empty: the standard wording. The « Total » line is automatic. ${TOKENS}` },
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'bundle',
      options: [
        { label: 'Bundle (chosen before ordering)', value: 'bundle' },
        { label: 'Upsell (offered after ordering)', value: 'upsell' },
      ],
    },
    { name: 'quantity', type: 'number', min: 1, defaultValue: 1, admin: { description: 'Units in the offer.' } },
    {
      name: 'discountPercent',
      label: 'Discount percent',
      type: 'number',
      min: 0,
      max: 100,
      defaultValue: 0,
      admin: { description: 'Shown on the card and charged at checkout: saving copies it onto the promo code below. 0 = no discount (no code needed).' },
      validate: (value: number | null | undefined, { siblingData }: { siblingData: { promoCode?: unknown } }) => {
        const pct = Number(value ?? 0)
        if (siblingData?.promoCode && !(pct > 0)) return 'An offer with a promo code needs a percentage above 0.'
        if (!siblingData?.promoCode && pct > 0) return 'Link a promo code: the checkout charges the discount through it.'
        return true
      },
    },
    {
      name: 'promoCode',
      type: 'relationship',
      relationTo: 'promo-codes',
      admin: { description: 'Code sent with the order so the server recomputes the same discount. Its percentage follows this offer. Use a code reserved for this offer.' },
    },
    { name: 'badge', type: 'text', admin: { description: 'e.g. "Recommandé".' } },
    { name: 'defaultSelected', type: 'checkbox', defaultValue: false },
    {
      name: 'triggerOffer',
      type: 'relationship',
      relationTo: 'offers',
      admin: { condition: (data) => data?.type === 'upsell', description: 'Upsell shows after this offer is ordered.' },
    },
    {
      name: 'durationSeconds',
      type: 'number',
      min: 0,
      admin: { condition: (data) => data?.type === 'upsell', description: 'Countdown length, e.g. 300.' },
    },
    { name: 'products', type: 'relationship', relationTo: 'products', hasMany: true, admin: { description: 'Empty = any product.' } },
    { name: 'active', type: 'checkbox', defaultValue: true, admin: { position: 'sidebar' } },
    { name: 'sortOrder', type: 'number', defaultValue: 0, admin: { position: 'sidebar' } },
  ],
}
