'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/components/form-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDateVN } from '@/domain/dates'
import { updateMeterReadingAction } from '@/modules/meters/actions'

export type MeterPanel = {
  leaseFeeId: string
  name: string
  unit: string
  /** Chỉ số ban đầu ghi ở hợp đồng (bàn giao hoặc lúc lắp đồng hồ). */ initial?: {
    value: number
    readOn: string
  } | null
  /** Mọi lần chốt trong 3 tháng liền trước tháng hoá đơn, cũ đến mới. */ history?: Array<{
    id: string
    readOn: string
    value: number
    kind: 'monthly' | 'handover'
  }>
  rows: Array<{
    period: string
    readOn: string | null
    value: number | null
    /** Số đầu kỳ: chỉ số gần nhất trước tháng này; null khi chưa có. */ opening: number | null
    /** Số đầu đã lưu riêng cho lần ghi (tự điền lúc ghi hoặc sửa). */ openingStored: boolean
    /** Số đầu đến từ chốt tháng trước, chỉ số bàn giao, hay chỉ số ban đầu của đồng hồ. */ openingSource:
      'monthly' | 'handover' | 'start'
  }>
}
const periodLabel = (period: string) => `${period.slice(5)}/${period.slice(0, 4)}`
const NEW_READING = '__new'
/** Chỉ số đã chốt của đồng hồ: danh sách các tháng, thêm dòng "Chốt chỉ số" cuối danh sách; chọn một dòng mở popup điền số (ghi ngược về tab Chỉ số). */
/** Hoá đơn kỳ ký hợp đồng: số đầu, số cuối của riêng hoá đơn (chép từ chỉ số ban đầu lúc tạo), sửa được, không liên quan hợp đồng hay hoá đơn khác. */
function FirstInvoiceReadings({
  snap,
  unit,
  editable,
  consumption,
  onSave,
}: {
  snap: { opening: number; closing: number }
  unit: string
  editable: boolean
  consumption: number
  onSave: (opening: number, closing: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [o, setO] = useState(''),
    [c, setC] = useState('')
  const num = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : null)
  const op = num(o),
    cl = num(c)
  const tooLow = op !== null && cl !== null && cl < op
  const fmtN = (n: number) => n.toLocaleString('vi-VN')
  return (
    <div className="text-xs text-muted-foreground">
      <p className="tabular-nums">
        Số đầu kỳ <span className="font-medium text-foreground">{fmtN(snap.opening)}</span> · Số cuối kỳ{' '}
        <span className="font-medium text-foreground">{fmtN(snap.closing)}</span>
      </p>
      <p className="mt-0.5">
        Tiêu thụ:{' '}
        <span className="font-medium tabular-nums text-foreground">
          {fmtN(consumption)} {unit}
        </span>
        {editable && (
          <button
            type="button"
            className="ml-2 text-primary hover:underline"
            onClick={() => {
              setO(String(snap.opening))
              setC(String(snap.closing))
              setOpen(true)
            }}
          >
            Sửa
          </button>
        )}
      </p>
      {open && (
        <FormDialog
          open
          onOpenChange={(v) => {
            if (!v) setOpen(false)
          }}
          title="Sửa số đầu, số cuối kỳ"
          description="Số riêng của hoá đơn này, không đổi hợp đồng hay chỉ số của hoá đơn khác."
          size="sm"
        >
          <div className="space-y-4 pb-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="first-open">Số đầu kỳ ({unit})</Label>
                <Input
                  id="first-open"
                  inputMode="numeric"
                  value={o}
                  onChange={(e) => setO(e.target.value)}
                  className="h-9 text-right tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="first-close">Số cuối kỳ ({unit})</Label>
                <Input
                  id="first-close"
                  inputMode="numeric"
                  value={c}
                  onChange={(e) => setC(e.target.value)}
                  className="h-9 text-right tabular-nums"
                />
              </div>
            </div>
            <p className={tooLow ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
              {tooLow ? (
                'Số cuối kỳ không được nhỏ hơn số đầu kỳ.'
              ) : (
                <>
                  Tiêu thụ:{' '}
                  <span className="font-medium tabular-nums text-foreground">
                    {op !== null && cl !== null ? fmtN(cl - op) : '—'} {unit}
                  </span>
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Huỷ
              </Button>
              <Button
                type="button"
                disabled={op === null || cl === null || tooLow}
                onClick={() => {
                  if (op !== null && cl !== null) {
                    onSave(op, cl)
                    setOpen(false)
                  }
                }}
              >
                Lưu chỉ số
              </Button>
            </div>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
export function MeterReadingsPanel({
  panel,
  editable,
  consumption,
  snapshot,
  onSnapshot,
  staged,
  onStage,
  stagedOpening,
  onStageOpening,
  onApply,
}: {
  panel: MeterPanel
  editable: boolean
  consumption: number
  /** Số đầu, số cuối riêng của hoá đơn kỳ ký hợp đồng (chép từ chỉ số ban đầu lúc tạo). */ snapshot?: {
    opening: number
    closing: number
  } | null
  onSnapshot?: (opening: number, closing: number) => void
  /** Chỉ số đã điền nhưng chưa lưu, theo tháng. */ staged: Record<string, string>
  onStage: (period: string, value: string) => void
  /** Số đầu (bàn giao, ban đầu) đã sửa nhưng chưa lưu, theo tháng của hoá đơn. */ stagedOpening: Record<string, string>
  onStageOpening: (period: string, value: string) => void
  /** Lưu ngay số vừa điền (cùng các chỉ số chưa lưu) vào hoá đơn. */ onApply: (
    readings: Record<string, string>,
    openings: Record<string, string>,
  ) => void
}) {
  const [period, setPeriod] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [openText, setOpenText] = useState('')
  const [, setError] = useState('')
  const last = panel.rows[panel.rows.length - 1]
  // Danh sách tháng hiện số đầu – số cuối (không hiện mức tiêu thụ)
  const openingOf = (r: MeterPanel['rows'][number]) => {
    if (stagedOpening[r.period] !== undefined) return Number(stagedOpening[r.period])
    // Chưa có số đầu riêng thì tự lấy số cuối tháng trước đang điền
    const prev = panel.rows[panel.rows.indexOf(r) - 1]
    return !r.openingStored && prev && staged[prev.period] !== undefined ? Number(staged[prev.period]) : r.opening
  }
  const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('vi-VN'))
  const rowLabel = (r: MeterPanel['rows'][number]) =>
    staged[r.period] !== undefined
      ? `Tháng ${periodLabel(r.period)} · ${fmt(openingOf(r))} – ${fmt(Number(staged[r.period]))} `
      : r.value == null
        ? `Tháng ${periodLabel(r.period)} · chưa chốt`
        : `Tháng ${periodLabel(r.period)} · ${fmt(openingOf(r))} – ${fmt(r.value)}`
  // Mọi lần chốt trong một menu, cũ đến mới: chỉ số ban đầu của hợp đồng (theo ngày) và các tháng (cuối tháng); dòng cuối là mới nhất
  const entries = [
    ...panel.rows.map((r) => ({ key: `${r.period}-99`, value: r.period, label: rowLabel(r) })),
    ...(panel.history ?? [])
      .filter((h) => h.kind === 'handover')
      .map((h) => ({
        key: h.readOn,
        value: `h:${h.id}`,
        label: `Ban đầu ${formatDateVN(h.readOn)} · ${fmt(h.value)} – ${fmt(h.value)}`,
      })),
  ]
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((e, i, all) => ({ value: e.value, label: e.label, latest: i === all.length - 1 }))
  const items: Array<{ value: string; label: string; latest?: boolean }> = [
    ...entries,
    ...(editable ? [{ value: NEW_READING, label: '＋ Chốt chỉ số' }] : []),
  ]
  const router = useRouter()
  const [saving, startSaving] = useTransition()
  const [initialEdit, setInitialEdit] = useState<{ id: string; readOn: string; text: string } | null>(null)
  const row = panel.rows.find((r) => r.period === period)
  // Số đầu kỳ chính là chỉ số chốt của tháng liền trước: sửa được khi tháng đó nằm trong danh sách (cùng quy tắc 3 tháng gần nhất)
  // Số đầu là chốt tháng trước thì sửa qua tháng đó; là chỉ số bàn giao hoặc chỉ số ban đầu thì sửa trực tiếp, không khoá
  const openingEditable = editable && !!row
  const opening = openingEditable
    ? /^\d+$/.test(openText.trim())
      ? Number(openText.trim())
      : null
    : row
      ? openingOf(row)
      : null
  const closing = /^\d+$/.test(text.trim()) ? Number(text.trim()) : null
  const tooLow = closing !== null && opening !== null && closing < opening
  const open = (value: string) => {
    if (value.startsWith('h:')) {
      const h = panel.history?.find((x) => x.id === value.slice(2))
      if (h) setInitialEdit({ id: h.id, readOn: h.readOn, text: String(h.value) })
      return
    }
    // Chưa có chỉ số thì mặc định chốt tháng liền trước tháng lập hoá đơn (dòng cuối của danh sách)
    const target =
      value === NEW_READING
        ? (last.value == null ? last : (panel.rows.find((r) => r.value == null) ?? last)).period
        : value
    const found = panel.rows.find((r) => r.period === target) ?? last
    setText(staged[found.period] ?? (found.value == null ? '' : String(found.value)))
    const o = openingOf(found)
    setOpenText(o == null ? '' : String(o))
    setError('')
    setPeriod(found.period)
  }
  const apply = () => {
    if (!row) return
    const readings: Record<string, string> = { ...staged }
    const openings: Record<string, string> = { ...stagedOpening }
    // Đổi số đầu kỳ = sửa chỉ số chốt của tháng liền trước, hoặc chỉ số bàn giao, chỉ số ban đầu
    if (openingEditable && opening !== null && opening !== openingOf(row)) {
      onStageOpening(row.period, String(opening))
      openings[row.period] = String(opening)
    }
    onStage(row.period, String(Number(text.trim())))
    readings[row.period] = String(Number(text.trim()))
    setPeriod(null)
    // Số đã điền được lưu luôn, không cần bấm Lưu thay đổi (hoá đơn mới thì lưu cùng lúc tạo)
    onApply(readings, openings)
  }
  // Hợp đồng mới bắt đầu, chưa có tháng nào để chốt: chỉ hiện chỉ số ban đầu ghi ở hợp đồng làm số đầu và số cuối kỳ
  if (panel.rows.length === 0) {
    const snap = snapshot ?? (panel.initial ? { opening: panel.initial.value, closing: panel.initial.value } : null)
    if (!snap) return <span className="text-muted-foreground/60">—</span>
    return (
      <FirstInvoiceReadings
        snap={snap}
        unit={panel.unit}
        editable={editable && !!onSnapshot}
        consumption={consumption}
        onSave={(o, c) => onSnapshot?.(o, c)}
      />
    )
  }
  return (
    <div className="text-xs text-muted-foreground">
      <Select
        value={null}
        onValueChange={(v) => {
          if (v) open(String(v))
        }}
        items={items}
      >
        <SelectTrigger
          aria-label={`Chỉ số đã chốt ${panel.name}`}
          className="h-8 w-full rounded-lg border-border/80 bg-background text-xs"
        >
          <SelectValue placeholder={rowLabel(last)} />
        </SelectTrigger>
        <SelectContent className="w-max min-w-(--anchor-width) max-w-[min(32rem,92vw)]">
          {items.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              <span className="flex w-full items-center justify-between gap-3 whitespace-nowrap">
                <span>{o.label}</span>
                {o.latest && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-primary/10 h-5.5 px-2 text-xs leading-none font-medium text-primary">
                    Mới nhất
                  </span>
                )}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {(() => {
        // Hoá đơn tháng đầu: chưa có lần chốt nào, chỉ số ban đầu ghi ở hợp đồng làm cả số đầu lẫn số cuối kỳ (chưa phát sinh)
        const firstMonth =
          !!panel.initial &&
          panel.rows.every((r) => r.value == null && staged[r.period] === undefined) &&
          panel.initial.readOn > `${last.period}-31`
        if (firstMonth && panel.initial) {
          const v = panel.initial.value.toLocaleString('vi-VN')
          return (
            <p className="mt-1.5 tabular-nums">
              Số đầu kỳ <span className="font-medium text-foreground">{v}</span> · Số cuối kỳ{' '}
              <span className="font-medium text-foreground">{v}</span>{' '}
              <span className="text-muted-foreground/80">
                (chỉ số ban đầu {formatDateVN(panel.initial.readOn)}, chưa phát sinh)
              </span>
            </p>
          )
        }
        return null
      })()}
      <p className="mt-0.5">
        Tiêu thụ:{' '}
        <span className="font-medium tabular-nums text-foreground">
          {consumption.toLocaleString('vi-VN')} {panel.unit}
        </span>
      </p>
      {initialEdit && (
        <FormDialog
          open
          onOpenChange={(o) => {
            if (!o) setInitialEdit(null)
          }}
          title={`Chỉ số ban đầu ${panel.name}`}
          description={`Chốt ngày ${formatDateVN(initialEdit.readOn)} lúc ký hợp đồng. Sửa ở đây cũng là sửa ở hợp đồng và trang Chỉ số, không đổi hoá đơn hay lần chốt nào khác.`}
          size="sm"
        >
          <div className="space-y-4 pb-1">
            <div className="space-y-1.5">
              <Label htmlFor="initial-edit">Chỉ số ban đầu ({panel.unit})</Label>
              <Input
                id="initial-edit"
                inputMode="numeric"
                value={initialEdit.text}
                onChange={(e) => setInitialEdit({ ...initialEdit, text: e.target.value })}
                className="h-9 text-right tabular-nums"
              />
              {initialEdit.text.trim() !== '' && !/^\d+$/.test(initialEdit.text.trim()) && (
                <p role="alert" className="text-xs text-destructive">
                  Chỉ số phải là số nguyên không âm
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setInitialEdit(null)}>
                Huỷ
              </Button>
              <Button
                type="button"
                disabled={saving || !/^\d+$/.test(initialEdit.text.trim())}
                onClick={() =>
                  startSaving(async () => {
                    const r = await updateMeterReadingAction(initialEdit.id, {
                      value: Number(initialEdit.text.trim()),
                      readOn: initialEdit.readOn,
                    })
                    if (!r.ok) {
                      toast.error(r.error ?? 'Không lưu được chỉ số')
                      return
                    }
                    toast.success('Đã lưu chỉ số ban đầu')
                    setInitialEdit(null)
                    router.refresh()
                  })
                }
              >
                Lưu chỉ số
              </Button>
            </div>
          </div>
        </FormDialog>
      )}
      {row && (
        <FormDialog
          open
          onOpenChange={(o) => {
            if (!o) setPeriod(null)
          }}
          title={`Chốt chỉ số ${panel.name}`}
          description={`Tháng ${periodLabel(row.period)}${row.value == null ? ' · chưa chốt' : ` · đang là ${row.value.toLocaleString('vi-VN')}`}. Bấm Lưu để lưu luôn số này (cùng các thay đổi khác của hoá đơn), ghi về tab Chỉ số và tính lại tiền.`}
          size="sm"
        >
          <div className="space-y-4 pb-1">
            {panel.rows.length > 1 && (
              <div className="space-y-1.5">
                <Label>Tháng chốt</Label>
                <Select
                  value={row.period}
                  onValueChange={(v) => {
                    if (v) open(String(v))
                  }}
                  items={panel.rows.map((r) => ({ value: r.period, label: rowLabel(r) }))}
                >
                  <SelectTrigger aria-label="Tháng chốt" className="h-9 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="w-max min-w-(--anchor-width) max-w-[min(32rem,92vw)]">
                    {panel.rows.map((r) => (
                      <SelectItem key={r.period} value={r.period}>
                        <span className="whitespace-nowrap">{rowLabel(r)}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="meter-reading-open">Số đầu kỳ ({panel.unit})</Label>
                {openingEditable ? (
                  <Input
                    id="meter-reading-open"
                    inputMode="numeric"
                    value={openText}
                    onChange={(e) => setOpenText(e.target.value)}
                    className="h-9 text-right tabular-nums"
                  />
                ) : (
                  <Input
                    id="meter-reading-open"
                    readOnly
                    disabled
                    value={opening === null ? '—' : opening.toLocaleString('vi-VN')}
                    className="h-9 text-right tabular-nums"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="meter-reading-value">Số cuối kỳ ({panel.unit})</Label>
                <Input
                  id="meter-reading-value"
                  inputMode="numeric"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="h-9 text-right tabular-nums"
                />
              </div>
            </div>
            <p className={tooLow ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
              {tooLow ? (
                'Số cuối kỳ không được nhỏ hơn số đầu kỳ.'
              ) : (
                <>
                  Tiêu thụ:{' '}
                  <span className="font-medium tabular-nums text-foreground">
                    {closing !== null && opening !== null ? (closing - opening).toLocaleString('vi-VN') : '—'}{' '}
                    {panel.unit}
                  </span>
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setPeriod(null)}>
                Huỷ
              </Button>
              <Button
                type="button"
                disabled={
                  !/^\d+$/.test(text.trim()) ||
                  (openingEditable && opening === null) ||
                  tooLow ||
                  (row.value != null &&
                    staged[row.period] === undefined &&
                    text.trim() === String(row.value) &&
                    !(openingEditable && opening !== openingOf(row)))
                }
                onClick={apply}
              >
                Lưu chỉ số
              </Button>
            </div>
          </div>
        </FormDialog>
      )}
    </div>
  )
}

/** Bảng dòng sửa trực tiếp, sửa kỳ/hệ số, duyệt và xoá. Hoá đơn đã duyệt vẫn sửa được (có ghi nhật ký). */
