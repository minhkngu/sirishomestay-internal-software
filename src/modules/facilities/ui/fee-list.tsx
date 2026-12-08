'use client'

import { RowDeleteButton, RowEditButton, RowMoreMenu } from '@/components/row-actions'
import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArchiveIcon as Archive, BuildingsIcon as Building2, CopyIcon as Copy } from '@phosphor-icons/react/ssr'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { HoverTip, IconTipGroup } from '@/components/ui/tooltip'
import { Msg, useRun } from '@/components/use-run'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import {
  archiveFeeTypeAction,
  archiveFeeTypesBulkAction,
  createFeeTypeAction,
  deleteFeeTypeAction,
  deleteFeeTypesBulkAction,
  updateFeeTypeAction,
} from '../server/fees/actions'
import { FeeBulkEditDialog } from './fee-bulk-edit-dialog'
import { FeeFacilitiesDialog } from './fee-facilities-dialog'
import { BILLING_OPTIONS, QUANTITY_OPTIONS, feeApplicationSummary, quantityLabel } from './fee-options'
import { FeeTypeForm } from './fee-type-form'

type Facility = { id: string; name: string }
export type FeeListRow = {
  id: string
  name: string
  unitId: string
  defaultPrice: number
  billing: string
  quantityFrom: string
}

const GROUPS = [
  { billing: 'monthly_fixed', title: 'Trả trước, cố định hằng tháng', hint: 'Vào hoá đơn của kỳ đang thu' },
  { billing: 'per_occurrence', title: 'Trả sau, theo lần hoặc tiêu thụ', hint: 'Vào hoá đơn của tháng sau' },
] as const

const COLUMNS = 'lg:grid-cols-[minmax(0,1.5fr)_8.5rem_minmax(0,1fr)_minmax(0,1fr)_auto]'

