'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { getPurchaseDetailAction } from '@/modules/purchasing/actions'
import { SpendDialog, type SpendEdit } from '@/modules/purchasing/ui'

type Loaded = { edit: SpendEdit; label: string; facilityName: string; remaining: number; received: boolean }

/** Sửa khoản chi mua hàng ngay ở Quỹ tiền mặt, qua đúng hộp thoại và service của Mua hàng. */
export function PurchaseSpendPopup({
  purchaseId,
  txId,
  label,
  facilityName,
  onClose,
  onDone,
}: {
  purchaseId: string
  txId: string
  label: string
  facilityName: string
  onClose: () => void
  onDone: () => void
}) {
  const [data, setData] = useState<Loaded | null>(null)

  useEffect(() => {
    let cancelled = false
    void getPurchaseDetailAction(purchaseId).then((r) => {
      if (cancelled) return
      const event = r.ok ? r.data.events.find((e) => e.cashTransactionId === txId) : undefined
      if (!r.ok || !event) {
        toast.error(r.ok ? 'Không tìm thấy khoản chi ở Mua hàng' : r.error)
        return onClose()
      }
      setData({
        edit: {
          txId,
          purchaseKind: event.type === 'deposit' ? 'deposit' : 'payment',
          amount: event.amount ?? 0,
          occurredOn: event.occurredOn,
          note: event.note,
        },
        label,
        facilityName,
        remaining: r.data.item.summary.remaining,
        received: false,
      })
    })
    return () => {
      cancelled = true
    }
    // Chỉ nạp lại khi đổi dòng; `onClose` là hàm tạo mới ở mỗi lần vẽ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchaseId, txId])

  if (!data) return null
  return (
    <SpendDialog
      purchaseId={purchaseId}
      assetLabel={data.label}
      facilityName={data.facilityName}
      remaining={data.remaining}
      received={data.received}
      edit={data.edit}
      open
      onOpenChange={(open) => !open && onClose()}
      onDone={onDone}
    />
  )
}
