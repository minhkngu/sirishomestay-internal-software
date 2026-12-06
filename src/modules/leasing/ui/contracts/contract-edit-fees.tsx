'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { RowDeleteButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Label } from '@/components/ui/label'
import { FormDialog } from '@/components/form-dialog'
import { formatVND } from '@/domain/money'
import { formatDateVN } from '@/domain/dates'
import { BareSelect } from './contract-form-ui'
import { FEE_SOURCE_LABEL, type FeeSource } from './fee-source-label'

export type RenderCreateFee = (p: {
  units: { id: string; name: string }[]
  onCreated: (fee: { id: string; name: string; unit: string; price: number; draft: Record<string, unknown> }) => void
}) => React.ReactNode

export type { FeeSource }
/** Một dòng phí trong popup sửa: giữ cả giá trị ban đầu để biết người dùng có đổi đồng hồ/chỉ số không. */
export type FeeRow = {
  key: string
  leaseFeeId: string | null
  feeTypeId: string | null
  name: string
  unit: string
  quantitySource: FeeSource
  quantity: number
  price: string
  meterId: string
  initialReading: string
  openingReadOn: string | null
  originalMeterId: string
  originalReading: string
  draft?: Record<string, unknown>
}

function sourceFromDraft(draft: Record<string, unknown>): FeeSource {
  const q = draft.quantityFrom
  return q === 'occupants' || q === 'room' || q === 'meter' || q === 'period_input' ? q : 'legacy_fixed'
}

export type FeeData = {
  editable: boolean
  units: { id: string; name: string }[]
  current: {
    leaseFeeId: string | null
    feeTypeId: string | null
    name: string
    unit: string
    unitPrice: number
    /** Cách tính số lượng của phí, hiện ở popup sửa. */
    quantitySource: FeeSource
    quantity: number
    /** Đồng hồ đang gắn (chỉ phí theo đồng hồ và người dùng có quyền meters). */
    meterId: string | null
    meterLabel: string | null
    /** Chỉ số đầu của phí: lần chốt sớm nhất từ ngày bắt đầu hợp đồng, hoặc chỉ số lúc lắp. */
    opening: { readingId: string | null; value: number; readOn: string } | null
    draft?: Record<string, unknown>
  }[]
  /** Người dùng có quyền meters của toà: được xem và sửa đồng hồ, chỉ số đầu. */
  canEditMeters: boolean
  roomMeters: { id: string; label: string; busy: boolean }[]
  options: { id: string; name: string; unit: string; price: number; meter: boolean; source: FeeSource }[]
}

