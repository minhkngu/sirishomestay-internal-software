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
import { ContactChip } from '@/modules/contacts/ui'
import {
  deletePurchaseAction,
  deletePurchaseSpendAction,
  getPurchaseDetailAction,
  revertPurchaseReceiveAction,
  unallocatePurchaseAssetsAction,
} from '../server/purchases/actions'
import type { PurchaseDetailData } from '../server/purchases/service'
import { AllocateDialog } from './allocate-dialog'
import {
  PurchaseFormDialog,
  type PurchaseCategoryOption,
  type PurchaseModelOption,
  type PurchaseStockOption,
} from './purchase-form'
import { PurchaseTimeline } from './purchase-timeline'
import { ReceiveDialog } from './receive-dialog'

/** Popup chi tiết lô mua hàng: tổng quan bên trái, lịch sử + danh sách N tài sản sinh ra bên phải. */
export function PurchaseDetailDialog({
  purchaseId,
  facilities,
  rooms,
  models = [],
  categories = [],
  stockOptions = [],
  canEdit = true,
  canDelete,
  open,
  onOpenChange,
}: {
  purchaseId: string
  facilities: { id: string; name: string; commonLocations?: string[] }[]
  rooms: { id: string; code: string; facilityId: string }[]
  models?: PurchaseModelOption[]
  categories?: PurchaseCategoryOption[]
  stockOptions?: PurchaseStockOption[]
  canEdit?: boolean
  canDelete: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<PurchaseDetailData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [receiving, setReceiving] = useState(false)
  const [allocating, setAllocating] = useState(false)
  const [deletingItem, setDeletingItem] = useState(false)
  const [editingItem, setEditingItem] = useState(false)
  const [reverting, setReverting] = useState(false)
  const [unallocating, setUnallocating] = useState(false)
  const [removingSpend, setRemovingSpend] = useState<string | null>(null)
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

  const { item, assets: batchAssets, events } = detail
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

  const unitPrice = item.quantity > 0 ? Math.round(item.expectedPrice / item.quantity) : 0
  const rows: [string, string, boolean?][] = [
    ['Số lượng', `${item.quantity} ${item.unit}`],
    ['Đơn giá', `${formatVND(unitPrice)} đ`],
    ['Tổng chi phí', `${formatVND(item.expectedPrice)} đ`, true],
  ]
  rows.push(['Đã trả', `${formatVND(s.spent)} đ`], ['Còn phải trả', `${formatVND(s.remaining)} đ`, true])
  const payments = events.filter((e) => e.type === 'deposit' || e.type === 'payment')

  return (
    <>
      <FormDialog
        title={item.categoryName || item.name}
        description={[
          item.code,
          item.categoryName ? item.name : null,
          [item.brand, item.model].filter(Boolean).join(' '),
          facilityName,
        ]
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
                  value={item.state}
                  onValueChange={(next) => {
                    if (next === item.state) return
                    if (next === 'ordered' && item.state === 'received') {
                      setReverting(true)
                    } else if (next === 'received' && item.state === 'ordered') {
                      setReceiving(true)
                    }
                  }}
                  options={[
                    { value: 'ordered', label: 'Đã đặt' },
                    { value: 'received', label: 'Đã nhận' },
                  ]}
                />
              </div>
            ) : (
              <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/70 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium">
                {item.state === 'ordered' ? 'Đã đặt' : 'Đã nhận'}
              </span>
            )}
            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/70 h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
              {ASSET_GROUP_LABELS[item.trackingGroup]}
            </span>
            {item.contacts.map((c) => (
              <ContactChip key={c.id} contact={c} />
            ))}
            {canEdit && (
              <span className="ml-auto flex flex-wrap gap-2">
                {item.state === 'ordered' && (
                  <Button variant="outline" onClick={() => setReceiving(true)}>
                    Hàng đã về
                  </Button>
                )}
                {item.state === 'received' && item.trackingGroup !== 'stock' && item.allocatedCount > 0 && (
                  <Button variant="outline" onClick={() => setUnallocating(true)}>
                    Hoàn phân bổ
                  </Button>
                )}
                {item.state === 'received' && unassignedAssets.length > 0 && (
                  <Button variant="outline" onClick={() => setAllocating(true)}>
                    Phân bổ ({unassignedAssets.length})
                  </Button>
                )}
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
                      <Link prefetch={false} href="/assets" className="text-primary hover:underline">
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
                          ? 'Lô đã nhận hàng, không xoá được'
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
                    <Link prefetch={false} href="/assets" className="text-xs text-primary hover:underline">
                      Mở trang Tài sản
                    </Link>
                  </div>
                  {batchAssets.length > 0 ? (
                    <div className="max-h-52 overflow-y-auto rounded-xl border border-border/70">
                      <ul className="divide-y divide-border/60 text-sm">
                        {batchAssets.map((a) => (
                          <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
                            <Link
                              prefetch={false}
                              href={`/assets/${a.id}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {a.code}
                            </Link>
                            <span className="min-w-0 flex-1 truncate text-muted-foreground">{a.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {locText(a.locationKind, a.locationId)}
                              {a.locationNote ? ` · ${a.locationNote}` : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Chưa sinh tài sản nào. Xác nhận hàng về để tự sinh mã tài sản mới.
                    </p>
                  )}
                </div>
              )}

              {payments.length > 0 && (
                <div className="space-y-3">
                  <p className="text-[13px] font-medium">Khoản đã trả</p>
                  <PurchaseTimeline
                    events={payments}
                    canEdit={false}
                    canDelete={canDelete}
                    onEdit={() => {}}
                    onDelete={(e) => setRemovingSpend(e.cashTransactionId)}
                  />
                </div>
              )}

              <div className="space-y-3">
                <p className="text-[13px] font-medium">Lịch sử lô hàng</p>
                <PurchaseTimeline
                  events={events.filter((e) => e.type !== 'deposit' && e.type !== 'payment')}
                  canEdit={false}
                  onEdit={() => {}}
                  onDelete={() => {}}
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
          models={models}
          categories={categories}
          stockOptions={stockOptions}
          open
          onOpenChange={setEditingItem}
          onSaved={done}
          edit={{
            id: purchaseId,
            modelId: item.modelId,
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

      {receiving && (
        <ReceiveDialog
          purchaseId={purchaseId}
          facilityId={item.facilityId}
          facilities={facilities}
          rooms={rooms}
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
          areas={facilities.find((f) => f.id === (item.facilityId ?? facilities[0]?.id))?.commonLocations}
          rooms={rooms}
          open
          onOpenChange={setAllocating}
          onDone={done}
        />
      )}

      <ConfirmDialog
        open={unallocating}
        onOpenChange={setUnallocating}
        title="Hoàn phân bổ cả lô?"
        description={`${item.allocatedCount} món đã xếp vào phòng, kho hoặc khu chung sẽ về lại "chưa xếp" để bạn sửa lô hoặc phân bổ lại. Lịch sử di chuyển của tài sản vẫn được giữ.`}
        confirmLabel="Hoàn phân bổ"
        destructive
        onConfirm={() => {
          if (pending) return
          start(async () => {
            const r = await unallocatePurchaseAssetsAction(purchaseId)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã hoàn phân bổ, các món về lại chưa xếp')
            setUnallocating(false)
            done()
          })
        }}
      />

      <ConfirmDialog
        open={reverting}
        onOpenChange={setReverting}
        title="Chuyển lô về trạng thái Đã đặt?"
        description="Hệ thống sẽ hoàn tác lần nhận hàng (xoá các tài sản chưa xếp hoặc trừ lại số lượng kho vật tư vừa cộng)."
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
        open={!!removingSpend}
        onOpenChange={(o) => !o && setRemovingSpend(null)}
        title="Xoá khoản đã trả này?"
        description="Số còn phải trả của lô tăng lại. Dòng tương ứng ở Quỹ tiền mặt cũng bị xoá."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => {
          const txId = removingSpend
          if (pending || !txId) return
          start(async () => {
            const r = await deletePurchaseSpendAction(txId)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá khoản chi')
            done()
          })
        }}
      />
      <ConfirmDialog
        open={deletingItem}
        onOpenChange={setDeletingItem}
        title={`Xoá lô ${item.name}?`}
        description="Lô chưa nhận hàng và chưa có khoản chi sẽ bị xoá vĩnh viễn."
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
