'use client'

import { useState } from 'react'
import { OptionSelect } from '@/components/option-select'
import { CaretDownIcon as CaretDown, PaperclipIcon as Paperclip } from '@phosphor-icons/react/ssr'
import { RowRemoveButton } from '@/components/row-actions'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import {
  canAdjustAmount,
  comparablePrice,
  oldPriceOf,
  REFUND_KIND_LABELS,
  REFUND_KINDS,
  type RefundKind,
} from '../domain/payment-request'
import type { RequestFormData } from '../server/requests/sources'
import { LineSourceInfo } from './line-source-info'
import { manualLineMissing, type DraftLine } from './pick-lines'

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
    </div>
  )
}

/** Một khoản trong đợt: nội dung và số tiền. */
export function LineCard({
  line,
  options,
  onChange,
  onRemove,
  folded = false,
  onFoldChange,
  hideAmount = false,
}: {
  line: DraftLine
  options: RequestFormData
  onChange: (patch: Partial<DraftLine>) => void
  onRemove: () => void
  /** Khoản nhập tay đang thu gọn thành một dòng tóm tắt. */
  folded?: boolean
  onFoldChange?: (folded: boolean) => void
  /** Phiếu chỉ có tổng: khoản không nhập số tiền, giá cũ hay lý do điều chỉnh. */
  hideAmount?: boolean
}) {
  const manual = line.type.startsWith('manual_')
  const refund = line.type === 'manual_refund'
  const advance = line.type === 'advance'
  const id = (name: string) => `${line.key}-${name}`
  const sources = {
    incident: options.incidents,
    maintenance: options.logs,
    purchase: options.purchases,
    advance: options.advances,
    manual_repair: [],
    manual_advance: [],
    manual_refund: [],
    manual_other: [],
  }
  const source = sources[line.type].find((s) => s.id === line.sourceId)
  const oldPrice =
    !hideAmount && line.amount && canAdjustAmount(line.type)
      ? oldPriceOf(
          Number(line.amount),
          comparablePrice(line.type, line.purchaseKind, line.sourcePrice),
          line.saved ?? null,
        )
      : null

  // Khoản chọn từ danh sách chỉ hiện một dòng (nội dung + số tiền); ghi chú, ảnh gập lại cho đỡ dài khi chọn nhiều.
  // Khoản nhập tay (phải điền nội dung, cơ sở) và khoản đã sửa giá (phải ghi lý do) luôn mở sẵn.
  const [more, setMore] = useState(false)
  const forced = manual || oldPrice !== null
  // Khoản Khác bỏ trống cơ sở được khi người lập xem được tất cả toà (khoản chung).
  const facilityOptional = line.type === 'manual_other' && options.canCommon
  const missing = manual ? manualLineMissing(line, options.canCommon) : []
  const expanded = !folded && (forced || more)
  const summary = [
    refund && line.refundKind ? REFUND_KIND_LABELS[line.refundKind] : '',
    options.facilities.find((f) => f.id === line.facilityId)?.name ?? '',
    line.note.trim(),
  ].filter(Boolean)
  const hasExtra = !!line.note.trim() || line.photos.length > 0 || line.savedPhotos > 0
  const name = line.title || 'khoản nhập tay'

  return (
    <li className="rounded-xl border border-border/80 p-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <p className="min-w-0 flex-1 basis-48 text-[13px] font-semibold">
          {source ? <LineSourceInfo type={line.type} source={source} /> : line.title || 'Khoản nhập tay'}
          {line.date && (
            <span className="block text-xs font-normal text-muted-foreground">
              Ngày phát sinh: {formatDateVN(line.date)}
            </span>
          )}
          {folded && (summary.length > 0 || missing.length > 0) && (
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {summary.join(' · ')}
              {missing.length > 0 && (
                <span className="text-amber-700">
                  {summary.length > 0 ? ' · ' : ''}Thiếu {missing.join(', ')}
                </span>
              )}
            </span>
          )}
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {line.type === 'purchase' && (
            <OptionSelect
              id={id('purchase-kind')}
              ariaLabel="Chi để"
              className="h-8 w-32 text-[13px]"
              value={line.purchaseKind}
              onValueChange={(value) => onChange({ purchaseKind: value as DraftLine['purchaseKind'] })}
              options={[
                { value: 'payment', label: 'Thanh toán' },
                { value: 'deposit', label: 'Đặt cọc' },
              ]}
            />
          )}
          {!hideAmount && (
            <MoneyInput
              id={id('amount')}
              aria-label={`Số tiền ${name}`}
              placeholder="Số tiền"
              className="h-8 w-32 text-right tabular-nums"
              value={line.amount}
              disabled={advance}
              onValueChange={(amount) => onChange({ amount })}
            />
          )}
          {manual && onFoldChange && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={!folded}
              onClick={() => onFoldChange(!folded)}
              className="h-8 gap-1 px-2 text-xs text-muted-foreground"
            >
              {folded ? 'Sửa' : 'Thu gọn'}
              <CaretDown className={cn('size-3.5 transition-transform', !folded && 'rotate-180')} />
            </Button>
          )}
          {!forced && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={more}
              onClick={() => setMore((v) => !v)}
              className="h-8 gap-1 px-2 text-xs text-muted-foreground"
            >
              Ghi chú, ảnh
              {hasExtra && <span className="size-1.5 rounded-full bg-primary" aria-label="đã có nội dung" />}
              <CaretDown className={cn('size-3.5 transition-transform', more && 'rotate-180')} />
            </Button>
          )}
          <RowRemoveButton label={`Bỏ khoản ${name}`} onClick={onRemove} />
        </div>
      </div>

      {expanded && (
        <div className="mt-2.5 grid gap-3 border-t border-border/60 pt-2.5 sm:grid-cols-2">
          {manual && (
            <>
              {refund && (
                <Field id={id('refund-kind')} label="Lý do hoàn tiền">
                  <OptionSelect
                    id={id('refund-kind')}
                    ariaLabel="Lý do hoàn tiền"
                    value={line.refundKind}
                    onValueChange={(value) => onChange({ refundKind: value as RefundKind })}
                    options={REFUND_KINDS.map((kind) => ({ value: kind, label: REFUND_KIND_LABELS[kind] }))}
                    placeholder="Chọn lý do"
                  />
                </Field>
              )}
              <Field id={id('title')} label={refund ? 'Nội dung hoàn' : 'Nội dung chi'}>
                <Input
                  id={id('title')}
                  value={line.title}
                  placeholder={refund ? 'Vd. Phòng 301, khách Nguyễn Văn A' : undefined}
                  onChange={(e) => onChange({ title: e.target.value })}
                />
              </Field>
              <Field id={id('facility')} label={facilityOptional ? 'Cơ sở (tuỳ chọn)' : 'Cơ sở'}>
                <OptionSelect
                  id={id('facility')}
                  ariaLabel="Cơ sở"
                  value={line.facilityId}
                  onValueChange={(facilityId) => onChange({ facilityId })}
                  options={[
                    ...(facilityOptional ? [{ value: '', label: 'Chung, không theo cơ sở' }] : []),
                    ...options.facilities.map((f) => ({ value: f.id, label: f.name })),
                  ]}
                  placeholder="Chọn cơ sở"
                />
              </Field>
            </>
          )}
          {oldPrice !== null && (
            <p className="text-xs text-muted-foreground tabular-nums sm:col-span-2">
              Giá cũ: <s>{formatVND(oldPrice)} ₫</s>
            </p>
          )}
          <>
            <div className="sm:col-span-2">
              <Field
                id={id('note')}
                label={refund ? 'Ghi chú của khoản này' : 'Ghi chú của khoản này (không bắt buộc)'}
              >
                <Textarea
                  id={id('note')}
                  value={line.note}
                  maxLength={500}
                  placeholder={refund ? 'Vd. Khách chuyển nhầm ngày 18/12, đã đối chiếu sao kê' : undefined}
                  onChange={(e) => onChange({ note: e.target.value })}
                />
              </Field>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <p className="text-xs font-medium">{refund ? 'Hình ảnh (bắt buộc)' : 'Hình ảnh (không bắt buộc)'}</p>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <input
                  id={id('photos')}
                  type="file"
                  accept="image/*"
                  multiple
                  className="peer sr-only"
                  onChange={(e) => {
                    onChange({ photos: [...line.photos, ...Array.from(e.target.files ?? [])] })
                    e.target.value = ''
                  }}
                />
                <label
                  htmlFor={id('photos')}
                  className={cn(
                    buttonVariants({ variant: 'outline', size: 'sm' }),
                    'cursor-pointer peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50',
                  )}
                >
                  <Paperclip /> Thêm ảnh
                </label>
                {line.savedPhotos > 0 && (
                  <span className="text-xs text-muted-foreground">Đã có {line.savedPhotos} ảnh trên phiếu</span>
                )}
              </div>
              {line.photos.length > 0 && (
                <ul className="flex flex-wrap gap-1">
                  {line.photos.map((photo, index) => (
                    <li
                      key={`${photo.name}-${index}`}
                      className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-muted py-0.5 pr-0.5 pl-2 text-xs font-medium"
                    >
                      <span className="truncate">{photo.name}</span>
                      <RowRemoveButton
                        label={`Bỏ ảnh ${photo.name}`}
                        onClick={() => onChange({ photos: line.photos.filter((_, i) => i !== index) })}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
          {oldPrice !== null && (
            <div className="sm:col-span-2">
              <Field id={id('reason')} label="Lý do điều chỉnh giá">
                <Input
                  id={id('reason')}
                  value={line.reason}
                  maxLength={500}
                  onChange={(e) => onChange({ reason: e.target.value })}
                />
              </Field>
            </div>
          )}
        </div>
      )}
    </li>
  )
}
