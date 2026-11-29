'use client'

import { useState, type ReactNode } from 'react'
import { Archive, Building2, Copy, Pencil, Trash2 } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { HoverTip, IconTip, IconTipGroup } from '@/components/ui/tooltip'
import { Msg, useRun } from '@/components/use-run'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import {
  archiveFeeTypeAction,
  createFeeTypeAction,
  deleteFeeTypeAction,
  updateFeeTypeAction,
} from '../server/fees/actions'
import { FeeFacilitiesDialog } from './fee-facilities-dialog'
import { feeApplicationSummary, quantityLabel } from './fee-options'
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
  const unitName = new Map(units.map((u) => [u.id, u.name]))
  const known = new Set<string>(GROUPS.map((g) => g.billing))
  const groups = [
    ...GROUPS.map((g) => ({ ...g, rows: fees.filter((f) => f.billing === g.billing) })),
    { billing: 'other', title: 'Khác', hint: '', rows: fees.filter((f) => !known.has(f.billing)) },
  ].filter((g) => g.rows.length > 0)
  return (
    <IconTipGroup>
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div
          className={cn(
            'hidden gap-3 border-b border-border/70 px-4 py-2.5 text-[13px] font-medium text-muted-foreground lg:grid',
            COLUMNS,
          )}
        >
          <span>Loại phí</span>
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
      </div>
    </IconTipGroup>
  )
}

function FeeRowItem({
  fee,
  unitName,
  units,
  facilities,
  defaultFacilityIds,
  prices,
}: {
  fee: FeeListRow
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

  const iconButton = (label: string, icon: ReactNode, onClick: () => void, danger = false) => (
    <IconTip label={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`${label} ${fee.name}`}
        disabled={pending}
        className={cn('text-muted-foreground hover:text-foreground', danger && 'hover:text-destructive')}
        onClick={onClick}
      >
        {icon}
      </Button>
    </IconTip>
  )

  return (
    <li
      aria-label={fee.name}
      className={cn('grid grid-cols-2 items-center gap-x-3 gap-y-1.5 px-4 py-3 hover:bg-muted/30', COLUMNS)}
    >
      <p className="col-span-2 min-w-0 truncate font-medium lg:col-span-1">{fee.name}</p>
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
        {iconButton('Sửa phí', <Pencil className="size-4" />, () => setEditing(true))}
        <FeeFacilitiesDialog
          fee={fee}
          facilities={facilities}
          selected={selected}
          prices={prices}
          onSelectedChange={setSelected}
          renderTrigger={(open) => iconButton('Áp dụng theo toà cho phí', <Building2 className="size-4" />, open)}
        />
        {iconButton('Nhân bản phí', <Copy className="size-4" />, () =>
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
        )}
        {iconButton('Lưu trữ phí', <Archive className="size-4" />, () => setAsk('archive'))}
        {iconButton('Xoá phí', <Trash2 className="size-4" />, () => setAsk('delete'), true)}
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
