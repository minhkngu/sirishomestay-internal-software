'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { RowDeleteButton, RowEditButton, RowPrimaryButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatVND } from '@/domain/money'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { ContactChip, type ContactOption } from '@/modules/contacts/ui'
import { PURCHASE_STATUS_LABELS, type PurchaseStatus } from '../domain/purchase-state'
import type { PurchaseItem } from '../server/purchases/service'
import { AllocateDialog } from './allocate-dialog'
import { PurchaseDetailDialog } from './purchase-detail'
import { deletePurchaseAction } from '../server/purchases/actions'
import { PurchaseEditDialog } from './purchase-edit'
import { PurchaseFormDialog, type PurchaseAssetOption } from './purchase-form'
import { ReceiveDialog } from './receive-dialog'
import { SpendDialog } from './spend-dialog'
import { useRouter } from 'next/navigation'

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

const STATUS_CHIP: Record<PurchaseStatus, string> = {
  ordered: 'border-amber-200 bg-amber-50 text-amber-900',
  received: 'border-border bg-muted/60 text-foreground/80',
  allocated: 'border-primary/30 bg-primary/10 text-primary',
}

type Action = { label: string; kind: 'spend' | 'receive' | 'allocate' }
function nextAction(i: PurchaseItem): Action | null {
  if (i.state === 'ordered')
    return i.summary.remaining > 0 ? { label: 'Chi tiền', kind: 'spend' } : { label: 'Nhập kho', kind: 'receive' }
  if (i.status === 'received') return { label: 'Phân bổ', kind: 'allocate' }
  return null
}

