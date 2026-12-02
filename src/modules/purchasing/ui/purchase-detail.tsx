'use client'

import Link from 'next/link'
import { DetailDeleteButton, DetailEditButton } from '@/components/row-actions'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { ASSET_GROUP_LABELS } from '@/domain/asset-labels'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { updateAssetAction } from '@/modules/assets/actions'
import { ContactChip } from '@/modules/contacts/ui'
import { PURCHASE_STATUS_LABELS } from '../domain/purchase-state'
import {
  deletePurchaseAction,
  deletePurchaseSpendAction,
  getPurchaseDetailAction,
  revertPurchaseReceiveAction,
} from '../server/purchases/actions'
import type { PurchaseDetailData, PurchaseEventItem } from '../server/purchases/service'
import { AllocateDialog } from './allocate-dialog'
import { PurchaseFormDialog } from './purchase-form'
import { PurchaseTimeline } from './purchase-timeline'
import { ReceiveDialog } from './receive-dialog'
import { SpendDialog, type SpendEdit } from './spend-dialog'

/** Popup chi tiết lô mua hàng: tổng quan bên trái, lịch sử + danh sách N tài sản sinh ra bên phải. */
export function PurchaseDetailDialog({
  purchaseId,
  facilities,
  rooms,
  canEdit = true,
  canDelete,
  open,
  onOpenChange,
}: {
  purchaseId: string
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  canEdit?: boolean
  canDelete: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<PurchaseDetailData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [spending, setSpending] = useState<SpendEdit | 'new' | null>(null)
  const [receiving, setReceiving] = useState(false)
  const [allocating, setAllocating] = useState(false)
  const [deletingSpend, setDeletingSpend] = useState<PurchaseEventItem | null>(null)
  const [deletingItem, setDeletingItem] = useState(false)
  const [editingItem, setEditingItem] = useState(false)
  const [reverting, setReverting] = useState(false)
  const [pickedAssetId, setPickedAssetId] = useState('')
  const [pending, start] = useTransition()

  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    void getPurchaseDetailAction(purchaseId).then((r) => {
      if (!alive) return
      if (r.ok) {
        setError(null)
        setDetail(r.data)
      } else {
        setError(r.error)
      }
    })
    return () => {
      alive = false
    }
  }, [purchaseId, tick])

  const done = () => {
    setTick((t) => t + 1)
    router.refresh()
  }

  if (!detail) {
    return (
      <FormDialog title="Lô mua hàng" open={open} onOpenChange={onOpenChange} size="lg">
        <p className="text-sm text-muted-foreground">{error ?? 'Đang tải…'}</p>
      </FormDialog>
    )
  }

  const { item, assets: batchAssets, unlinkedAssets, events } = detail
  const label = `${item.code} · ${item.name}`
  const facilityName = item.facilityId ? (facilities.find((f) => f.id === item.facilityId)?.name ?? '') : 'Mua chung'
  const s = item.summary
  const hasSpend = events.some((e) => e.type === 'deposit' || e.type === 'payment')
  const receivedEvent = events.find((e) => e.type === 'received')
  const unassignedAssets = batchAssets.filter((a) => a.locationKind === 'unassigned')

  const roomCode = (roomId: string) => {
    const r = rooms.find((x) => x.id === roomId)
    return r ? `Phòng ${r.code}` : 'Phòng'
  }
  const locText = (kind: string, id: string) => {
    if (kind === 'room') return roomCode(id)
    if (kind === 'warehouse') return 'Kho'
    if (kind === 'common') return 'Khu chung'
    return 'Chưa xếp'
  }

  const rows: [string, string, boolean?][] = [
    ['Số lượng', `${item.quantity} ${item.unit}`],
    ['Tổng dự kiến', formatVND(item.expectedPrice)],
    ['Đã đặt cọc', formatVND(s.deposit)],
    ['Đã thanh toán', formatVND(s.paid)],
    ['Còn thiếu', formatVND(s.remaining), true],
  ]

  return (
    <>
      <FormDialog
        title={item.name}
        description={[item.code, [item.brand, item.model].filter(Boolean).join(' '), facilityName]
          .filter(Boolean)
          .join(' · ')}
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <div className="w-44">
                <OptionSelect
                  ariaLabel="Trạng thái lô mua"
                  value={item.status}
                  onValueChange={(next) => {
                    if (next === item.status) return
                    if (next === 'ordered' && item.state === 'received') {
                      setReverting(true)
                    } else if (next === 'received' && item.state === 'ordered') {
                      setReceiving(true)
                    } else if (next === 'allocated' && item.state === 'received' && unassignedAssets.length > 0) {
                      setAllocating(true)
                    }
                  }}
                  options={[
                    { value: 'ordered', label: PURCHASE_STATUS_LABELS.ordered },
                    { value: 'received', label: PURCHASE_STATUS_LABELS.received },
                    ...(item.trackingGroup !== 'stock' && (item.state === 'received' || item.status === 'allocated')
                      ? [{ value: 'allocated', label: PURCHASE_STATUS_LABELS.allocated }]
                      : []),
                  ]}
                />
              </div>
            ) : (
              <span className="rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-xs">
                {PURCHASE_STATUS_LABELS[item.status]}
              </span>
            )}
            <span className="rounded-full border border-border/70 px-2 py-0.5 text-xs text-muted-foreground">
              {ASSET_GROUP_LABELS[item.trackingGroup]}
            </span>
            {item.contacts.map((c) => (
              <ContactChip key={c.id} contact={c} />
            ))}
            {canEdit && (
              <span className="ml-auto flex flex-wrap gap-2">
                {item.state === 'ordered' && (
                  <Button variant="outline" onClick={() => setReceiving(true)}>
                    Nhập kho
                  </Button>
                )}
                {item.state === 'received' && unassignedAssets.length > 0 && (
                  <Button variant="outline" onClick={() => setAllocating(true)}>
                    Phân bổ ({unassignedAssets.length})
                  </Button>
                )}
                <Button onClick={() => setSpending('new')}>Chi tiền</Button>
              </span>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
            <div className="space-y-3 lg:sticky lg:top-0 lg:self-start">
              <p className="text-[13px] font-medium">Tổng quan lô</p>
              <dl className="space-y-1.5 text-sm">
                {rows.map(([k, v, strong]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className={strong ? 'font-semibold tabular-nums' : 'tabular-nums'}>{v}</dd>
                  </div>
                ))}
              </dl>
              {s.overBudget && (
                <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
                  Đã chi vượt dự kiến {formatVND(s.spent - item.expectedPrice)}.
                </p>
              )}
              <dl className="space-y-1.5 border-t border-border/70 pt-3 text-sm">
                {item.categoryName && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Loại</dt>
                    <dd>{item.categoryName}</dd>
                  </div>
                )}
                {item.trackingGroup !== 'stock' && item.state === 'received' && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Phân bổ</dt>
                    <dd className="tabular-nums">
                      {item.allocatedCount}/{item.assetCount} món
                    </dd>
                  </div>
                )}
                {item.trackingGroup === 'stock' && item.state === 'received' && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Kho vật tư</dt>
                    <dd>
                      <Link href="/assets" className="text-primary hover:underline">
                        Đã cộng +{item.quantity} {item.unit}
                      </Link>
                    </dd>
                  </div>
                )}
                {receivedEvent && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Nhận</dt>
                    <dd>
                      {formatDateVN(receivedEvent.occurredOn)} · {receivedEvent.actorName}
                    </dd>
                  </div>
                )}
              </dl>
              {(canEdit || canDelete) && (
                <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
                  {canEdit && <DetailEditButton onClick={() => setEditingItem(true)} />}
                  {canDelete && (
                    <DetailDeleteButton
                      disabled={hasSpend || item.state === 'received'}
                      title={
                        item.state === 'received'
                          ? 'Lô đã nhập kho, không xoá được'
                          : hasSpend
                            ? 'Còn khoản chi, xoá các khoản chi trước'
                            : undefined
                      }
                      onClick={() => setDeletingItem(true)}
                    />
                  )}
                </div>
              )}
            </div>

            <div className="space-y-5">
              {item.trackingGroup !== 'stock' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-medium">Tài sản trong lô ({batchAssets.length})</p>
                    <Link href="/assets" className="text-xs text-primary hover:underline">
                      Mở trang Tài sản
                    </Link>
                  </div>
                  {batchAssets.length > 0 ? (
                    <div className="max-h-52 overflow-y-auto rounded-xl border border-border/70">
                      <ul className="divide-y divide-border/60 text-sm">
                        {batchAssets.map((a) => (
                          <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
                            <Link href={`/assets/${a.id}`} className="font-medium text-primary hover:underline">
                              {a.code}
                            </Link>
                            <span className="min-w-0 flex-1 truncate text-muted-foreground">{a.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {locText(a.locationKind, a.locationId)}
                              {a.locationNote ? ` · ${a.locationNote}` : ''}
                            </span>
                            {canEdit && item.state === 'ordered' && (
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() =>
                                  start(async () => {
                                    const r = await updateAssetAction(a.id, { purchaseId: null })
                                    if (!r.ok) return void toast.error(r.error)
                                    toast.success(`Đã gỡ ${a.code} khỏi lô`)
                                    done()
                                  })
                                }
                                className="text-xs text-muted-foreground hover:text-destructive"
                              >
                                Gỡ
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Chưa gắn tài sản nào. Có thể nhập kho để tự sinh mã mới hoặc gắn tài sản có sẵn bên dưới.
                    </p>
                  )}
                  {canEdit && unlinkedAssets.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <div className="min-w-0 flex-1">
                        <OptionSelect
                          ariaLabel="Gắn tài sản có sẵn"
                          value={pickedAssetId}
                          onValueChange={setPickedAssetId}
                          options={[
                            { value: '', label: 'Gắn tài sản có sẵn vào lô…' },
                            ...unlinkedAssets.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
                          ]}
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending || !pickedAssetId}
                        onClick={() =>
                          start(async () => {
                            const r = await updateAssetAction(pickedAssetId, { purchaseId })
                            if (!r.ok) return void toast.error(r.error)
                            toast.success('Đã gắn tài sản vào lô')
                            setPickedAssetId('')
                            done()
                          })
                        }
                      >
                        Gắn
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <p className="text-[13px] font-medium">Lịch sử lô hàng</p>
                <PurchaseTimeline
                  events={events}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onEdit={(e) => {
                    if (e.cashTransactionId && (e.type === 'deposit' || e.type === 'payment') && e.amount != null)
                      setSpending({
                        txId: e.cashTransactionId,
                        purchaseKind: e.type,
                        amount: e.amount,
                        occurredOn: e.occurredOn,
                        note: e.note,
                      })
                  }}
                  onDelete={(e) => setDeletingSpend(e)}
                />
              </div>
            </div>
          </div>
        </div>
      </FormDialog>

      {editingItem && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={detail.contactOptions}
          open
          onOpenChange={setEditingItem}
          onSaved={done}
          edit={{
            id: purchaseId,
            name: item.name,
            brand: item.brand,
            model: item.model,
            facilityId: item.facilityId ?? '',
            quantity: item.quantity,
            expectedPrice: item.expectedPrice,
            note: detail.note,
            state: item.state,
            contactIds: item.contacts.map((c) => c.id),
          }}
        />
      )}

      {spending && (
        <SpendDialog
          purchaseId={purchaseId}
          assetLabel={label}
          facilityName={facilityName}
          remaining={s.remaining}
          received={item.state === 'received'}
          edit={spending === 'new' ? undefined : spending}
          open
          onOpenChange={(o) => !o && setSpending(null)}
          onDone={done}
        />
      )}

      {receiving && (
        <ReceiveDialog
          purchaseId={purchaseId}
          facilityId={item.facilityId}
          facilities={facilities}
          assetLabel={label}
          trackingGroup={item.trackingGroup}
          quantity={item.quantity}
          unit={item.unit}
          remaining={s.remaining}
          open
          onOpenChange={setReceiving}
          onDone={done}
        />
      )}

      {allocating && (
        <AllocateDialog
          purchaseId={purchaseId}
          assetLabel={label}
          trackingGroup={item.trackingGroup}
          unassignedAssets={unassignedAssets.map((a) => ({ id: a.id, code: a.code, name: a.name }))}
          facilityId={item.facilityId ?? facilities[0]?.id ?? ''}
          rooms={rooms}
          open
          onOpenChange={setAllocating}
          onDone={done}
        />
      )}

      <ConfirmDialog
        open={!!deletingSpend}
        onOpenChange={(o) => !o && setDeletingSpend(null)}
        title="Xoá khoản chi này?"
        description="Số tiền sẽ được hoàn lại về Quỹ tiền mặt."
        confirmLabel="Xoá khoản chi"
        destructive
        onConfirm={() => {
          if (!deletingSpend?.cashTransactionId) return
          const id = deletingSpend.cashTransactionId
          start(async () => {
            const r = await deletePurchaseSpendAction(id)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá khoản chi')
            setDeletingSpend(null)
            done()
          })
        }}
      />

      <ConfirmDialog
        open={reverting}
        onOpenChange={setReverting}
        title="Chuyển lô về trạng thái Đã đặt?"
        description="Hệ thống sẽ hoàn tác lần nhập kho (xoá các tài sản chưa xếp hoặc trừ lại số lượng kho vật tư vừa cộng)."
        confirmLabel="Chuyển về Đã đặt"
        destructive
        onConfirm={() => {
          if (pending) return
          start(async () => {
            const r = await revertPurchaseReceiveAction(purchaseId)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã chuyển lô về trạng thái Đã đặt')
            setReverting(false)
            done()
          })
        }}
      />

      <ConfirmDialog
        open={deletingItem}
        onOpenChange={setDeletingItem}
        title={`Xoá lô ${item.name}?`}
        description="Lô chưa nhập kho và chưa có khoản chi sẽ bị xoá vĩnh viễn."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => {
          if (pending) return
          start(async () => {
            const r = await deletePurchaseAction(purchaseId)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá lô mua hàng')
            setDeletingItem(false)
            onOpenChange(false)
            router.refresh()
          })
        }}
      />
    </>
  )
}
