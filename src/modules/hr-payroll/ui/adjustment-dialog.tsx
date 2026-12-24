'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CaretDownIcon as ChevronDownIcon } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { PickerDialog } from '@/components/picker-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { EMPLOYEE_GROUPS, VIOLATION_PENALTY_LABELS } from '@/domain/hr-labels'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_LABELS } from '@/domain/payment-labels'
import type { EmployeeOption } from '@/modules/hr'
import type { EditableAdjustment } from '../domain/adjustment-edit'
import { AttachmentPhotos, FileUpload, uploadOne } from '@/modules/platform/ui'
import {
  recordAllowanceAction,
  recordBonusAction,
  updateBonusAction,
  recordSalaryAdvanceAction,
  recordViolationAction,
  reopenPayrollAction,
  updateSalaryAdvanceAction,
  updateViolationAction,
  updateAllowanceAction,
} from '../actions'

export type AdjustmentKind = 'advance' | 'violation' | 'allowance' | 'bonus'
export type ViolationRule = {
  id: string
  name: string
  penaltyType: string
  amount: string
  unit: string
  active: boolean
  note?: string | null
}
const penaltyText = (rule: ViolationRule) =>
  rule.penaltyType === 'actual'
    ? VIOLATION_PENALTY_LABELS.actual.toLowerCase()
    : `${formatVND(Number(rule.amount))} ₫/${rule.unit}`
const KIND_TITLES = { advance: 'Ghi ứng lương', violation: 'Ghi vi phạm', allowance: 'Điều chỉnh', bonus: 'Ghi thưởng' }
const ADVANCE_METHOD_OPTIONS = (['cash', 'transfer'] as const).map((value) => ({
  value,
  label: PAYMENT_METHOD_LABELS[value],
}))
const EDIT_TITLES = {
  advance: 'Sửa ứng lương',
  violation: 'Sửa vi phạm',
  allowance: 'Sửa điều chỉnh',
  bonus: 'Sửa thưởng',
}
const KIND_OPTIONS = [
  { value: 'advance', label: 'Ứng lương' },
  { value: 'violation', label: 'Vi phạm' },
  { value: 'bonus', label: 'Thưởng' },
  { value: 'allowance', label: 'Điều chỉnh' },
]

const DIRECTION_OPTIONS = [
  { value: 'add', label: 'Cộng' },
  { value: 'subtract', label: 'Trừ' },
]