/** Bảng loại phí gom theo thời điểm thu; thao tác nhanh hiện sẵn ở cuối mỗi dòng. */
export function FeeList({
  fees,
  units,
  facilities,
  defaults,
  prices,
}: {
  fees: FeeListRow[]
  units: { id: string; name: string }[]
  facilities: Facility[]
  defaults: Record<string, string[]>
  prices: Record<string, Record<string, number>>
}) {
  const router = useRouter()
  const unitName = new Map(units.map((u) => [u.id, u.name]))
  const known = new Set<string>(GROUPS.map((g) => g.billing))
  const [q, setQ] = useState('')
  const [unit, setUnit] = useState('')
  const [billing, setBilling] = useState('')
  const [quantity, setQuantity] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [bulkEdit, setBulkEdit] = useState(false)
  const [ask, setAsk] = useState<'archive' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)

  const text = q.trim().toLowerCase()
  const visible = useMemo(
    () =>
      fees.filter(
        (f) =>
          (!text || f.name.toLowerCase().includes(text)) &&
          (!unit || f.unitId === unit) &&
          (!billing || f.billing === billing) &&
          (!quantity || f.quantityFrom === quantity),
      ),
    [fees, text, unit, billing, quantity],
  )
  const filtering = Boolean(text || unit || billing || quantity)
  const chosen = visible.filter((f) => picked.has(f.id))
  const allChosen = visible.length > 0 && chosen.length === visible.length
  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleAll = () =>
    setPicked((cur) => {
      const next = new Set(cur)
      for (const f of visible) {
        if (allChosen) next.delete(f.id)
        else next.add(f.id)
      }
      return next
    })

  async function runBulk(kind: 'archive' | 'delete') {
    setBusy(true)
    const ids = chosen.map((f) => f.id)
    const r = await (kind === 'archive' ? archiveFeeTypesBulkAction({ ids }) : deleteFeeTypesBulkAction({ ids }))
    setBusy(false)
    setAsk(null)
    if (!r.ok) {
      toast.error(r.error)
      return
    }
    const verb = kind === 'archive' ? 'lưu trữ' : 'xoá'
    if (r.data.done) toast.success(`Đã ${verb} ${r.data.done} loại phí`)
    if (r.data.skipped.length)
      toast.error(
        `Không ${verb} được ${r.data.skipped.length}: ${r.data.skipped.map((x) => `${x.name} (${x.reason})`).join('; ')}`,
      )
    setPicked(new Set())
    router.refresh()
  }

  const groups = [
    ...GROUPS.map((g) => ({ ...g, rows: visible.filter((f) => f.billing === g.billing) })),
    { billing: 'other', title: 'Khác', hint: '', rows: visible.filter((f) => !known.has(f.billing)) },
  ].filter((g) => g.rows.length > 0)
  return (
    <IconTipGroup>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Tìm loại phí"
            placeholder="Tìm theo tên loại phí"
            className="h-9 w-full sm:w-60"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <OptionSelect
            ariaLabel="Lọc theo đơn vị"
            className="w-full sm:w-40"
            value={unit}
            onValueChange={setUnit}
            options={[{ value: '', label: 'Mọi đơn vị' }, ...units.map((u) => ({ value: u.id, label: u.name }))]}
          />
          <OptionSelect
            ariaLabel="Lọc theo thời điểm thu"
            className="w-full sm:w-52"
            value={billing}
            onValueChange={setBilling}
            options={[{ value: '', label: 'Mọi thời điểm thu' }, ...BILLING_OPTIONS]}
          />
          <OptionSelect
            ariaLabel="Lọc theo số lượng"
            className="w-full sm:w-48"
            value={quantity}
            onValueChange={setQuantity}
            options={[{ value: '', label: 'Mọi cách tính số lượng' }, ...QUANTITY_OPTIONS]}
          />
          {filtering && (
            <>
              <span className="text-sm text-muted-foreground tabular-nums">
                {visible.length}/{fees.length} loại phí
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQ('')
                  setUnit('')
                  setBilling('')
                  setQuantity('')
                }}
              >
                Xoá lọc
              </Button>
            </>
          )}
        </div>
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
          <div
            className={cn(
              'hidden gap-3 border-b border-border/70 px-4 py-2.5 text-[13px] font-medium text-muted-foreground lg:grid',
              COLUMNS,
            )}
          >
            <span className="flex items-center gap-2.5">
              <input
                type="checkbox"
                aria-label="Chọn tất cả loại phí đang hiện"
                checked={allChosen}
                ref={(el) => {
                  if (el) el.indeterminate = chosen.length > 0 && !allChosen
                }}
                onChange={toggleAll}
                disabled={visible.length === 0}
              />
              Loại phí
            </span>
            <span className="text-right">Đơn giá</span>
            <span>Số lượng theo</span>
            <span>Áp dụng</span>
            <span className="w-[11.5rem] text-right">Thao tác</span>
          </div>
          {groups.map((g) => (
            <section key={g.billing} aria-label={g.title}>
              <div className="flex flex-wrap items-baseline gap-x-2 border-b border-border/60 bg-muted/40 px-4 py-1.5">
                <h3 className="text-[13px] font-semibold">{g.title}</h3>
                {g.hint && <span className="text-xs text-muted-foreground">{g.hint}</span>}
              </div>
              <ul className="divide-y divide-border/60">
                {g.rows.map((fee) => (
                  <FeeRowItem
                    key={fee.id}
                    fee={fee}
                    picked={picked.has(fee.id)}
                    onToggle={() => toggle(fee.id)}
                    unitName={unitName.get(fee.unitId) ?? '—'}
                    units={units}
                    facilities={facilities}
                    defaultFacilityIds={facilities.filter((f) => defaults[f.id]?.includes(fee.id)).map((f) => f.id)}
                    prices={prices[fee.id] ?? {}}
                  />
                ))}
              </ul>
            </section>
          ))}
          {fees.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Chưa có loại phí. Bấm Thêm loại phí để tạo phí đầu tiên.
            </p>
          )}
          {fees.length > 0 && visible.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Không có loại phí khớp bộ lọc. Bấm Xoá lọc để xem lại toàn bộ.
            </p>
          )}
        </div>
      </div>

      {chosen.length > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center gap-2 rounded-2xl border border-border/80 bg-card/95 px-4 py-2.5 shadow-md backdrop-blur-sm">
          <span className="text-sm tabular-nums">Đã chọn {chosen.length}</span>
          <Button type="button" size="sm" onClick={() => setBulkEdit(true)}>
            Sửa hàng loạt
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsk('archive')}>
            Lưu trữ
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsk('delete')}>
            Xoá
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
            Bỏ chọn
          </Button>
        </div>
      )}
      {bulkEdit && (
        <FeeBulkEditDialog
          ids={chosen.map((f) => f.id)}
          units={units}
          open
          onOpenChange={(o) => !o && setBulkEdit(false)}
          onDone={() => {
            setBulkEdit(false)
            setPicked(new Set())
            router.refresh()
          }}
        />
      )}
      <ConfirmDialog
        open={ask === 'archive'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={`Lưu trữ ${chosen.length} loại phí?`}
        description="Các loại phí ẩn khỏi danh sách chọn, hợp đồng đang dùng vẫn giữ. Khôi phục được ở mục Đã lưu trữ."
        confirmLabel="Lưu trữ"
        onConfirm={() => runBulk('archive')}
      />
      <ConfirmDialog
        open={ask === 'delete'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={`Xoá hẳn ${chosen.length} loại phí?`}
        description="Không thể hoàn tác. Loại phí đang dùng trong hợp đồng còn hiệu lực sẽ được bỏ qua, hãy lưu trữ những loại đó."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => runBulk('delete')}
      />
    </IconTipGroup>
  )
}

