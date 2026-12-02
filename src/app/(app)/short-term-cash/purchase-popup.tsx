'use client'

import { useState } from 'react'
import { PurchaseDetailDialog } from '@/modules/purchasing/ui'

/** Dòng chi mua sắm trong quỹ: thu gọn thành một nút, bấm mở popup chi tiết món hàng (không tải trang). */
export function PurchasePopup({
  assetId,
  label,
  facilities,
  rooms,
  canDelete,
}: {
  assetId: string
  label: string
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  canDelete: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="max-w-full truncate text-left text-xs text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {label}
      </button>
      {open && (
        <PurchaseDetailDialog
          assetId={assetId}
          facilities={facilities}
          rooms={rooms}
          canDelete={canDelete}
          open
          onOpenChange={setOpen}
        />
      )}
    </>
  )
}
