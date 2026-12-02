'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { updateAssetAction } from '@/modules/assets/actions'
import { ReplaceDialog, type ReplacementCandidate } from '@/modules/assets/ui'
import type { ContactOption } from '@/modules/contacts/ui'
import type { PurchaseEventItem, PurchaseItem } from '@/modules/purchasing'
import {
  PurchaseDetailDialog,
  PurchaseFormDialog,
  PurchaseTimeline,
  type PurchaseModelOption,
} from '@/modules/purchasing/ui'

/** Khối truy xuất nguồn gốc lô mua hàng và lịch sử thay thế ngay trong trang chi tiết tài sản. */
export function AssetPurchaseSection({
  asset,
  purchase,
  replacement,
  candidates,
  availablePurchases = [],
  models,
  facilities,
  rooms,
  contactOptions,
  canEdit,
  canDelete,
}: {
  asset: {
    id: string
    code: string
    name: string
    brand: string
    model: string
    status: string
    categoryId: string | null
    facilityId: string
    value: number
  }
  purchase: {
    item: PurchaseItem
    statusLabel: string
    events: PurchaseEventItem[]
  } | null
  replacement: {
    replacedFrom: { id: string; code: string; name: string } | null
    replacedBy: { id: string; code: string; name: string }[]
  }
  candidates: ReplacementCandidate[]
  availablePurchases?: { id: string; code: string; name: string }[]
  models: PurchaseModelOption[]
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  canEdit: boolean
  canDelete: boolean
}) {
  const router = useRouter()
  const [detailPurchaseId, setDetailPurchaseId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [pickedPurchaseId, setPickedPurchaseId] = useState('')
  const [linking, startLink] = useTransition()

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-medium">Nguồn gốc lô mua</h2>
            {purchase && (
              <span className="rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-xs">
                {purchase.item.code} · {purchase.statusLabel}
              </span>
            )}
          </div>
          {purchase ? (
            <Button size="sm" variant="outline" onClick={() => setDetailPurchaseId(purchase.item.id)}>
              {canEdit ? 'Thao tác lô mua' : 'Xem lô mua'}
            </Button>
          ) : canEdit ? (
            <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
              Tạo đơn mua hàng
            </Button>
          ) : null}
        </div>

        {purchase ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span>
                <span className="text-muted-foreground">Số lượng cả lô: </span>
                <span className="font-medium tabular-nums">
                  {purchase.item.quantity} {purchase.item.unit}
                </span>
              </span>
              <span>
                <span className="text-muted-foreground">Đã chi / Dự kiến: </span>
                <span className="font-medium tabular-nums">
                  {formatVND(purchase.item.summary.spent)} / {formatVND(purchase.item.expectedPrice)}
                </span>
              </span>
              {purchase.item.receivedOn && (
                <span>
                  <span className="text-muted-foreground">Ngày nhập kho: </span>
                  <span className="font-medium">{formatDateVN(purchase.item.receivedOn)}</span>
                </span>
              )}
              {purchase.item.contacts.length > 0 && (
                <span>
                  <span className="text-muted-foreground">Nhà cung cấp: </span>
                  <span className="font-medium">{purchase.item.contacts.map((c) => c.name).join(', ')}</span>
                </span>
              )}
            </div>
            <PurchaseTimeline events={purchase.events} canEdit={false} onEdit={() => {}} onDelete={() => {}} />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Chưa gắn lô mua hàng.</p>
            {canEdit && availablePurchases.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <OptionSelect
                    ariaLabel="Gắn lô mua hàng có sẵn"
                    value={pickedPurchaseId}
                    onValueChange={setPickedPurchaseId}
                    options={[
                      { value: '', label: 'Chọn lô mua có sẵn…' },
                      ...availablePurchases.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })),
                    ]}
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={linking || !pickedPurchaseId}
                  onClick={() =>
                    startLink(async () => {
                      const r = await updateAssetAction(asset.id, { purchaseId: pickedPurchaseId })
                      if (!r.ok) return void toast.error(r.error)
                      toast.success('Đã gắn lô mua hàng')
                      setPickedPurchaseId('')
                      router.refresh()
                    })
                  }
                >
                  Gắn vào lô
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Lịch sử thay thế</h2>
          {canEdit && asset.status !== 'disposed' && (
            <Button size="sm" variant="outline" onClick={() => setReplacing(true)}>
              Thay thế tài sản
            </Button>
          )}
        </div>
        <div className="space-y-2 text-sm">
          {replacement.replacedFrom && (
            <p>
              <span className="text-muted-foreground">Thay thế cho máy cũ: </span>
              <Link
                href={`/assets/${replacement.replacedFrom.id}`}
                className="font-medium text-primary hover:underline"
              >
                {replacement.replacedFrom.code} — {replacement.replacedFrom.name}
              </Link>
            </p>
          )}
          {replacement.replacedBy.length > 0 && (
            <div>
              <span className="text-muted-foreground">Đã được thay thế bởi: </span>
              <ul className="mt-1 space-y-1">
                {replacement.replacedBy.map((r) => (
                  <li key={r.id}>
                    <Link href={`/assets/${r.id}`} className="font-medium text-primary hover:underline">
                      {r.code} — {r.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!replacement.replacedFrom && replacement.replacedBy.length === 0 && (
            <p className="text-muted-foreground">Chưa có lịch sử thay thế.</p>
          )}
        </div>
      </section>

      {detailPurchaseId && (
        <PurchaseDetailDialog
          purchaseId={detailPurchaseId}
          facilities={facilities}
          rooms={rooms}
          canEdit={canEdit}
          canDelete={canDelete}
          open
          onOpenChange={(o) => {
            if (!o) {
              setDetailPurchaseId(null)
              router.refresh()
            }
          }}
        />
      )}

      {creating && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          models={models}
          linkedAsset={{
            id: asset.id,
            code: asset.code,
            name: asset.name,
            brand: asset.brand,
            model: asset.model,
            categoryId: asset.categoryId,
            facilityId: asset.facilityId,
            expectedPrice: asset.value,
          }}
          open
          onOpenChange={setCreating}
          onSaved={(createdId) => {
            setCreating(false)
            if (createdId) setDetailPurchaseId(createdId)
          }}
        />
      )}

      {replacing && (
        <ReplaceDialog
          oldAsset={{ id: asset.id, code: asset.code, name: asset.name }}
          candidates={candidates}
          open
          onOpenChange={setReplacing}
        />
      )}
    </div>
  )
}