function FeeRowItem({
  fee,
  picked,
  onToggle,
  unitName,
  units,
  facilities,
  defaultFacilityIds,
  prices,
}: {
  fee: FeeListRow
  picked: boolean
  onToggle: () => void
  unitName: string
  units: { id: string; name: string }[]
  facilities: Facility[]
  defaultFacilityIds: string[]
  prices: Record<string, number>
}) {
  const { pending, error, ok, run } = useRun()
  const [editing, setEditing] = useState(false)
  const [ask, setAsk] = useState<'archive' | 'delete' | null>(null)
  const [selected, setSelected] = useState<Record<string, boolean>>(
    Object.fromEntries(facilities.map((f) => [f.id, defaultFacilityIds.includes(f.id)])),
  )
  const applied = facilities.filter((f) => selected[f.id])
  const priced = applied.filter((f) => prices[f.id] != null)

  const openFacilities = useRef<(() => void) | null>(null)

  return (
    <li
      aria-label={fee.name}
      className={cn('grid grid-cols-2 items-center gap-x-3 gap-y-1.5 px-4 py-3 hover:bg-muted/30', COLUMNS)}
    >
      <label className="col-span-2 flex min-w-0 cursor-pointer items-center gap-2.5 lg:col-span-1">
        <input
          type="checkbox"
          aria-label={`Chọn phí ${fee.name}`}
          className="shrink-0"
          checked={picked}
          onChange={onToggle}
        />
        <span className="min-w-0 truncate font-medium">{fee.name}</span>
      </label>
      <p className="text-sm font-medium tabular-nums lg:text-right">
        {formatVND(fee.defaultPrice)} đ<span className="font-normal text-muted-foreground">/{unitName}</span>
      </p>
      <p className="text-sm text-muted-foreground lg:text-left">{quantityLabel(fee.quantityFrom)}</p>
      <div className="col-span-2 text-sm lg:col-span-1">
        {applied.length === 0 ? (
          <span className="text-muted-foreground">{feeApplicationSummary(0, 0)}</span>
        ) : (
          <HoverTip
            content={
              <div className="space-y-1 px-1.5 py-1">
                {applied.map((f) => (
                  <p key={f.id} className="flex justify-between gap-4">
                    <span>{f.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {prices[f.id] != null ? `${formatVND(prices[f.id])} đ` : 'giá chung'}
                    </span>
                  </p>
                ))}
              </div>
            }
          >
            <button
              type="button"
              className="cursor-help underline decoration-dotted underline-offset-2 hover:text-foreground"
            >
              {feeApplicationSummary(applied.length, priced.length)}
            </button>
          </HoverTip>
        )}
      </div>
      <div className="-ml-1.5 col-span-2 flex items-center gap-0.5 lg:col-span-1 lg:ml-0 lg:w-[11.5rem] lg:justify-end">
        <FeeFacilitiesDialog
          fee={fee}
          facilities={facilities}
          selected={selected}
          prices={prices}
          onSelectedChange={setSelected}
          renderTrigger={(open) => {
            openFacilities.current = open
            return null
          }}
        />
        <RowMoreMenu
          items={[
            {
              key: 'facilities',
              label: 'Áp dụng theo toà',
              icon: <Building2 className="size-4" />,
              onSelect: () => openFacilities.current?.(),
            },
            {
              key: 'copy',
              label: 'Nhân bản',
              icon: <Copy className="size-4" />,
              onSelect: () =>
                run(
                  () =>
                    createFeeTypeAction({
                      name: `${fee.name} (bản sao)`,
                      unitId: fee.unitId,
                      defaultPrice: fee.defaultPrice,
                      billing: fee.billing,
                      quantityFrom: fee.quantityFrom,
                    }),
                  'Đã nhân bản loại phí',
                ),
            },
            {
              key: 'archive',
              label: 'Lưu trữ',
              icon: <Archive className="size-4" />,
              onSelect: () => setAsk('archive'),
            },
          ]}
        />
        <RowEditButton label={`Sửa phí ${fee.name}`} disabled={pending} onClick={() => setEditing(true)} />
        <RowDeleteButton label={`Xoá phí ${fee.name}`} disabled={pending} onClick={() => setAsk('delete')} />
      </div>
      {(error || ok) && (
        <div className="lg:col-span-5">
          <Msg error={error} ok={ok} />
        </div>
      )}

      <FormDialog open={editing} onOpenChange={setEditing} title={`Sửa phí ${fee.name}`} size="md">
        <FeeTypeForm
          units={units}
          initial={fee}
          allowNewUnit={false}
          pending={pending}
          error={error}
          submitLabel="Lưu"
          onCancel={() => setEditing(false)}
          onSubmit={(values) =>
            run(async () => {
              const result = await updateFeeTypeAction(fee.id, values)
              if (result.ok) setEditing(false)
              return result
            })
          }
        />
      </FormDialog>
      <ConfirmDialog
        open={ask === 'archive'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={`Lưu trữ phí ${fee.name}?`}
        description="Loại phí ẩn khỏi danh sách chọn, hợp đồng đang dùng vẫn giữ. Khôi phục được ở mục Đã lưu trữ."
        confirmLabel="Lưu trữ"
        onConfirm={() => run(() => archiveFeeTypeAction(fee.id), 'Đã lưu trữ')}
      />
      <ConfirmDialog
        open={ask === 'delete'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={`Xoá hẳn phí ${fee.name}?`}
        description="Không thể hoàn tác. Phí đang dùng trong hợp đồng còn hiệu lực thì chỉ có thể lưu trữ."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => run(() => deleteFeeTypeAction(fee.id), 'Đã xoá')}
      />
    </li>
  )
}
