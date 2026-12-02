'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { RowDeleteButton, RowEditButton, RowPrimaryButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ASSET_GROUP_LABELS, type AssetGroup } from '@/domain/asset-labels'
import { formatVND } from '@/domain/money'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { ContactChip, type ContactOption } from '@/modules/contacts/ui'
import { PURCHASE_STATUS_LABELS, type PurchaseStatus } from '../domain/purchase-state'
import { deletePurchaseAction } from '../server/purchases/actions'
import type { PurchaseItem } from '../server/purchases/service'
import { PurchaseDetailDialog } from './purchase-detail'
import { PurchaseEditDialog } from './purchase-edit'
import {
  PurchaseFormDialog,
  type PurchaseAssetOption,
  type PurchaseCategoryOption,
  type PurchaseLinkedAsset,
  type PurchaseModelOption,
  type PurchaseStockOption,
} from './purchase-form'
import { ReceiveDialog } from './receive-dialog'
import { SpendDialog } from './spend-dialog'

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

const STATUS_CHIP: Record<PurchaseStatus, string> = {
  ordered: 'border-amber-200 bg-amber-50 text-amber-900',
  received: 'border-border bg-muted/60 text-foreground/80',
  allocated: 'border-primary/30 bg-primary/10 text-primary',
}

type Action = { label: string; kind: 'spend' | 'receive' }
function nextAction(i: PurchaseItem): Action | null {
  if (i.state === 'ordered')
    return i.summary.remaining > 0 ? { label: 'Chi tiền', kind: 'spend' } : { label: 'Nhập kho', kind: 'receive' }
  return null
}

