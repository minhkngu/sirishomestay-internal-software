'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateVN } from '@/domain/dates'
import { saveHolidayAction } from '@/modules/hr-attendance/actions'
import { saveViolationRuleAction } from '@/modules/hr-payroll/actions'
import type { Holiday } from '@/modules/hr-attendance'

type Rule = { id: string; code: string; name: string; amount: string; active: boolean }
export function HrSettings({ holidays, rules, canEdit }: { holidays: Holiday[]; rules: Rule[]; canEdit: boolean }) {
  const [popup, setPopup] = useState<'holiday' | 'rule' | null>(null),
    [editingRule, setEditingRule] = useState<Rule | null>(null),
    [editingDay, setEditingDay] = useState(false)
  const [day, setDay] = useState(''),
    [name, setName] = useState(''),
    [multiplier, setMultiplier] = useState('3'),
    [code, setCode] = useState(''),
    [amount, setAmount] = useState(''),
    [error, setError] = useState(''),
    [pending, transition] = useTransition()
  const router = useRouter()
  const submit = () =>
    transition(async () => {
      const result =
        popup === 'holiday'
          ? await saveHolidayAction({ day, name, multiplier })
          : await saveViolationRuleAction({
              id: editingRule?.id,
              code,
              name,
              amount,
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
    setEditingDay(false)
    setDay('')
    setName('')
    setMultiplier('3')
    setCode('')
    setAmount('')
    setError('')
    setPopup(kind)
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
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
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setDay(holiday.day)
                      setName(holiday.name)
                      setMultiplier(String(Number(holiday.multiplier)))
                      setEditingDay(true)
                      setError('')
                      setPopup('holiday')
                    }}
                  >
                    Sửa
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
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
        {rules.length === 0 ? (
          <p className="py-5 text-sm text-muted-foreground">Chưa có quy chuẩn nào.</p>
        ) : (
          <div className="mt-3 divide-y">
            {rules.map((rule) => (
              <div key={rule.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{rule.name}</p>
                  <p className="text-muted-foreground">
                    {rule.code} · {Number(rule.amount).toLocaleString('vi-VN')} đ{!rule.active && ' · Ngừng sử dụng'}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingRule(rule)
                      setCode(rule.code)
                      setName(rule.name)
                      setAmount(String(Number(rule.amount)))
                      setError('')
                      setPopup('rule')
                    }}
                  >
                    Sửa
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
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
          <div className="space-y-3">
            {popup === 'holiday' ? (
              <>
                <div>
                  <Label htmlFor="holiday-day">Ngày</Label>
                  <Input
                    id="holiday-day"
                    type="date"
                    disabled={editingDay}
                    value={day}
                    onChange={(event) => setDay(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="holiday-name">Tên ngày lễ</Label>
                  <Input id="holiday-name" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div>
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
                <div>
                  <Label htmlFor="violation-code">Mã quy chuẩn</Label>
                  <Input id="violation-code" value={code} onChange={(event) => setCode(event.target.value)} />
                </div>
                <div>
                  <Label htmlFor="violation-name">Tên quy chuẩn</Label>
                  <Input id="violation-name" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div>
                  <Label htmlFor="violation-amount">Mức tiền (đồng)</Label>
                  <Input
                    id="violation-amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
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
