'use client'

import { useEffect, useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { getPurchaseDetailAction } from '../server/purchases/actions'
import type { PurchaseItem } from '../server/purchases/service'
import {
  PurchaseFormDialog,
  type PurchaseCategoryOption,
  type PurchaseModelOption,
  type PurchaseStockOption,
} from './purchase-form'

type Detail = Awaited<ReturnType<typeof getPurchaseDetailAction>>

/** Sửa lô hàng ngay từ danh sách: tải chi tiết rồi mở thẳng form sửa. */
export function PurchaseEditDialog({
  item,
  facilities,
  models = [],
  categories = [],
  stockOptions = [],
  onClose,
}: {
  item: PurchaseItem
  facilities: { id: string; name: string }[]
  models?: PurchaseModelOption[]
  categories?: PurchaseCategoryOption[]
  stockOptions?: PurchaseStockOption[]
  onClose: () => void
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  useEffect(() => {
    let alive = true
    void getPurchaseDetailAction(item.id).then((r) => alive && setDetail(r))
    return () => {
      alive = false
    }
  }, [item.id])

  if (!detail || !detail.ok) {
    return (
      <FormDialog title="Sửa lô mua hàng" open onOpenChange={(o) => !o && onClose()} size="sm">
        <p className="text-sm text-muted-foreground">{detail && !detail.ok ? detail.error : 'Đang tải…'}</p>
      </FormDialog>
    )
  }
  return (
    <PurchaseFormDialog
      facilities={facilities}
      contactOptions={detail.data.contactOptions}
      models={models}
      categories={categories}
      stockOptions={stockOptions}
      open
      onOpenChange={(o) => !o && onClose()}
      edit={{
        id: item.id,
        modelId: item.modelId,
        name: item.name,
        brand: item.brand,
        model: item.model,
        facilityId: item.facilityId ?? '',
        quantity: item.quantity,
        expectedPrice: item.expectedPrice,
        note: detail.data.note,
        state: item.state,
        contactIds: item.contacts.map((c) => c.id),
      }}
    />
  )
}