export function PurchaseList({
  items,
  facilities,
  rooms,
  contactOptions,
  models = [],
  categories = [],
  assetOptions = [],
  stockOptions = [],
  canEdit = true,
  canDelete,
  initialOpenId,
  initialNewAsset,
}: {
  items: PurchaseItem[]
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  models?: PurchaseModelOption[]
  categories?: PurchaseCategoryOption[]
  assetOptions?: PurchaseAssetOption[]
  stockOptions?: PurchaseStockOption[]
  canEdit?: boolean
  canDelete: boolean
  initialOpenId?: string
  initialNewAsset?: PurchaseLinkedAsset
}) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [group, setGroup] = useState('')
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
        (!group || i.trackingGroup === group) &&
        (!status || i.status === status) &&
        (!supplierId || i.contacts.some((c) => c.id === supplierId)) &&
        (!text || fold(`${i.name} ${i.code} ${i.brand} ${i.model} ${i.categoryName}`).includes(text)),
    )
  }, [items, q, facilityId, group, status, supplierId])

  const waiting = shown.filter((i) => i.status === 'ordered').length
  const spent = shown.reduce((n, i) => n + i.summary.spent, 0)
  const missing = shown.reduce((n, i) => n + i.summary.remaining, 0)
  const unplaced = shown.filter((i) => i.status === 'received').length
  const facilityName = (id: string | null) => (id ? (facilities.find((f) => f.id === id)?.name ?? '') : 'Mua chung')

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-y-0">
        {(
          [
            ['Đang chờ hàng', String(waiting), 'lô'],
            ['Tổng đã chi', formatVND(spent), 'đ'],
            ['Còn thiếu so với dự kiến', formatVND(missing), 'đ'],
            ['Đã nhận chưa xếp', String(unplaced), 'lô'],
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
          aria-label="Tìm lô hàng"
          placeholder="Tìm tên, mã lô, hãng, model…"
          className="h-9 min-w-0 flex-1 basis-56"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <OptionSelect
          ariaLabel="Toà"
          className="w-full sm:w-40"
          value={facilityId}
          onValueChange={setFacilityId}
          options={[{ value: '', label: 'Mọi toà' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
        />
        <OptionSelect
          ariaLabel="Nhóm"
          className="w-full sm:w-44"
          value={group}
          onValueChange={setGroup}
          options={[
            { value: '', label: 'Mọi nhóm' },
            ...(Object.keys(ASSET_GROUP_LABELS) as AssetGroup[]).map((g) => ({
              value: g,
              label: ASSET_GROUP_LABELS[g],
            })),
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
        {canEdit && (
          <Button
            className="ml-auto"
            onClick={() => {
              setNewAsset(undefined)
              setAdding(true)
            }}
          >
            Thêm lô mua hàng
          </Button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_10rem_11rem] gap-3 border-b border-border/70 px-4 py-2.5 text-[13px] text-muted-foreground lg:grid">
          <span>Lô hàng / Mẫu</span>
          <span>Nhà cung cấp</span>
          <span>Đã chi / Dự kiến</span>
          <span>Trạng thái</span>
          <span className="text-right">Thao tác</span>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {items.length === 0
              ? 'Chưa có lô nào cần mua. Thêm lô đầu tiên để theo dõi chi tiền và nhập kho.'
              : 'Không có lô nào khớp bộ lọc.'}
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {shown.map((i) => {
              const act = nextAction(i)
              const pct = i.expectedPrice > 0 ? Math.min(100, Math.round((i.summary.spent / i.expectedPrice) * 100)) : 0
              return (
                <li
                  key={i.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 hover:bg-muted/30 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_10rem_11rem]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenId(i.id)}
                    className="min-w-0 text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span className="block truncate text-sm font-medium hover:underline">
                      {i.name}
                      {(i.brand || i.model) && (
                        <span className="ml-1.5 font-normal text-muted-foreground">
                          ({[i.brand, i.model].filter(Boolean).join(' ')})
                        </span>
                      )}
                    </span>
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{i.code}</span>
                      <span>
                        · SL {i.quantity} {i.unit}
                      </span>
                      <span
                        className={cn(
                          'truncate rounded-full border px-1.5',
                          i.facilityId ? facilityColor(i.facilityId) : 'border-border/70',
                        )}
                      >
                        {facilityName(i.facilityId)}
                      </span>
                      <span className="rounded-full border border-border/70 px-1.5">
                        {ASSET_GROUP_LABELS[i.trackingGroup]}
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
                  <div className="flex flex-col gap-0.5">
                    <span className={cn('w-fit rounded-full border px-2 py-0.5 text-xs', STATUS_CHIP[i.status])}>
                      {PURCHASE_STATUS_LABELS[i.status]}
                    </span>
                    {i.state === 'received' && i.trackingGroup !== 'stock' && (
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        Đã xếp {i.allocatedCount}/{i.assetCount}
                      </span>
                    )}
                  </div>
                  <span className="flex items-center justify-end gap-1">
                    {canEdit && act && (
                      <RowPrimaryButton onClick={() => setQuick({ item: i, kind: act.kind })}>
                        {act.label}
                      </RowPrimaryButton>
                    )}
                    {canEdit && i.status === 'received' && i.trackingGroup !== 'stock' && (
                      <RowPrimaryButton onClick={() => setOpenId(i.id)}>Phân bổ</RowPrimaryButton>
                    )}
                    {canEdit && <RowEditButton label={`Sửa ${i.name}`} onClick={() => setEditing(i)} />}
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
        description="Chỉ xoá được lô chưa nhập kho và chưa có khoản chi. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deletePurchaseAction(deleting.id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá lô mua hàng')
          setDeleting(null)
          router.refresh()
        }}
      />
      {canEdit && adding && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          models={models}
          categories={categories}
          assetOptions={assetOptions}
          stockOptions={stockOptions}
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
          purchaseId={openId}
          facilities={facilities}
          rooms={rooms}
          canEdit={canEdit}
          canDelete={canDelete}
          open
          onOpenChange={(o) => !o && setOpenId(null)}
        />
      )}
      {quick?.kind === 'spend' && (
        <SpendDialog
          purchaseId={quick.item.id}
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
          purchaseId={quick.item.id}
          facilityId={quick.item.facilityId}
          facilities={facilities}
          assetLabel={`${quick.item.code} · ${quick.item.name}`}
          trackingGroup={quick.item.trackingGroup}
          quantity={quick.item.quantity}
          unit={quick.item.unit}
          remaining={quick.item.summary.remaining}
          open
          onOpenChange={(o) => !o && setQuick(null)}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  )
}
