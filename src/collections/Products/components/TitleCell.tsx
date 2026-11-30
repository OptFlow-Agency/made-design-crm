'use client'
import type { DefaultCellComponentProps } from 'payload'

import { DefaultCell } from '@payloadcms/ui'
import React, { useState } from 'react'

import { useProductImage } from '@/collections/Orders/components/useProductImage'

/** Products list: the first gallery photo beside the title. The title keeps Payload's default cell (and its link to the product). */
export const TitleCell: React.FC<DefaultCellComponentProps> = (props) => {
  const src = useProductImage(props.rowData?.id)
  const [failed, setFailed] = useState(false)

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ width: 40, height: 40, flex: 'none', objectFit: 'cover', borderRadius: 'var(--style-radius-s)', border: '1px solid var(--theme-border-color)', background: 'var(--theme-elevation-50)' }}
        />
      ) : (
        <span aria-hidden style={{ width: 40, height: 40, flex: 'none', borderRadius: 'var(--style-radius-s)', background: 'var(--theme-elevation-50)', border: '1px solid var(--theme-border-color)' }} />
      )}
      <DefaultCell {...props} />
    </span>
  )
}
