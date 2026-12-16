'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { estimateSocialInsurance } from '@/domain/hr-insurance'
import { formatVND } from '@/domain/money'
import { deleteTermsAction, saveTermsAction } from '../actions'
import type { EmploymentTerms } from '../index'
import { SalaryHistory } from './salary-history'
import { emptyTerms, TermsFields, termsInput, toTermsValues } from './terms-fields'

/** "08:00 – 17:00, nghỉ 60 phút" của mức có khung giờ cố định. */
function fixedHours(term: EmploymentTerms): string {
  const day = Object.values(term.weeklySchedule ?? {}).find((entry) => entry !== null)
  return day ? `${day.start} – ${day.end}, nghỉ ${day.breakMinutes} phút` : ''
}

export function EmploymentTermsPanel({
  employeeId,
  group,
  terms,
  canEdit,
  shiftTemplates = [],
}: {
  employeeId: string
  group: string
  terms: EmploymentTerms[]
  canEdit: boolean
  shiftTemplates?: { id: string; name: string; startTime: string; endTime: string; active: boolean }[]
}) {
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState(false),
    [error, setError] = useState(''),
    [pending, start] = useTransition()
  const [values, setValues] = useState(emptyTerms)
  const router = useRouter()
  const openEdit = (term: EmploymentTerms) => {
    setEditing(true)
    setValues(toTermsValues(term))
    setError('')
    setOpen(true)
  }
  const save = () =>
    start(async () => {
      const result = await saveTermsAction(termsInput(employeeId, group, values))
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      router.refresh()
    })
  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex justify-between">
        <h2 className="text-lg font-semibold">
          {group === 'customer_service' ? 'Lịch sử thay đổi lương' : 'Mức lương và lịch chuẩn'}
        </h2>
        {canEdit && (
          <Button
            onClick={() => {
              setEditing(false)
              setValues(emptyTerms())
              setError('')
              setOpen(true)
            }}
          >
            Thêm mức lương
          </Button>
        )}
      </div>
      {group === 'customer_service' ? (
        <SalaryHistory terms={terms} shiftTemplates={shiftTemplates} onEdit={canEdit ? openEdit : undefined} />
      ) : (
        terms.map((term) => (
          <div key={term.id} className="rounded border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-medium">Áp dụng từ {formatDateVN(term.effectiveDate)}</h3>
              {canEdit && (
                <RowActions>
                  <RowEditButton label="Sửa mức lương" onClick={() => openEdit(term)} />
                  <DeleteButton
                    label="Xoá mức lương"
                    title="Xoá mức lương này?"
                    description={`Mức áp dụng từ ${formatDateVN(term.effectiveDate)}.`}
                    action={() => deleteTermsAction(term.id)}
                  />
                </RowActions>
              )}
            </div>
            <dl className="mt-2 grid gap-2 tabular-nums sm:grid-cols-3">
              {(
                [
                  ['Lương tháng', term.monthlySalary],
                  ['Phụ cấp cố định', term.fixedAllowance],
                  [
                    'BHXH',
                    term.insuranceSalary != null
                      ? String(estimateSocialInsurance(term.insuranceSalary, term.socialInsuranceRate))
                      : term.socialInsurance,
                  ],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-semibold">{value ? `${formatVND(Number(value))} ₫` : '—'}</dd>
                </div>
              ))}
            </dl>
            {term.allowanceNote && (
              <p className="mt-2 text-muted-foreground">Diễn giải phụ cấp: {term.allowanceNote}</p>
            )}
            {term.fixedAllowances?.map((item, index) => (
              <p key={`${item.name}-${index}`} className="mt-1 text-sm">
                {item.name}: {formatVND(Number(item.amount))} ₫
              </p>
            ))}
            {term.monthlyDaysOff !== null && (
              <p className="mt-2">
                Được nghỉ {term.monthlyDaysOff} ngày mỗi tháng
                {fixedHours(term) && `, giờ làm ${fixedHours(term)}`}.
              </p>
            )}
            {term.monthlyDaysOff === null && term.weeklySchedule && (
              <details className="mt-2">
                <summary>Lịch chuẩn</summary>
                {['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'].map((name, index) => {
                  const day = term.weeklySchedule?.[String(index)]
                  return (
                    <p key={name}>
                      {name}:{' '}
                      {day
                        ? `${day.start} – ${day.end}, nghỉ ${day.breakMinutes} phút${day.breakStart ? ` từ ${day.breakStart}` : ''}`
                        : 'Không tính vào công chuẩn'}
                    </p>
                  )
                })}
              </details>
            )}
          </div>
        ))
      )}
      {open && (
        <FormDialog title={editing ? 'Sửa mức lương' : 'Thêm mức lương'} open onOpenChange={setOpen} size="md">
          <div className="space-y-3">
            <TermsFields
              group={group}
              values={values}
              onChange={setValues}
              dateLocked={editing}
              shiftTemplates={shiftTemplates}
            />
            {error && <p className="text-destructive">{error}</p>}
            <Button disabled={pending} onClick={save}>
              Lưu
            </Button>
          </div>
        </FormDialog>
      )}
    </section>
  )
}
