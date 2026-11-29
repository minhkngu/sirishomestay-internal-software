'use client'

import { useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Msg, useRun } from '@/components/use-run'
import { updateFeeTypesBulkAction } from '../server/fees/actions'
import { BILLING_OPTIONS, QUANTITY_OPTIONS } from './fee-options'

const KEEP = ''

/** Sửa nhiều loại phí một lúc: mỗi trường mặc định "Giữ nguyên", chỉ trường nào chọn mới đổi. */
export function FeeBulkEditDialog({
  ids,
  units,
  open,
  onOpenChange,
  onDone,
}: {
  ids: string[]
  units: { id: string; name: string }[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { pending, error, run } = useRun()
  const [unitId, setUnitId] = useState(KEEP)
  const [billing, setBilling] = useState(KEEP)
  const [quantityFrom, setQuantityFrom] = useState(KEEP)
  const [priceMode, setPriceMode] = useState<'keep' | 'set' | 'percent'>('keep')
  const [priceValue, setPriceValue] = useState('')
  const [percent, setPercent] = useState('')

  const keepOption = { value: KEEP, label: 'Giữ nguyên' }
  const priceReady =
    priceMode === 'keep' ||
    (priceMode === 'set' && /^\d+$/.test(priceValue.trim())) ||
    (priceMode === 'percent' && percent.trim() !== '' && Number.isFinite(Number(percent)))
  const changed = Boolean(unitId || billing || quantityFrom || priceMode !== 'keep')

  function submit() {
    run(async () => {
      const result = await updateFeeTypesBulkAction({
        ids,
        ...(unitId ? { unitId } : {}),
        ...(billing ? { billing } : {}),
        ...(quantityFrom ? { quantityFrom } : {}),
        ...(priceMode === 'set' ? { price: { mode: 'set', value: Number(priceValue) } } : {}),
        ...(priceMode === 'percent' ? { price: { mode: 'percent', value: Number(percent) } } : {}),
      })
      if (result.ok) onDone()
      return result
    }, `Đã sửa ${ids.length} loại phí`)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Sửa ${ids.length} loại phí`}
      description="Chỉ những mục bạn đổi khỏi Giữ nguyên mới được áp dụng cho tất cả loại phí đã chọn."
      size="md"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="bulk-unit">Đơn vị tính</Label>
          <OptionSelect
            id="bulk-unit"
            value={unitId}
            onValueChange={setUnitId}
            options={[keepOption, ...units.map((u) => ({ value: u.id, label: u.name }))]}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bulk-billing">Thời điểm thu</Label>
          <OptionSelect
            id="bulk-billing"
            value={billing}
            onValueChange={setBilling}
            options={[keepOption, ...BILLING_OPTIONS]}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="bulk-qty">Số lượng lấy từ</Label>
          <OptionSelect
            id="bulk-qty"
            value={quantityFrom}
            onValueChange={setQuantityFrom}
            options={[keepOption, ...QUANTITY_OPTIONS]}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bulk-price-mode">Đơn giá mặc định</Label>
          <OptionSelect
            id="bulk-price-mode"
            value={priceMode}
            onValueChange={(v) => setPriceMode(v as typeof priceMode)}
            options={[
              { value: 'keep', label: 'Giữ nguyên' },
              { value: 'set', label: 'Đặt một giá mới cho tất cả' },
              { value: 'percent', label: 'Tăng hoặc giảm theo %' },
            ]}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bulk-price-value">
            {priceMode === 'percent' ? 'Phần trăm (âm là giảm)' : 'Giá mới (VND)'}
          </Label>
          {priceMode === 'percent' ? (
            <Input
              id="bulk-price-value"
              inputMode="decimal"
              placeholder="Ví dụ: 10 hoặc -5"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
            />
          ) : (
            <MoneyInput
              id="bulk-price-value"
              placeholder="0"
              disabled={priceMode === 'keep'}
              value={priceValue}
              onValueChange={setPriceValue}
            />
          )}
        </div>
        <div className="sm:col-span-2">
          <Msg error={error} ok={null} />
        </div>
        <div className="flex justify-end gap-2 pt-1 sm:col-span-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending || !changed || !priceReady} onClick={submit}>
            Áp dụng cho {ids.length} loại phí
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
