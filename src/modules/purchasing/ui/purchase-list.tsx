'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckIcon as Check, CaretDownIcon as ChevronDown, WalletIcon as Wallet } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { RowDeleteButton, RowEditButton, RowExtrasMenu } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusChip, TAG_SIZE, TAG_TONE } from '@/components/status-chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { HoverTip } from '@/components/ui/tooltip'
import { ASSET_GROUP_LABELS, type AssetGroup } from '@/domain/asset-labels'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import { ContactChip, type ContactOption } from '@/modules/contacts/ui'
import type { PurchaseState } from '../domain/purchase-state'
import { deletePurchaseAction, revertPurchaseReceiveAction } from '../server/purchases/actions'
import type { PurchaseItem } from '../server/purchases/service'
import { PurchaseDetailDialog } from './purchase-detail'
import { PurchaseEditDialog } from './purchase-edit'
import {
  PurchaseFormDialog,
  type PurchaseCategoryOption,
  type PurchaseModelOption,
  type PurchaseStockOption,
} from './purchase-form'
import { ReceiveDialog } from './receive-dialog'
import { SpendDialog } from './spend-dialog'

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

const STATE_LABELS: Record<PurchaseState, string> = {
  ordered: 'Đã đặt',
  received: 'Đã nhận',
}

const STATE_CHIP: Record<PurchaseState, string> = {
  ordered: TAG_TONE.warn,
  received: TAG_TONE.info,
}

type QuickAction = { kind: 'receive' }

