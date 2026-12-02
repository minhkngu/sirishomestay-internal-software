'use client'

import { useEffect, useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { getPurchaseDetailAction } from '../server/purchases/actions'
import type { PurchaseItem } from '../server/purchases/service'
import { PurchaseFormDialog } from './purchase-form'

type Detail = Awaited<ReturnType<typeof getPurchaseDetailAction>>

/** Sửa món hàng ngay từ danh sách: tải chi tiết (loại, nhà cung cấp) rồi mở thẳng form sửa, không qua popup chi tiết. */
export function PurchaseEditDialog({
  item,
  facilities,
  onClose,
}: {
  item: PurchaseItem
  facilities: { id: string; name: string }[]
  onClose: () => void
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  useEffect(() => {
    let alive = true
    void getPurchaseDetailAction(item.assetId).then((r) => alive && setDetail(r))
    return () => {
      alive = false
    }
  }, [item.assetId])

  if (!detail || !detail.ok) {
    return (
      <FormDialog title="Sửa món hàng" open onOpenChange={(o) => !o && onClose()} size="sm">
        <p className="text-sm text-muted-foreground">{detail && !detail.ok ? detail.error : 'Đang tải…'}</p>
      </FormDialog>
    )
  }
  return (
    <PurchaseFormDialog
      facilities={facilities}
      contactOptions={detail.data.contactOptions}
      open
      onOpenChange={(o) => !o && onClose()}
      edit={{
        assetId: item.assetId,
        name: item.name,
        category: detail.data.category,
        facilityId: item.facilityId,
        quantity: item.quantity,
        expectedPrice: item.expectedPrice,
        contactIds: item.contacts.map((c) => c.id),
      }}
    />
  )
}