export function PurchaseList({
  items,
  facilities,
  rooms,
  contactOptions,
  assetOptions = [],
  canDelete,
  initialOpenId,
  initialNewAsset,
}: {
  items: PurchaseItem[]
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  assetOptions?: PurchaseAssetOption[]
  canDelete: boolean
  initialOpenId?: string
  initialNewAsset?: PurchaseAssetOption
}) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [roomId, setRoomId] = useState('')
  const [status, setStatus] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [adding, setAdding] = useState(!!initialNewAsset)
  const [newAsset, setNewAsset] = useState(initialNewAsset)
  const [openId, setOpenId] = useState<string | null>(initialOpenId ?? null)
  const [quick, setQuick] = useState<{ item: PurchaseItem; kind: Action['kind'] } | null>(null)
  const [editing, setEditing] = useState<PurchaseItem | null>(null)
  const [deleting, setDeleting] = useState<PurchaseItem | null>(null)

  const suppliers = useMemo(() => {
    const m = new Map<string, string>()
    for (const i of items) for (const c of i.contacts) m.set(c.id, c.name)
    return [...m].map(([value, label]) => ({ value, label }))
  }, [items])
  const shown = useMemo(() => {
    const text = fold(q)
    return items.filter(
      (i) =>
        (!facilityId || i.facilityId === facilityId) &&
        (!roomId || (i.locationKind === 'room' && i.locationId === roomId)) &&
        (!status || i.status === status) &&
        (!supplierId || i.contacts.some((c) => c.id === supplierId)) &&
        (!text || fold(`${i.name} ${i.code} ${i.category}`).includes(text)),
    )
  }, [items, q, facilityId, roomId, status, supplierId])

  const waiting = shown.filter((i) => i.status === 'ordered').length
  const spent = shown.reduce((n, i) => n + i.summary.spent, 0)
  const missing = shown.reduce((n, i) => n + i.summary.remaining, 0)
  const unplaced = shown.filter((i) => i.status === 'received').length
  const facilityName = (id: string) => facilities.find((f) => f.id === id)?.name ?? ''

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-y-0">
        {(
          [
            ['Đang chờ hàng', String(waiting), 'món'],
            ['Tổng đã chi', formatVND(spent), 'đ'],
            ['Còn thiếu so với dự kiến', formatVND(missing), 'đ'],
            ['Đã nhận chưa xếp', String(unplaced), 'món'],
          ] as const
        ).map(([label, n, unit]) => (
          <div key={label} className="px-4 py-3">
            <div className="text-[13px] text-muted-foreground">{label}</div>
            <div className="text-2xl font-semibold tabular-nums">
              {n} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Tìm món hàng"
          placeholder="Tìm theo tên hoặc mã"
          className="h-9 min-w-0 flex-1 basis-56"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <OptionSelect
          ariaLabel="Toà"
          className="w-full sm:w-40"
          value={facilityId}
          onValueChange={(v) => {
            setFacilityId(v)
            setRoomId('')
          }}
          options={[{ value: '', label: 'Mọi toà' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
        />
        <OptionSelect
          ariaLabel="Phòng"
          className="w-full sm:w-40"
          value={roomId}
          onValueChange={setRoomId}
          disabled={!facilityId}
          options={[
            { value: '', label: facilityId ? 'Mọi phòng' : 'Chọn toà trước' },
            ...rooms.filter((r) => r.facilityId === facilityId).map((r) => ({ value: r.id, label: `Phòng ${r.code}` })),
          ]}
        />
        <OptionSelect
          ariaLabel="Trạng thái"
          className="w-full sm:w-44"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: '', label: 'Mọi trạng thái' },
            ...(Object.keys(PURCHASE_STATUS_LABELS) as PurchaseStatus[]).map((s) => ({
              value: s,
              label: PURCHASE_STATUS_LABELS[s],
            })),
          ]}
        />
        {suppliers.length > 0 && (
          <OptionSelect
            ariaLabel="Nhà cung cấp"
            className="w-full sm:w-44"
            value={supplierId}
            onValueChange={setSupplierId}
            options={[{ value: '', label: 'Mọi nhà cung cấp' }, ...suppliers]}
          />
        )}
        <Button
          className="ml-auto"
          onClick={() => {
            setNewAsset(undefined)
            setAdding(true)
          }}
        >
          Thêm món cần mua
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_9rem_8rem] gap-3 border-b border-border/70 px-4 py-2.5 text-[13px] text-muted-foreground lg:grid">
          <span>Món hàng</span>
          <span>Nhà cung cấp</span>
          <span>Đã chi / Dự kiến</span>
          <span>Trạng thái</span>
          <span className="text-right">Thao tác</span>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {items.length === 0
              ? 'Chưa có món nào cần mua. Thêm món đầu tiên để chi tiền từ quỹ.'
              : 'Không có món nào khớp bộ lọc.'}
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {shown.map((i) => {
              const act = nextAction(i)
              const pct = i.expectedPrice > 0 ? Math.min(100, Math.round((i.summary.spent / i.expectedPrice) * 100)) : 0
              return (
                <li
                  key={i.assetId}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 hover:bg-muted/30 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_9rem_13rem]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenId(i.assetId)}
                    className="min-w-0 text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span className="block truncate text-sm font-medium hover:underline">{i.name}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{i.code}</span>
                      <span>· SL {i.quantity}</span>
                      <span className={cn('truncate rounded-full border px-1.5', facilityColor(i.facilityId))}>
                        {facilityName(i.facilityId)}
                      </span>
                    </span>
                  </button>
                  <span className="hidden min-w-0 lg:block">
                    {i.contacts[0] ? (
                      <ContactChip contact={i.contacts[0]} />
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </span>
                  <div className="col-span-2 min-w-0 lg:col-span-1">
                    <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div
                        className={cn('h-full rounded-full', i.summary.overBudget ? 'bg-destructive/70' : 'bg-primary')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p
                      className={cn('mt-1 text-right text-xs tabular-nums', i.summary.overBudget && 'text-destructive')}
                    >
                      {formatVND(i.summary.spent)} / {formatVND(i.expectedPrice)}
                    </p>
                  </div>
                  <span className={cn('w-fit rounded-full border px-2 py-0.5 text-xs', STATUS_CHIP[i.status])}>
                    {PURCHASE_STATUS_LABELS[i.status]}
                  </span>
                  <span className="flex items-center justify-end gap-1">
                    {act && (
                      <RowPrimaryButton onClick={() => setQuick({ item: i, kind: act.kind })}>
                        {act.label}
                      </RowPrimaryButton>
                    )}
                    <RowEditButton label={`Sửa ${i.name}`} onClick={() => setEditing(i)} />
                    {canDelete && <RowDeleteButton label={`Xoá ${i.name}`} onClick={() => setDeleting(i)} />}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {editing && <PurchaseEditDialog item={editing} facilities={facilities} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá ${deleting?.name ?? ''}?`}
        description="Món hàng bị xoá khỏi Tài sản. Còn khoản chi thì phải xoá các khoản chi trước. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deletePurchaseAction(deleting.assetId)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá món hàng')
          setDeleting(null)
          router.refresh()
        }}
      />
      {adding && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          assetOptions={assetOptions}
          linkedAsset={newAsset}
          open
          onOpenChange={(o) => {
            setAdding(o)
            if (!o) setNewAsset(undefined)
          }}
        />
      )}
      {openId && (
        <PurchaseDetailDialog
          assetId={openId}
          facilities={facilities}
          rooms={rooms}
          canDelete={canDelete}
          open
          onOpenChange={(o) => !o && setOpenId(null)}
        />
      )}
      {quick?.kind === 'spend' && (
        <SpendDialog
          assetId={quick.item.assetId}
          assetLabel={`${quick.item.code} · ${quick.item.name}`}
          facilityName={facilityName(quick.item.facilityId)}
          remaining={quick.item.summary.remaining}
          received={quick.item.state === 'received'}
          open
          onOpenChange={(o) => !o && setQuick(null)}
          onDone={() => router.refresh()}
        />
      )}
      {quick?.kind === 'receive' && (
        <ReceiveDialog
          assetId={quick.item.assetId}
          assetLabel={`${quick.item.code} · ${quick.item.name}`}
          remaining={quick.item.summary.remaining}
          open
          onOpenChange={(o) => !o && setQuick(null)}
          onDone={() => router.refresh()}
        />
      )}
      {quick?.kind === 'allocate' && (
        <AllocateDialog
          assetId={quick.item.assetId}
          assetLabel={`${quick.item.code} · ${quick.item.name}`}
          facilityId={quick.item.facilityId}
          rooms={rooms}
          open
          onOpenChange={(o) => !o && setQuick(null)}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  )
}
