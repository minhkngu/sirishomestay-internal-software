'use client'

import { useState } from 'react'
import { PurchaseDetailDialog } from '@/modules/purchasing/ui'

/** Dòng chi mua sắm trong quỹ: thu gọn thành một nút, bấm mở popup chi tiết lô mua hàng (không tải trang). */
export function PurchasePopup({
  purchaseId,
  label,
  facilities,
  rooms,
  canEdit,
  canDelete,
}: {
  purchaseId: string
  label: string
  facilities: { id: string; name: string; commonLocations?: string[] }[]
  rooms: { id: string; code: string; facilityId: string }[]
  canEdit: boolean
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
          purchaseId={purchaseId}
          facilities={facilities}
          rooms={rooms}
          canEdit={canEdit}
          canDelete={canDelete}
          open
          onOpenChange={setOpen}
        />
      )}
    </>
  )
}