export function PurchaseList({
  items,
  facilities,
  rooms,
  contactOptions,
  models = [],
  categories = [],
  stockOptions = [],
  canEdit = true,
  canDelete,
  initialOpenId,
}: {
  items: PurchaseItem[]
  facilities: { id: string; name: string; commonLocations?: string[] }[]
  rooms: { id: string; code: string; facilityId: string }[]
  contactOptions: ContactOption[] | null
  models?: PurchaseModelOption[]
  categories?: PurchaseCategoryOption[]
  stockOptions?: PurchaseStockOption[]
  canEdit?: boolean
  canDelete: boolean
  initialOpenId?: string
}) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [group, setGroup] = useState('')
  const [status, setStatus] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(initialOpenId ?? null)
  const [quick, setQuick] = useState<{ item: PurchaseItem; kind: QuickAction['kind'] } | null>(null)
  const [editing, setEditing] = useState<PurchaseItem | null>(null)
  const [deleting, setDeleting] = useState<PurchaseItem | null>(null)
  const [reverting, setReverting] = useState<PurchaseItem | null>(null)
  const [statusMenuId, setStatusMenuId] = useState<string | null>(null)
  const [paying, setPaying] = useState<PurchaseItem | null>(null)
  const [pending, start] = useTransition()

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
        (!status || i.state === status) &&
        (!supplierId || i.contacts.some((c) => c.id === supplierId)) &&
        (!text || fold(`${i.name} ${i.code} ${i.brand} ${i.model} ${i.categoryName}`).includes(text)),
    )
  }, [items, q, facilityId, group, status, supplierId])

  const waiting = shown.filter((i) => i.state === 'ordered').length
  const totalCost = shown.reduce((n, i) => n + i.expectedPrice, 0)
  const receivedCount = shown.filter((i) => i.state === 'received').length
  const totalOwed = shown.reduce((n, i) => n + i.summary.remaining, 0)
  const facilityName = (id: string | null) => (id ? (facilities.find((f) => f.id === id)?.name ?? '') : 'Mua chung')
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, `Phòng ${r.code}`])), [rooms])
  // Vị trí chỉ nói chỗ đặt; cơ sở có cột riêng.
  const formatLoc = (kind: string, id: string) => {
    if (kind === 'room') return roomMap.get(id) ?? 'Phòng'
    if (kind === 'warehouse') return 'Kho'
    if (kind === 'common') return 'Khu chung'
    return 'Chưa xếp'
  }

  return (
    <div className="space-y-4">
      {/* Điện thoại: một con số cần xử lý là tiền còn phải trả. */}
      <div className="rounded-2xl border border-border/70 bg-card px-4 py-3 md:hidden">
        <p className="text-[13px] text-muted-foreground">Còn phải trả</p>
        <p className="text-2xl font-semibold tabular-nums">{formatVND(totalOwed)} đ</p>
        <p className="text-[13px] text-muted-foreground">
          {waiting > 0 ? `${waiting} lô đang chờ hàng` : 'Không có lô nào chờ hàng'}
        </p>
      </div>
      <div className="max-md:hidden">
        <div className="grid grid-cols-1 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {(
            [
              ['Đang chờ hàng', String(waiting), 'lô'],
              ['Tổng chi phí', formatVND(totalCost), 'đ'],
              ['Đã nhận', String(receivedCount), 'lô'],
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
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Tìm lô hàng"
          placeholder="Tìm tên, mã lô, hãng, model…"
          className="h-9 min-w-0 flex-1 basis-56"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div data-filters className="contents">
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
              ...(Object.keys(STATE_LABELS) as PurchaseState[]).map((s) => ({
                value: s,
                label: STATE_LABELS[s],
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
        </div>
        {canEdit && (
          <Button data-fab className="ml-auto" onClick={() => setAdding(true)}>
            Thêm lô mua hàng
          </Button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="overflow-x-auto">
          {/* Một lưới chung: tiêu đề và mọi dòng dùng lại cùng bộ cột (subgrid) nên luôn thẳng hàng. */}
          <div className="lg:grid lg:w-max lg:min-w-full lg:grid-cols-[auto_4.5rem_minmax(7.5rem,1fr)_5.25rem_minmax(5rem,auto)_minmax(4.5rem,auto)_minmax(5.5rem,auto)_4.5rem_5.5rem_minmax(5.75rem,auto)_minmax(6.25rem,auto)_auto] lg:gap-x-4 min-[90rem]:gap-x-6">
            <div className="col-span-full hidden grid-cols-subgrid border-b border-border/70 px-3 min-[90rem]:px-4 py-2.5 text-[13px] text-muted-foreground lg:grid">
              <span className="lg:order-[-2]">Mã lô</span>
              <span className="lg:order-[-2]">Danh mục</span>
              <span>Cơ sở</span>
              <span>Nhà cung cấp</span>
              <span>Vị trí</span>
              <span className="text-right">Số lượng</span>
              <span className="text-right">Chưa phân bổ</span>
              <span className="text-right">Đơn giá</span>
              <span className="text-right">Tổng chi phí</span>
              <span className="lg:order-[-1]">Trạng thái</span>
              <span className="lg:order-first">Thao tác</span>
            </div>
            {shown.length === 0 ? (
              <p className="col-span-full px-4 py-10 text-center text-sm text-muted-foreground">
                {items.length === 0
                  ? 'Chưa có lô nào cần mua. Thêm lô đầu tiên để theo dõi và xác nhận hàng về.'
                  : 'Không có lô nào khớp bộ lọc.'}
              </p>
            ) : (
              <ul className="divide-y divide-border/60 lg:col-span-full lg:grid lg:grid-cols-subgrid">
                {shown.map((i) => {
                  const unitPrice = i.quantity > 0 ? Math.round(i.expectedPrice / i.quantity) : 0
                  const placedCount =
                    i.trackingGroup === 'stock' ? (i.state === 'received' ? i.quantity : 0) : i.allocatedCount
                  const remainingQty = Math.max(0, i.quantity - placedCount)
                  const locLines =
                    i.trackingGroup === 'stock'
                      ? i.state === 'received'
                        ? [{ label: 'Kho', count: i.quantity }]
                        : []
                      : i.locations.map((l) => ({ label: formatLoc(l.kind, l.id), count: l.count }))
                  const locSummary =
                    locLines.length === 0
                      ? '—'
                      : locLines.length === 1
                        ? locLines[0].label
                        : `${locLines.length} vị trí`
                  return (
                    <li
                      key={i.id}
                      data-record-id={i.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 hover:bg-muted/30 lg:col-span-full lg:grid-cols-subgrid lg:gap-x-3 lg:px-3 min-[90rem]:gap-x-6 min-[90rem]:px-4"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenId(i.id)}
                        className="hidden whitespace-nowrap text-left text-xs font-medium tabular-nums lg:order-[-2] text-muted-foreground hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
                      >
                        {i.code}
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenId(i.id)}
                        className="min-w-0 text-left max-lg:col-span-2 lg:order-[-2] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <span className="block truncate text-sm font-medium hover:underline lg:overflow-visible lg:whitespace-nowrap">
                          <span className="mr-1.5 font-normal text-muted-foreground lg:hidden">{i.code}</span>
                          {i.categoryName || i.name}
                        </span>
                        {i.categoryName && i.name && (
                          <span className="block truncate text-xs text-muted-foreground lg:overflow-visible lg:whitespace-nowrap">
                            {i.name}
                            {i.brand || i.model ? ` (${[i.brand, i.model].filter(Boolean).join(' ')})` : ''}
                          </span>
                        )}
                      </button>
                      <span className="hidden whitespace-nowrap text-sm lg:flex lg:items-center">
                        {facilityName(i.facilityId)}
                      </span>
                      <span className="hidden whitespace-nowrap lg:flex lg:items-center">
                        {i.contacts[0] ? (
                          <ContactChip contact={i.contacts[0]} />
                        ) : (
                          <span className="text-sm text-muted-foreground">—</span>
                        )}
                      </span>
                      <div className="hidden whitespace-nowrap lg:flex lg:items-center">
                        {locLines.length > 0 ? (
                          <HoverTip
                            content={
                              <div className="w-60 space-y-1 p-1 text-xs">
                                <div className="border-b border-border/60 pb-1 font-medium text-foreground">
                                  Chi tiết vị trí ({i.code})
                                </div>
                                <ul className="max-h-44 space-y-1 overflow-y-auto text-muted-foreground">
                                  {locLines.map((line) => (
                                    <li key={line.label} className="flex items-center justify-between gap-2">
                                      <span className="truncate text-foreground">{line.label}</span>
                                      <span className="shrink-0 tabular-nums">
                                        {line.count} {i.unit}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            }
                          >
                            <StatusChip tone="plain" className="cursor-default">
                              {locSummary}
                            </StatusChip>
                          </HoverTip>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                      <div className="hidden whitespace-nowrap text-right text-sm tabular-nums text-foreground lg:block">
                        {i.quantity} <span className="text-xs text-muted-foreground">{i.unit}</span>
                      </div>
                      <div
                        className={cn(
                          'hidden whitespace-nowrap text-right text-sm tabular-nums lg:block',
                          remainingQty > 0 ? 'font-medium text-amber-700' : 'text-muted-foreground',
                        )}
                      >
                        {remainingQty > 0 ? (
                          <>
                            {remainingQty} <span className="text-xs font-normal text-muted-foreground">{i.unit}</span>
                          </>
                        ) : (
                          '—'
                        )}
                      </div>
                      <div className="hidden whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground lg:block">
                        {formatVND(unitPrice)} đ
                      </div>
                      <div className="col-span-2 min-w-0 lg:col-span-1 lg:text-right lg:whitespace-nowrap">
                        <p className="font-medium tabular-nums text-foreground max-lg:text-lg lg:text-sm">
                          {formatVND(i.expectedPrice)} đ
                        </p>
                        {/* Tiến độ trả tiền độc lập với tiến độ nhận hàng, phân bổ. */}
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {i.summary.spent === 0
                            ? 'Chưa trả'
                            : i.summary.remaining > 0
                              ? `Còn trả ${formatVND(i.summary.remaining)} đ`
                              : 'Đã trả đủ'}
                        </p>
                        <p className="text-xs tabular-nums text-muted-foreground lg:hidden">
                          {i.quantity} {i.unit} × {formatVND(unitPrice)} đ, {facilityName(i.facilityId)}
                        </p>
                        {i.summary.spent > 0 && i.expectedPrice > 0 && (
                          <span
                            aria-hidden
                            className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted lg:hidden"
                          >
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, (i.summary.spent / i.expectedPrice) * 100)}%` }}
                            />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-start gap-2 lg:order-[-1]">
                        {canEdit ? (
                          <Popover open={statusMenuId === i.id} onOpenChange={(o) => setStatusMenuId(o ? i.id : null)}>
                            <PopoverTrigger
                              type="button"
                              aria-label={`Đổi trạng thái ${i.code}`}
                              className={cn(TAG_SIZE, 'gap-1 transition-colors hover:opacity-85', STATE_CHIP[i.state])}
                            >
                              <span>{STATE_LABELS[i.state]}</span>
                              <ChevronDown className="size-3 opacity-70" />
                            </PopoverTrigger>
                            <PopoverContent align="start" className="w-40 gap-0.5 p-1.5">
                              {(['ordered', 'received'] as const).map((st) => {
                                const active = i.state === st
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => {
                                      setStatusMenuId(null)
                                      if (active) return
                                      if (st === 'ordered') {
                                        setReverting(i)
                                      } else {
                                        setQuick({ item: i, kind: 'receive' })
                                      }
                                    }}
                                    className={cn(
                                      'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent',
                                      active && 'bg-accent/70',
                                    )}
                                  >
                                    <span className={cn(TAG_SIZE, STATE_CHIP[st])}>{STATE_LABELS[st]}</span>
                                    {active && <Check className="size-3.5 text-primary" />}
                                  </button>
                                )
                              })}
                            </PopoverContent>
                          </Popover>
                        ) : (
                          <span className={cn(TAG_SIZE, STATE_CHIP[i.state])}>{STATE_LABELS[i.state]}</span>
                        )}
                      </div>
                      <span className="flex shrink-0 items-center justify-end gap-1 max-lg:gap-2 lg:order-first lg:justify-start">
                        {canEdit && (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Chi tiền ${i.name}`}
                            title="Chi tiền"
                            className={cn(
                              'text-muted-foreground hover:text-foreground',
                              i.summary.remaining > 0 &&
                                'max-lg:h-10 max-lg:w-auto max-md:w-auto max-lg:gap-1.5 max-lg:border max-lg:border-primary/40 max-lg:px-4 max-lg:text-primary',
                            )}
                            onClick={() => setPaying(i)}
                          >
                            <Wallet className="size-4" />
                            {i.summary.remaining > 0 && <span className="lg:hidden">Chi tiền</span>}
                          </Button>
                        )}
                        {canEdit && <RowEditButton label={`Sửa ${i.name}`} onClick={() => setEditing(i)} />}
                        {canDelete && <RowDeleteButton label={`Xoá ${i.name}`} onClick={() => setDeleting(i)} />}
                        <RowExtrasMenu mode="inline" />
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {editing && (
        <PurchaseEditDialog
          item={editing}
          facilities={facilities}
          models={models}
          categories={categories}
          stockOptions={stockOptions}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá ${deleting?.name ?? ''}?`}
        description="Chỉ xoá được lô chưa nhận hàng và chưa có khoản chi. Không hoàn tác được."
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
      <ConfirmDialog
        open={!!reverting}
        onOpenChange={(o) => !o && setReverting(null)}
        title={`Chuyển ${reverting?.code ?? ''} về Đã đặt?`}
        description="Hệ thống sẽ hoàn tác lần nhận hàng (xoá các tài sản chưa xếp hoặc trừ lại tồn kho vật tư vừa cộng)."
        confirmLabel="Chuyển về Đã đặt"
        destructive
        onConfirm={() => {
          if (!reverting || pending) return
          start(async () => {
            const r = await revertPurchaseReceiveAction(reverting.id)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã chuyển lô về trạng thái Đã đặt')
            setReverting(null)
            router.refresh()
          })
        }}
      />
      {canEdit && adding && (
        <PurchaseFormDialog
          facilities={facilities}
          contactOptions={contactOptions}
          models={models}
          categories={categories}
          stockOptions={stockOptions}
          open
          onOpenChange={setAdding}
        />
      )}
      {openId && (
        <PurchaseDetailDialog
          purchaseId={openId}
          facilities={facilities}
          rooms={rooms}
          models={models}
          categories={categories}
          stockOptions={stockOptions}
          canEdit={canEdit}
          canDelete={canDelete}
          open
          onOpenChange={(o) => !o && setOpenId(null)}
        />
      )}
      {quick?.kind === 'receive' && (
        <ReceiveDialog
          purchaseId={quick.item.id}
          facilityId={quick.item.facilityId}
          facilities={facilities}
          rooms={rooms}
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
      {paying && (
        <SpendDialog
          purchaseId={paying.id}
          assetLabel={`${paying.code} · ${paying.name}`}
          facilityName={facilityName(paying.facilityId)}
          remaining={paying.summary.remaining}
          received={paying.state === 'received'}
          open
          onOpenChange={(o) => !o && setPaying(null)}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  )
}
