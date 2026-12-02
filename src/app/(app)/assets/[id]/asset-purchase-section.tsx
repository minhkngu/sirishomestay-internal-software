'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatVND } from '@/domain/money'
import type { ContactOption } from '@/modules/contacts/ui'
import type { PurchaseEventItem, PurchaseItem } from '@/modules/purchasing'
import { PurchaseDetailDialog, PurchaseFormDialog, PurchaseTimeline } from '@/modules/purchasing/ui'

/** Khối lịch sử mua hàng gắn ngay trong trang chi tiết tài sản, mở popup thao tác tại chỗ không chuyển trang. */
export function AssetPurchaseSection({
  asset,
  purchase,
  facilities,
  rooms,
  contactOptions,
  canDelete,
}: {
  asset: {
    id: string
    code: string
    name: string
    category: string
    facilityId: string
    value: number
  }
  purchase: {
    item: PurchaseItem
    statusLabel: string
    events: PurchaseEventItem[]
  } | null
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  canDelete: boolean
}) {
  const router = useRouter()
  const [detailOpen, setDetailOpen] = useState(false)
  const [creating, setCreating] = useState(false)

  return (
    <section className="max-w-2xl space-y-3 rounded-2xl border border-border/70 bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-medium">Lịch sử mua hàng</h2>
          {purchase && (
            <span className="rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-xs">
              {purchase.statusLabel}
            </span>
          )}
        </div>
        {purchase ? (
          <Button size="sm" variant="outline" onClick={() => setDetailOpen(true)}>
            Thao tác mua hàng
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            Tạo đơn mua hàng
          </Button>
        )}
      </div>

      {purchase ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span>
              <span className="text-muted-foreground">Số lượng: </span>
              <span className="font-medium tabular-nums">{purchase.item.quantity}</span>
            </span>
            <span>
              <span className="text-muted-foreground">Đã chi / Dự kiến: </span>
              <span className="font-medium tabular-nums">
                {formatVND(purchase.item.summary.spent)} / {formatVND(purchase.item.expectedPrice)}
              </span>
            </span>
          </div>
          <PurchaseTimeline events={purchase.events} canEdit={false} onEdit={() => {}} onDelete={() => {}} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Chưa có lịch sử mua hàng.</p>
      )}

      {detailOpen && (
        <PurchaseDetailDialog
          assetId={asset.id}
          facilities={facilities}
          rooms={rooms}
          canDelete={canDelete}
          open
          onOpenChange={(o) => {
            setDetailOpen(o)
            if (!o) router.refresh()
          }}
        />
      )}

      {creating && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          linkedAsset={{
            id: asset.id,
            code: asset.code,
            name: asset.name,
            category: asset.category,
            facilityId: asset.facilityId,
            expectedPrice: asset.value,
          }}
          open
          onOpenChange={setCreating}
          onSaved={() => {
            setCreating(false)
            setDetailOpen(true)
          }}
        />
      )}
    </section>
  )
}
