'use client'

import Link from 'next/link'
import { DetailDeleteButton, DetailEditButton } from '@/components/row-actions'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { ContactChip, type ContactOption } from '@/modules/contacts/ui'
import { PURCHASE_STATUS_LABELS } from '../domain/purchase-state'
import { deletePurchaseAction, deletePurchaseSpendAction, getPurchaseDetailAction } from '../server/purchases/actions'
import type { PurchaseEventItem, PurchaseItem } from '../server/purchases/service'
import { AllocateDialog } from './allocate-dialog'
import { PurchaseFormDialog } from './purchase-form'
import { PurchaseTimeline } from './purchase-timeline'
import { ReceiveDialog } from './receive-dialog'
import { SpendDialog, type SpendEdit } from './spend-dialog'

type Detail = {
  item: PurchaseItem
  events: PurchaseEventItem[]
  note: string
  category: string
  contactOptions: ContactOption[] | null
}

/** Popup chi tiết món hàng: tổng quan bên trái, lịch sử mua hàng bên phải. */
export function PurchaseDetailDialog({
  assetId,
  facilities,
  rooms,
  canDelete,
  open,
  onOpenChange,
}: {
  assetId: string
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  canDelete: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [spending, setSpending] = useState<SpendEdit | 'new' | null>(null)
  const [receiving, setReceiving] = useState(false)
  const [allocating, setAllocating] = useState(false)
  const [deletingSpend, setDeletingSpend] = useState<PurchaseEventItem | null>(null)
  const [deletingItem, setDeletingItem] = useState(false)
  const [editingItem, setEditingItem] = useState(false)
  const [pending, start] = useTransition()

  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    void getPurchaseDetailAction(assetId).then((r) => {
      if (!alive) return
      if (r.ok) setDetail(r.data as Detail)
      else setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [assetId, tick])
  const done = () => {
    setTick((t) => t + 1)
    router.refresh()
  }

  if (!detail) {
    return (
      <FormDialog title="Món hàng" open={open} onOpenChange={onOpenChange} size="lg">
        <p className="text-sm text-muted-foreground">{error ?? 'Đang tải…'}</p>
      </FormDialog>
    )
  }
  const { item, events } = detail
  const label = `${item.code} · ${item.name}`
  const facilityName = facilities.find((f) => f.id === item.facilityId)?.name ?? ''
  const s = item.summary
  const hasSpend = events.some((e) => e.type === 'deposit' || e.type === 'payment')
  const receivedEvent = events.find((e) => e.type === 'received')

  const rows: [string, string, boolean?][] = [
    ['Số lượng', String(item.quantity)],
    ['Dự kiến', formatVND(item.expectedPrice)],
    ['Đã đặt cọc', formatVND(s.deposit)],
    ['Đã thanh toán', formatVND(s.paid)],
    ['Còn thiếu', formatVND(s.remaining), true],
  ]

  return (
    <>
      <FormDialog
        title={item.name}
        description={`${item.code} · ${facilityName}`}
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-xs">
              {PURCHASE_STATUS_LABELS[item.status]}
            </span>
            {item.contacts.map((c) => (
              <ContactChip key={c.id} contact={c} />
            ))}
            <span className="ml-auto flex flex-wrap gap-2">
              {item.state === 'ordered' && (
                <Button variant="outline" onClick={() => setReceiving(true)}>
                  Nhập kho
                </Button>
              )}
              {item.status === 'received' && (
                <Button variant="outline" onClick={() => setAllocating(true)}>
                  Phân bổ
                </Button>
              )}
              <Button onClick={() => setSpending('new')}>Chi tiền</Button>
            </span>
          </div>
          <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
            <div className="space-y-3 lg:sticky lg:top-0 lg:self-start">
              <p className="text-[13px] font-medium">Tổng quan</p>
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
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Tài sản</dt>
                  <dd>
                    <Link href={`/assets/${item.assetId}`} className="font-medium text-primary hover:underline">
                      {item.code}
                    </Link>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Vị trí</dt>
                  <dd>{item.locationKind === 'unassigned' ? 'Chưa xếp' : 'Đã xếp'}</dd>
                </div>
                {receivedEvent && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Nhận</dt>
                    <dd>
                      {formatDateVN(receivedEvent.occurredOn)} · {receivedEvent.actorName}
                    </dd>
                  </div>
                )}
              </dl>
              <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
                <DetailEditButton onClick={() => setEditingItem(true)} />
                {canDelete && (
                  <DetailDeleteButton
                    disabled={hasSpend}
                    title={hasSpend ? 'Còn khoản chi, xoá các khoản chi trước' : undefined}
                    onClick={() => setDeletingItem(true)}
                  />
                )}
              </div>
              {canDelete && hasSpend && (
                <p className="text-xs text-muted-foreground">
                  Còn khoản chi, xoá các khoản chi trước khi xoá món hàng.
                </p>
              )}
            </div>
            <div className="space-y-3">
              <p className="text-[13px] font-medium">Lịch sử mua hàng</p>
              <PurchaseTimeline
                events={events}
                canEdit
                onEdit={(e) =>
                  setSpending({
                    txId: e.cashTransactionId ?? '',
                    purchaseKind: e.type as 'deposit' | 'payment',
                    amount: e.amount ?? 0,
                    occurredOn: e.occurredOn,
                    note: e.note,
                  })
                }
                onDelete={setDeletingSpend}
              />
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
            assetId,
            name: item.name,
            category: detail.category,
            facilityId: item.facilityId,
            quantity: item.quantity,
            expectedPrice: item.expectedPrice,
            contactIds: item.contacts.map((c) => c.id),
          }}
        />
      )}
      {spending && (
        <SpendDialog
          assetId={assetId}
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
          assetId={assetId}
          assetLabel={label}
          remaining={s.remaining}
          open
          onOpenChange={setReceiving}
          onDone={done}
        />
      )}
      {allocating && (
        <AllocateDialog
          assetId={assetId}
          assetLabel={label}
          facilityId={item.facilityId}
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
        description="Số tiền được trả lại Quỹ tiền mặt."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          start(async () => {
            const r = await deletePurchaseSpendAction(deletingSpend?.cashTransactionId ?? '')
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá khoản chi')
            setDeletingSpend(null)
            done()
          })
        }
      />
      <ConfirmDialog
        open={deletingItem}
        onOpenChange={setDeletingItem}
        title={`Xoá ${item.name}?`}
        description="Món hàng bị xoá khỏi Tài sản. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          start(async () => {
            const r = await deletePurchaseAction(assetId)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá món hàng')
            setDeletingItem(false)
            onOpenChange(false)
            router.refresh()
          })
        }
      />
      {pending && <span className="sr-only">Đang xử lý</span>}
    </>
  )
}