export function ContractEditFees({
  feeData,
  feeRows,
  setFeeRows,
  renderCreateFee,
}: {
  feeData: FeeData
  feeRows: FeeRow[]
  setFeeRows: Dispatch<SetStateAction<FeeRow[]>>
  renderCreateFee?: RenderCreateFee
}) {
  const [creatingFee, setCreatingFee] = useState(false)
  const [addingFee, setAddingFee] = useState(false)
  const patchFee = (key: string, patch: Partial<FeeRow>) =>
    setFeeRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const feeOptions = (feeData?.options ?? []).filter((o) =>
    o.meter ? feeData?.canEditMeters === true : !feeRows.some((r) => r.feeTypeId === o.id),
  )
  // Phí theo đồng hồ (điện, nước): cần chỉ số ban đầu, và có thể dùng lại đồng hồ có sẵn của phòng
  const [meterFee, setMeterFee] = useState<NonNullable<FeeData['options']>[number] | null>(null)
  const [meterReading, setMeterReading] = useState('')
  const [meterId, setMeterId] = useState('')
  return (
    <>
      {feeData && (
        <div className="space-y-3 rounded-xl border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Phí dịch vụ của hợp đồng</h3>
            {feeData.editable && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setCreatingFee(false)
                  setAddingFee(true)
                }}
              >
                Thêm phí
              </Button>
            )}
          </div>
          {feeRows.length === 0 && <p className="text-xs text-muted-foreground">Hợp đồng chưa có phí dịch vụ.</p>}
          <div className="space-y-2">
            {feeRows.map((r) => {
              const meterChoices = feeData.roomMeters.filter(
                (m) => !m.busy && (m.id === r.meterId || !feeRows.some((x) => x.key !== r.key && x.meterId === m.id)),
              )
              return (
                <div key={r.key} className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[13px] font-medium text-foreground">
                        {r.name} <span className="font-normal text-muted-foreground">· {r.unit}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {FEE_SOURCE_LABEL[r.quantitySource]}
                        {r.quantitySource === 'legacy_fixed' ? ` · số lượng ${r.quantity}` : ''}
                      </p>
                    </div>
                    {feeData.editable && r.quantitySource !== 'meter' && (
                      <RowDeleteButton
                        label={`Xoá phí ${r.name}`}
                        onClick={() => setFeeRows((rows) => rows.filter((x) => x.key !== r.key))}
                      />
                    )}
                  </div>
                  {feeData.editable ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1.5 text-xs text-muted-foreground">
                        Đơn giá
                        <MoneyInput
                          aria-label={`Đơn giá ${r.name}`}
                          value={r.price}
                          onValueChange={(price) => patchFee(r.key, { price })}
                        />
                      </label>
                      {r.quantitySource === 'meter' &&
                        (feeData.canEditMeters ? (
                          <>
                            <div className="space-y-1.5 text-xs text-muted-foreground">
                              <span className="block">Đồng hồ</span>
                              <BareSelect
                                ariaLabel={`Đồng hồ ${r.name}`}
                                value={r.meterId}
                                onValueChange={(meterId) => patchFee(r.key, { meterId })}
                                options={[
                                  { value: '', label: '— Chọn đồng hồ —' },
                                  ...meterChoices.map((m) => ({ value: m.id, label: m.label })),
                                ]}
                              />
                            </div>
                            <label className="space-y-1.5 text-xs text-muted-foreground">
                              Chỉ số đầu
                              <Input
                                aria-label={`Chỉ số đầu ${r.name}`}
                                inputMode="numeric"
                                value={r.initialReading}
                                onChange={(e) => patchFee(r.key, { initialReading: e.target.value })}
                              />
                              {r.openingReadOn && (
                                <span className="block text-[11px] text-muted-foreground">
                                  chốt {formatDateVN(r.openingReadOn)}
                                </span>
                              )}
                            </label>
                          </>
                        ) : (
                          <>
                            <p className="text-xs text-muted-foreground">
                              Đồng hồ{' '}
                              <span className="text-foreground">
                                {r.meterId ? (feeData.roomMeters.find((m) => m.id === r.meterId)?.label ?? '—') : '—'}
                              </span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Chỉ số đầu{' '}
                              <span className="tabular-nums text-foreground">{r.originalReading || '—'}</span>
                            </p>
                          </>
                        ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm tabular-nums">{formatVND(Number(r.price))}</p>
                  )}
                </div>
              )
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Hoá đơn đã lập giữ nguyên số cũ. Muốn áp dụng chỉ số mới, xoá hoá đơn tháng đầu và lập lại.
          </p>
        </div>
      )}
      <FormDialog
        open={addingFee}
        onOpenChange={setAddingFee}
        title="Thêm phí"
        description="Chọn từ các loại phí đã cài đặt (Cài đặt → Phí dịch vụ). Đơn giá lấy theo cơ sở, có thể sửa sau khi thêm."
        size="md"
      >
        {creatingFee && renderCreateFee ? (
          <div className="space-y-3">
            <Button type="button" size="sm" variant="ghost" onClick={() => setCreatingFee(false)}>
              ← Quay lại danh sách
            </Button>
            {renderCreateFee({
              units: feeData?.units ?? [],
              onCreated: (fee) => {
                setFeeRows((rows) => [
                  ...rows,
                  {
                    key: crypto.randomUUID(),
                    leaseFeeId: null,
                    feeTypeId: null,
                    draft: fee.draft,
                    name: fee.name,
                    unit: fee.unit,
                    quantitySource: sourceFromDraft(fee.draft),
                    quantity: 1,
                    price: String(fee.price),
                    meterId: '',
                    initialReading: '',
                    openingReadOn: null,
                    originalMeterId: '',
                    originalReading: '',
                  },
                ])
                setCreatingFee(false)
                setAddingFee(false)
              },
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {renderCreateFee && (
              <div className="flex justify-end">
                <Button type="button" size="sm" variant="outline" onClick={() => setCreatingFee(true)}>
                  + Tạo loại phí mới
                </Button>
              </div>
            )}
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {feeOptions.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-50 disabled:hover:bg-transparent"
                    onClick={() => {
                      if (o.meter) {
                        setMeterFee(o)
                        setMeterReading('')
                        setMeterId('')
                        return
                      }
                      setFeeRows((rows) => [
                        ...rows,
                        {
                          key: crypto.randomUUID(),
                          leaseFeeId: null,
                          feeTypeId: o.id,
                          name: o.name,
                          unit: o.unit,
                          quantitySource: o.source,
                          quantity: 1,
                          price: String(o.price),
                          meterId: '',
                          initialReading: '',
                          openingReadOn: null,
                          originalMeterId: '',
                          originalReading: '',
                        },
                      ])
                      setAddingFee(false)
                    }}
                  >
                    <span className="font-medium">
                      {o.name}{' '}
                      <span className="font-normal text-muted-foreground">
                        · {o.unit}
                        {o.meter ? ' · theo đồng hồ' : ''}
                      </span>
                    </span>
                    <span className="tabular-nums">{formatVND(o.price)}</span>
                  </button>
                </li>
              ))}
              {feeOptions.length === 0 && (
                <li className="px-3 py-3 text-sm text-muted-foreground">
                  Chưa có loại phí nào để thêm. Bấm &ldquo;Tạo loại phí mới&rdquo;.
                </li>
              )}
            </ul>
          </div>
        )}
      </FormDialog>
      <FormDialog
        open={meterFee !== null}
        onOpenChange={(o) => {
          if (!o) setMeterFee(null)
        }}
        title={meterFee ? `Thêm phí ${meterFee.name}` : 'Thêm phí'}
        description="Bắt buộc chọn một đồng hồ của phòng và nhập chỉ số hiện tại. Mỗi đồng hồ chỉ gắn với một dòng phí."
        size="sm"
      >
        {meterFee && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="meter-pick">Đồng hồ</Label>
              <BareSelect
                id="meter-pick"
                ariaLabel="Đồng hồ"
                value={meterId}
                onValueChange={setMeterId}
                options={[
                  { value: '', label: '— Chọn đồng hồ —' },
                  ...(feeData?.roomMeters ?? [])
                    .filter((m) => !m.busy && !feeRows.some((r) => r.meterId === m.id))
                    .map((m) => ({ value: m.id, label: m.label })),
                ]}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="meter-reading">Chỉ số hiện tại của đồng hồ</Label>
              <Input
                id="meter-reading"
                inputMode="numeric"
                value={meterReading}
                onChange={(e) => setMeterReading(e.target.value)}
              />
              {meterReading.trim() !== '' && !/^\d+$/.test(meterReading.trim()) && (
                <p role="alert" className="text-xs text-destructive">
                  Chỉ số phải là số nguyên không âm
                </p>
              )}
            </div>
            <Button
              type="button"
              disabled={!meterId || !/^\d+$/.test(meterReading.trim())}
              onClick={() => {
                setFeeRows((rows) => [
                  ...rows,
                  {
                    key: crypto.randomUUID(),
                    leaseFeeId: null,
                    feeTypeId: meterFee.id,
                    name: meterFee.name,
                    unit: meterFee.unit,
                    quantitySource: 'meter',
                    quantity: 1,
                    price: String(meterFee.price),
                    meterId,
                    initialReading: meterReading.trim(),
                    openingReadOn: null,
                    originalMeterId: meterId,
                    originalReading: meterReading.trim(),
                  },
                ])
                setMeterFee(null)
                setAddingFee(false)
              }}
            >
              Thêm vào hợp đồng
            </Button>
          </div>
        )}
      </FormDialog>
    </>
  )
}
