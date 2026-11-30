import type { CollectionConfig } from 'payload'

import { APIError } from 'payload'

import path from 'path'
import { fileURLToPath } from 'url'

import { moduleAccess } from '@/access/modules'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/** Videos play straight from storage on product pages: keep them light enough for mobile data. */
export const MAX_VIDEO_BYTES = 5 * 1024 * 1024

export const Media: CollectionConfig = {
  admin: {
    group: 'Catalogue',
  },
  slug: 'media',
  hooks: {
    // Runs before anything else (upload, tenant checks), so an oversized video is refused before it reaches storage.
    beforeOperation: [
      ({ args, operation, req }) => {
        if (operation !== 'create' && operation !== 'update') return args
        const file = req.file
        if (file && file.mimetype?.startsWith('video/') && file.size > MAX_VIDEO_BYTES) {
          throw new APIError(`Video is ${(file.size / 1024 / 1024).toFixed(1)} MB. Videos must be 5 MB or smaller: compress it and upload again.`, 400, null, true)
        }
        return args
      },
    ],
  },
  access: moduleAccess('media', { publicRead: true }),
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
  ],
  upload: {
    staticDir: path.resolve(dirname, '../../public/media'),
    // Storefronts serve responsive variants (the Maison Sabra site uses 480 / 800 / 1000 wide).
    imageSizes: [
      { name: 'thumb', width: 480 },
      { name: 'medium', width: 800 },
    ],
    adminThumbnail: 'thumb',
  },
}
