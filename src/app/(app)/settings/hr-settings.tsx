'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { formatDateVN } from '@/domain/dates'
import { VIOLATION_PENALTY_LABELS } from '@/domain/hr-labels'
import { buildSearchText } from '@/domain/text'
import { cn } from '@/lib/utils'
import { deleteHolidayAction, saveHolidayAction } from '@/modules/hr-attendance/actions'
import { deleteViolationRuleAction, saveViolationRuleAction } from '@/modules/hr-payroll/actions'
import type { Holiday } from '@/modules/hr-attendance'

type Rule = {
  id: string
  name: string
  note: string
  penaltyType: string
  amount: string
  unit: string
  active: boolean
}
export function HrSettings({
  holidays,
  rules,
  canEdit,
  section,
}: {
  holidays: Holiday[]
  rules: Rule[]
  canEdit: boolean
  /** Chỉ hiện một phần (mỗi phần một tab); bỏ trống thì hiện cả hai cạnh nhau. */
  section?: 'holidays' | 'rules'
}) {
  const [popup, setPopup] = useState<'holiday' | 'rule' | null>(null),
    [editingRule, setEditingRule] = useState<Rule | null>(null),
    [editingDay, setEditingDay] = useState('')
  const [day, setDay] = useState(''),
    [name, setName] = useState(''),
    [multiplier, setMultiplier] = useState('3'),
    [note, setNote] = useState(''),
    [amount, setAmount] = useState(''),
    [penaltyType, setPenaltyType] = useState('level'),
    [unit, setUnit] = useState('lần'),
    [error, setError] = useState(''),
    [pending, transition] = useTransition()
  const router = useRouter()
  const [query, setQuery] = useState(''),
    [typeFilter, setTypeFilter] = useState('all'),
    [statusFilter, setStatusFilter] = useState('all')
  const term = buildSearchText([query])
  const shownRules = rules.filter(
    (rule) =>
      (typeFilter === 'all' || rule.penaltyType === typeFilter) &&
      (statusFilter === 'all' || rule.active === (statusFilter === 'active')) &&
      buildSearchText([rule.name, rule.note]).includes(term),
  )
  const submit = () =>
    transition(async () => {
      const result =
        popup === 'holiday'
          ? await saveHolidayAction({ previousDay: editingDay || undefined, day, name, multiplier })
          : await saveViolationRuleAction({
              id: editingRule?.id,
              note,
              name,
              penaltyType,
              amount: penaltyType === 'level' ? amount : undefined,
              unit: penaltyType === 'level' ? unit : undefined,
              active: editingRule?.active ?? true,
            })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setPopup(null)
      setError('')
      router.refresh()
    })
  const create = (kind: 'holiday' | 'rule') => {
    setEditingRule(null)
    setEditingDay('')
    setDay('')
    setName('')
    setMultiplier('3')
    setNote('')
    setAmount('')
    setPenaltyType('level')
    setUnit('lần')
    setError('')
    setPopup(kind)
  }
  return (
    <div className={section ? 'grid gap-4' : 'grid gap-4 lg:grid-cols-2'}>
      {section !== 'rules' && (
        <section className="rounded-2xl border border-border/70 bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Ngày lễ</h2>
              <p className="text-sm text-muted-foreground">Thiết lập hệ số lương áp dụng theo ngày.</p>
            </div>
            {canEdit && (
              <Button variant="outline" onClick={() => create('holiday')}>
                Thêm ngày lễ
              </Button>
            )}
          </div>
          {holidays.length === 0 ? (
            <p className="py-5 text-sm text-muted-foreground">Chưa có ngày lễ nào.</p>
          ) : (
            <div className="mt-3 divide-y">
              {holidays.map((holiday) => (
                <div key={holiday.day} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{holiday.name}</p>
                    <p className="text-muted-foreground">
                      {formatDateVN(holiday.day)} · Hệ số ×{Number(holiday.multiplier)}
                    </p>
                  </div>
                  {canEdit && (
                    <RowActions>
                      <RowEditButton
                        label={`Sửa ${holiday.name}`}
                        onClick={() => {
                          setDay(holiday.day)
                          setName(holiday.name)
                          setMultiplier(String(Number(holiday.multiplier)))
                          setEditingDay(holiday.day)
                          setError('')
                          setPopup('holiday')
                        }}
                      />
                      <DeleteButton
                        label={`Xoá ${holiday.name}`}
                        title="Xoá ngày lễ?"
                        description={`${holiday.name}, ${formatDateVN(holiday.day)}`}
                        action={() => deleteHolidayAction(holiday.day)}
                      />
                    </RowActions>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {section !== 'holidays' && (
        <section className="rounded-2xl border border-border/70 bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Quy chuẩn vi phạm</h2>
              <p className="text-sm text-muted-foreground">Mức áp dụng được lưu lại khi ghi nhận vi phạm.</p>
            </div>
            {canEdit && (
              <Button variant="outline" onClick={() => create('rule')}>
                Thêm quy chuẩn
              </Button>
            )}
          </div>
          {rules.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Input
                type="search"
                aria-label="Tìm quy chuẩn"
                placeholder="Tìm theo tên, ghi chú…"
                className="col-span-2 h-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <OptionSelect
                ariaLabel="Lọc theo loại phạt"
                className="w-full"
                value={typeFilter}
                onValueChange={setTypeFilter}
                options={[
                  { value: 'all', label: 'Mọi loại phạt' },
                  ...Object.entries(VIOLATION_PENALTY_LABELS).map(([value, label]) => ({ value, label })),
                ]}
              />
              <OptionSelect
                ariaLabel="Lọc theo trạng thái"
                className="w-full"
                value={statusFilter}
                onValueChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'Mọi trạng thái' },
                  { value: 'active', label: 'Đang dùng' },
                  { value: 'inactive', label: 'Ngừng sử dụng' },
                ]}
              />
            </div>
          )}
          {shownRules.length === 0 ? (
            <p className="py-5 text-sm text-muted-foreground">
              {rules.length === 0 ? 'Chưa có quy chuẩn nào.' : 'Không có quy chuẩn khớp tìm kiếm hoặc bộ lọc.'}
            </p>
          ) : (
            // Danh sách dài thì cuộn trong khung, ô tìm và bộ lọc luôn ở trên.
            <div className={cn('mt-1 divide-y', !section && 'max-h-96 overflow-y-auto')}>
              {shownRules.map((rule) => (
                <div key={rule.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{rule.name}</p>
                    <p className="text-muted-foreground">
                      {VIOLATION_PENALTY_LABELS[rule.penaltyType]}
                      {rule.penaltyType === 'level' &&
                        ` · ${Number(rule.amount).toLocaleString('vi-VN')} đ/${rule.unit}`}
                      {!rule.active && ' · Ngừng sử dụng'}
                    </p>
                    {rule.note && <p className="text-muted-foreground">{rule.note}</p>}
                  </div>
                  {canEdit && (
                    <RowActions>
                      <RowEditButton
                        label={`Sửa ${rule.name}`}
                        onClick={() => {
                          setEditingRule(rule)
                          setNote(rule.note)
                          setName(rule.name)
                          setPenaltyType(rule.penaltyType)
                          setUnit(rule.unit)
                          setAmount(rule.penaltyType === 'level' ? String(Number(rule.amount)) : '')
                          setError('')
                          setPopup('rule')
                        }}
                      />
                      <DeleteButton
                        label={`Xoá ${rule.name}`}
                        title="Xoá quy chuẩn?"
                        description="Quy chuẩn đã có vi phạm dùng sẽ chuyển sang ngừng sử dụng."
                        action={() => deleteViolationRuleAction(rule.id)}
                      />
                    </RowActions>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {popup && (
        <FormDialog
          open
          title={
            popup === 'holiday'
              ? editingDay
                ? 'Sửa ngày lễ'
                : 'Thêm ngày lễ'
              : editingRule
                ? 'Sửa quy chuẩn'
                : 'Thêm quy chuẩn'
          }
          onOpenChange={(open) => {
            if (!open) setPopup(null)
          }}
          size="sm"
        >
          <div className="space-y-4">
            {popup === 'holiday' ? (
              <>
                <DateField id="holiday-day" label="Ngày" value={day} onValueChange={setDay} />
                <div className="space-y-1.5">
                  <Label htmlFor="holiday-name">Tên ngày lễ</Label>
                  <Input id="holiday-name" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="holiday-multiplier">Hệ số lương</Label>
                  <Input
                    id="holiday-multiplier"
                    inputMode="decimal"
                    value={multiplier}
                    onChange={(event) => setMultiplier(event.target.value)}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="violation-name">Tên quy chuẩn</Label>
                  <Input id="violation-name" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="violation-penalty-type">Loại phạt</Label>
                  <OptionSelect
                    id="violation-penalty-type"
                    ariaLabel="Loại phạt"
                    value={penaltyType}
                    onValueChange={setPenaltyType}
                    options={Object.entries(VIOLATION_PENALTY_LABELS).map(([value, label]) => ({ value, label }))}
                  />
                </div>
                {penaltyType === 'level' ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="violation-unit">Đơn vị tính</Label>
                      <Input
                        id="violation-unit"
                        placeholder="lần, khách, phòng…"
                        value={unit}
                        onChange={(event) => setUnit(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="violation-amount">Mức tiền một đơn vị (đồng)</Label>
                      <MoneyInput id="violation-amount" value={amount} onValueChange={setAmount} />
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Số tiền phạt được nhập khi ghi vi phạm.</p>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="violation-rule-note">Ghi chú</Label>
                  <Input id="violation-rule-note" value={note} onChange={(event) => setNote(event.target.value)} />
                </div>
              </>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button disabled={pending} onClick={submit}>
              Lưu
            </Button>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
