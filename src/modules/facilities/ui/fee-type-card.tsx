'use client'

import { useState } from 'react'
import { Copy, Ellipsis, Archive, Trash2 } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { billingLabel, feeApplicationSummary, quantityLabel } from './fee-options'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { FeeFacilitiesDialog } from './fee-facilities-dialog'
import { FeeTypeForm } from './fee-type-form'
import { Msg, useRun } from '@/components/use-run'
import { formatVND } from '@/domain/money'
import {
  archiveFeeTypeAction,
  createFeeTypeAction,
  deleteFeeTypeAction,
  updateFeeTypeAction,
} from '../server/fees/actions'

type FacilityOption = { id: string; name: string }

type Props = {
  fee: { id: string; name: string; unitId: string; defaultPrice: number; billing: string; quantityFrom: string }
  unitName: string
  units: { id: string; name: string }[]
  facilities: FacilityOption[]
  defaultFacilityIds: string[]
  prices: Record<string, number>
}

export function FeeTypeCard({ fee, unitName, units, facilities, defaultFacilityIds, prices }: Props) {
  const { pending, error, ok, run } = useRun()
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<Record<string, boolean>>(
    Object.fromEntries(facilities.map((f) => [f.id, defaultFacilityIds.includes(f.id)])),
  )
  const appliedFacilities = facilities.filter((f) => selected[f.id])
  const priceEntries = appliedFacilities.filter((f) => prices[f.id] != null).map((f) => [f.name, prices[f.id]] as const)

  const [ask, setAsk] = useState<'archive' | 'delete' | null>(null)

  /** Nhân bản: tạo loại phí mới cùng đơn vị, đơn giá, kiểu phí, cách lấy số lượng; chưa áp dụng toà nào. */
  function duplicate() {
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
    )
  }

  return (
    <article aria-label={fee.name} className="space-y-3 rounded-md border bg-card p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-medium">{fee.name}</p>
          <p className="text-xs text-muted-foreground">
            {unitName} · {formatVND(fee.defaultPrice)} đ · {billingLabel(fee.billing)}
            {` · ${quantityLabel(fee.quantityFrom)}`}
          </p>
          <p className="text-xs text-muted-foreground">
            {appliedFacilities.length === 0 ? (
              feeApplicationSummary(0, 0)
            ) : (
              <Popover>
                <PopoverTrigger
                  openOnHover
                  delay={100}
                  render={
                    <button
                      type="button"
                      className="cursor-help underline decoration-dotted underline-offset-2 hover:text-foreground"
                    />
                  }
                >
                  {feeApplicationSummary(appliedFacilities.length, priceEntries.length)}
                </PopoverTrigger>
                <PopoverContent className="w-auto min-w-48 space-y-1 text-xs">
                  {appliedFacilities.map((f) => (
                    <p key={f.id} className="flex justify-between gap-4">
                      <span>{f.name}</span>
                      <span className="text-muted-foreground">
                        {prices[f.id] != null ? `${formatVND(prices[f.id])} đ` : 'giá chung'}
                      </span>
                    </p>
                  ))}
                </PopoverContent>
              </Popover>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <FeeFacilitiesDialog
            fee={fee}
            facilities={facilities}
            selected={selected}
            prices={prices}
            onSelectedChange={setSelected}
          />
          {!editing && (
            <>
              <Button size="sm" variant="outline" aria-label={`Sửa phí ${fee.name}`} onClick={() => setEditing(true)}>
                Sửa
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Thao tác nhanh phí ${fee.name}`}
                  disabled={pending}
                  className={cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }))}
                >
                  <Ellipsis className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-max min-w-44 [&_[role=menuitem]]:whitespace-nowrap">
                  <DropdownMenuItem onClick={duplicate}>
                    <Copy className="size-4" />
                    Nhân bản
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setAsk('archive')}>
                    <Archive className="size-4" />
                    Lưu trữ
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setAsk('delete')}>
                    <Trash2 className="size-4" />
                    Xoá
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <div className="space-y-3">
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
        </div>
      ) : null}

      {!editing && <Msg error={error} ok={ok} />}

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
    </article>
  )
}