/** Ghi ứng, vi phạm, thưởng, điều chỉnh. Không truyền `kind` thì người dùng chọn loại trong hộp thoại. */
export function AdjustmentDialog({
  month,
  kind: fixedKind,
  employeeId: fixedEmployeeId,
  employees,
  rules,
  editing,
  receipts = [],
  payNotice = false,
  day: initialDay,
  onSaved,
  onClose,
}: {
  /** Lập từ Đề nghị chi: thêm ô lý do và báo Telegram cho người chi. */
  payNotice?: boolean
  /** Gọi sau khi lưu được (đóng popup vẫn gọi `onClose`). */
  onSaved?: () => void
  /** Ngày điền sẵn khi ghi mới. */
  day?: string
  month: string
  kind?: AdjustmentKind
  employeeId?: string
  employees: EmployeeOption[]
  rules: ViolationRule[]
  /** Khoản đang sửa; để trống là ghi mới. Phải truyền cùng `kind`. */
  editing?: EditableAdjustment
  /** Ảnh biên nhận của khoản ứng đang sửa. */
  receipts?: { id: string; name: string }[]
  onClose: () => void
}) {
  const activeRules = rules.filter((rule) => rule.active || rule.id === editing?.ruleId)
  const [kind, setKind] = useState<AdjustmentKind>(fixedKind ?? 'advance')
  const [employeeId, setEmployeeId] = useState(editing?.employeeId ?? fixedEmployeeId ?? employees[0]?.id ?? '')
  const [department, setDepartment] = useState(employees.find((e) => e.id === employeeId)?.group ?? '')
  const departmentEmployees = department ? employees.filter((e) => e.group === department) : employees
  const [day, setDay] = useState(editing?.day ?? initialDay ?? `${month}-01`)
  const [amount, setAmount] = useState(editing ? String(Math.abs(editing.amount)) : '')
  const [direction, setDirection] = useState(editing && editing.amount < 0 ? 'subtract' : 'add')
  const [quantity, setQuantity] = useState(String(editing?.quantity ?? 1))
  const [description, setDescription] = useState(editing?.note ?? '')
  const [ruleId, setRuleId] = useState(editing?.ruleId ?? activeRules[0]?.id ?? '')
  const [pickingRule, setPickingRule] = useState(false)
  const [method, setMethod] = useState(editing?.method ?? '')
  const [receipt, setReceipt] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const selectedRule = activeRules.find((rule) => rule.id === ruleId)
  // Sửa mà giữ nguyên quy chuẩn thì giữ mức đã lưu lúc ghi.
  const keptRule = !!editing && editing.ruleId === ruleId
  const unitPenalty =
    kind !== 'violation' || !selectedRule
      ? null
      : keptRule
        ? (editing.unit ?? null)
        : selectedRule.penaltyType === 'actual'
          ? null
          : Number(selectedRule.amount)
  const actualPenalty = kind === 'violation' && !!selectedRule && unitPenalty === null
  // Theo mức: ô số tiền tự tính mức × số lượng và không sửa được.
  const fixedPenalty = unitPenalty === null ? null : String(unitPenalty * Number(quantity || 0))
  const submit = () =>
    transition(async () => {
      const advance = {
        employeeId,
        paidOn: day,
        amount,
        method,
        ...(payNotice ? { reason: description, notify: true } : {}),
      }
      const violation = {
        employeeId,
        day,
        ruleId,
        quantity: actualPenalty ? 1 : Number(quantity || 0),
        amount: actualPenalty && amount ? amount : undefined,
        note: description,
      }
      const signed = direction === 'subtract' && amount ? `-${amount}` : amount
      const allowance = { employeeId, day, amount: signed, description }
      const bonus = { employeeId, day, amount, description }
      const id = editing?.id
      const result =
        kind === 'advance'
          ? await (id ? updateSalaryAdvanceAction({ id, ...advance }) : recordSalaryAdvanceAction(advance))
          : kind === 'violation'
            ? await (id ? updateViolationAction({ id, ...violation }) : recordViolationAction(violation))
            : kind === 'bonus'
              ? await (id ? updateBonusAction({ id, ...bonus }) : recordBonusAction(bonus))
              : await (id ? updateAllowanceAction({ id, ...allowance }) : recordAllowanceAction(allowance))
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (kind === 'advance' && receipt && !editing) {
        // Khoản ứng đã ghi xong: ảnh lỗi thì báo để đính kèm lại ở trang Ứng lương, không ghi lần hai.
        try {
          await uploadOne(receipt, 'advance_receipt', (result.data as { id: string }).id)
        } catch (e) {
          toast.error(`Đã ghi khoản ứng nhưng chưa tải được biên nhận: ${e instanceof Error ? e.message : 'lỗi'}`)
        }
      }
      onClose()
      onSaved?.()
      router.refresh()
    })
  return (
    <FormDialog
      open
      title={editing && fixedKind ? EDIT_TITLES[fixedKind] : fixedKind ? KIND_TITLES[fixedKind] : 'Ghi khoản khác'}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <div className="space-y-4">
        {!fixedKind && (
          <div className="space-y-1.5">
            <Label htmlFor="adjustment-kind">Loại khoản</Label>
            <OptionSelect
              id="adjustment-kind"
              ariaLabel="Loại khoản"
              value={kind}
              onValueChange={(value) => setKind(value as AdjustmentKind)}
              options={KIND_OPTIONS}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="adjustment-department">Bộ phận</Label>
          <OptionSelect
            id="adjustment-department"
            ariaLabel="Bộ phận"
            value={department}
            onValueChange={(value) => {
              setDepartment(value)
              setEmployeeId(employees.find((e) => e.group === value)?.id ?? '')
            }}
            options={EMPLOYEE_GROUPS.filter((g) => employees.some((e) => e.group === g.value)).map((g) => ({
              value: g.value,
              label: g.label,
            }))}
            placeholder="Chọn bộ phận"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="adjustment-employee">Nhân viên</Label>
          <OptionSelect
            id="adjustment-employee"
            ariaLabel="Nhân viên"
            value={employeeId}
            onValueChange={setEmployeeId}
            options={departmentEmployees.map((e) => ({ value: e.id, label: e.fullName }))}
            placeholder="Chọn nhân viên"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="adjustment-day">Ngày phát sinh</Label>
          <DateField id="adjustment-day" value={day} onValueChange={setDay} />
        </div>
        {kind === 'violation' && (
          <div className="space-y-1.5">
            <Label htmlFor="violation-rule">Quy chuẩn</Label>
            <Button
              id="violation-rule"
              type="button"
              variant="outline"
              className="h-9 w-full justify-between font-normal"
              disabled={!activeRules.length}
              aria-haspopup="dialog"
              aria-label={`Quy chuẩn${selectedRule ? `: ${selectedRule.name}` : ''}`}
              onClick={() => setPickingRule(true)}
            >
              <span className="truncate">
                {selectedRule
                  ? `${selectedRule.name} · ${penaltyText(selectedRule)}`
                  : 'Chưa có quy chuẩn đang sử dụng'}
              </span>
              <ChevronDownIcon className="opacity-50" />
            </Button>
            {pickingRule && (
              <PickerDialog
                open
                onOpenChange={setPickingRule}
                title="Chọn quy chuẩn"
                items={activeRules.map((r) => ({
                  id: r.id,
                  title: r.name,
                  sub: [penaltyText(r), r.note].filter(Boolean).join(' · '),
                  tag: VIOLATION_PENALTY_LABELS[r.penaltyType],
                }))}
                selected={ruleId ? [ruleId] : []}
                searchPlaceholder="Tìm theo tên, ghi chú"
                tagPlaceholder="Mọi loại phạt"
                emptyText="Không có quy chuẩn khớp tìm kiếm hoặc bộ lọc."
                onConfirm={([id]) => {
                  setRuleId(id)
                  setAmount('')
                }}
              />
            )}
          </div>
        )}
        {selectedRule && unitPenalty !== null && (
          <div className="space-y-1.5">
            <Label htmlFor="violation-quantity">Số {selectedRule.unit}</Label>
            <Input
              id="violation-quantity"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))}
            />
          </div>
        )}
        {kind === 'allowance' && (
          <div className="space-y-1.5">
            <Label htmlFor="adjustment-direction">Cộng hay trừ</Label>
            <OptionSelect
              id="adjustment-direction"
              ariaLabel="Cộng hay trừ"
              value={direction}
              onValueChange={setDirection}
              options={DIRECTION_OPTIONS}
            />
          </div>
        )}
        {(kind !== 'violation' || selectedRule) && (
          <div className="space-y-1.5">
            <Label htmlFor="adjustment-amount">{kind === 'violation' ? 'Số tiền phạt' : 'Số tiền'}</Label>
            <MoneyInput
              id="adjustment-amount"
              value={fixedPenalty ?? amount}
              onValueChange={setAmount}
              readOnly={fixedPenalty !== null}
              className={fixedPenalty !== null ? 'bg-muted' : undefined}
            />
            {selectedRule && unitPenalty !== null && (
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {formatVND(unitPenalty)} ₫ × {quantity || 0} {selectedRule.unit}
              </p>
            )}
          </div>
        )}
        {kind === 'advance' && (
          <>
            {/* Chỉ khoản đã chi mới có hình thức; chưa chi thì chọn lúc bấm chi. */}
            {!!editing?.method && (
              <div className="space-y-1.5">
                <Label htmlFor="advance-method">Hình thức chi</Label>
                <OptionSelect
                  id="advance-method"
                  ariaLabel="Hình thức chi"
                  value={method}
                  onValueChange={setMethod}
                  options={ADVANCE_METHOD_OPTIONS}
                />
              </div>
            )}
            {/* Khi sửa, ảnh thêm, xoá có hiệu lực ngay, không cần bấm Lưu (kể cả kỳ đã chốt). */}
            {editing ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Ảnh biên nhận</p>
                <AttachmentPhotos photos={receipts} />
                <FileUpload ownerType="advance_receipt" ownerId={editing.id} variant="outline" label="Thêm ảnh" />
              </div>
            ) : payNotice ? null : (
              <div className="space-y-1.5">
                <Label htmlFor="advance-receipt">Ảnh biên nhận</Label>
                <Input
                  id="advance-receipt"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
                />
              </div>
            )}
          </>
        )}
        {(kind !== 'advance' || payNotice) && (
          <div className="space-y-1.5">
            <Label htmlFor="adjustment-description">{kind === 'violation' || payNotice ? 'Ghi chú' : 'Lý do'}</Label>
            <Input id="adjustment-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button disabled={pending || !employeeId} onClick={submit}>
            Lưu
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}

export function ReopenDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const submit = () =>
    transition(async () => {
      const result = await reopenPayrollAction({ month, reason })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
      router.refresh()
    })
  return (
    <FormDialog
      open
      title="Mở lại kỳ lương"
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="reopen-reason">Lý do mở lại</Label>
          <Input id="reopen-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button disabled={pending} onClick={submit}>
          Lưu
        </Button>
      </div>
    </FormDialog>
  )
}
