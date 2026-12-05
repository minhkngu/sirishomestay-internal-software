'use client'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { DeleteButton } from '@/components/delete-button'
import { Button } from '@/components/ui/button'
import { OptionSelect } from '@/components/option-select'
import { Label } from '@/components/ui/label'
import { formatDateVN } from '@/domain/dates'
import type { EmployeeDetail } from '@/modules/hr'
import { getEmployeeAction, saveEmployeeAction } from '@/modules/hr/actions'
import { EmployeeFields, useEmployeeFields } from '@/modules/hr/ui'
import { deleteTermsAction, saveTermsAction } from '../actions'
import type { EmploymentTerms } from '../index'
import { SalaryHistory } from './salary-history'
import { emptyTerms, ScheduleFields, TermsFields, termsInput, toTermsValues, type TermsValues } from './terms-fields'

type Props = {
  employeeId: string
  terms: EmploymentTerms[]
  /** Mức đang áp dụng, chọn sẵn khi mở; để trống khi chưa có mức nào. */
  currentTermId?: string
  shiftTemplates?: { id: string; name: string; startTime: string; endTime: string; active: boolean }[]
}

/** Sửa toàn bộ trong một popup: hồ sơ và mức lương, một nút Lưu. */
export function EmployeeEdit(props: Props) {
  const [employee, setEmployee] = useState<EmployeeDetail | null>(null)
  const [error, setError] = useState('')
  // Số tài khoản đầy đủ chỉ tải khi mở form sửa.
  useEffect(() => {
    void getEmployeeAction(props.employeeId).then((result) => {
      if (result.ok) setEmployee(result.data)
      else setError(result.error)
    })
  }, [props.employeeId])
  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!employee) return <p className="text-sm text-muted-foreground">Đang tải…</p>
  return <EditForm {...props} employee={employee} />
}

function EditForm({
  employeeId,
  terms,
  currentTermId,
  employee,
  shiftTemplates,
}: Props & { employee: EmployeeDetail }) {
  const fields = useEmployeeFields(employee)
  const [section, setSection] = useState<'profile' | 'salary'>('profile')
  const initial = (id: string): TermsValues => {
    const term = terms.find((item) => item.id === id)
    return term ? toTermsValues(term) : emptyTerms()
  }
  const draftOf = (termId: string) => ({ termId, values: initial(termId) })
  const [picked, setDraft] = useState<ReturnType<typeof draftOf> | null>(null)
  // CSKH chỉ mở ô lương khi chọn thêm hoặc sửa một dòng lịch sử, để không vô tình ghi đè mức cũ.
  const hourly = fields.form.group === 'customer_service'
  const draft = picked ?? (hourly && terms.length > 0 ? null : draftOf(currentTermId ?? ''))
  const selected = terms.find((term) => term.id === draft?.termId)
  const choose = (id: string) => setDraft(draftOf(id))
  const setValues = (values: TermsValues) => setDraft({ termId: draft?.termId ?? '', values })
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  const save = () =>
    start(async () => {
      setError('')
      const profile = await saveEmployeeAction(fields.input)
      if (!profile.ok) {
        setError(profile.error)
        return
      }
      // Chỉ ghi mức lương khi có thay đổi, để sửa hồ sơ không bị kỳ lương đã chốt chặn.
      if (draft && JSON.stringify(draft.values) !== JSON.stringify(initial(draft.termId))) {
        const salary = await saveTermsAction(termsInput(employeeId, fields.form.group, draft.values))
        if (!salary.ok) {
          setError(`Đã lưu hồ sơ, chưa lưu được mức lương: ${salary.error}`)
          router.refresh()
          return
        }
      }
      toast.success('Đã lưu')
      router.replace('/hr', { scroll: false })
      router.refresh()
    })
  return (
    <div className="space-y-5 pb-1">
      <nav aria-label="Các phần hồ sơ nhân viên" className="flex gap-1 border-b border-border">
        {([
          ['profile', 'Hồ sơ nhân viên'],
          ['salary', 'Lương và lịch làm'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-current={section === value ? 'page' : undefined}
            onClick={() => setSection(value)}
            className={`-mb-px border-b-2 px-3 pb-3 pt-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${section === value ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <div hidden={section !== 'profile'}>
        <section className="space-y-5">
          <div>
            <h3 className="text-base font-semibold">Thông tin làm việc</h3>
            <p className="mt-1 text-sm text-muted-foreground">Hồ sơ và tài khoản đăng nhập của nhân viên</p>
          </div>
          <EmployeeFields employee={employee} fields={fields} twoColumns grouped />
        </section>
      </div>
      <div hidden={section !== 'salary'}>
        <section className="space-y-5">
          <div>
            <h3 className="text-base font-semibold">{hourly ? 'Mức lương theo giờ' : 'Mức lương và phụ cấp'}</h3>
            <p className="mt-1 text-sm text-muted-foreground">Chọn mức lương theo ngày hiệu lực để xem hoặc điều chỉnh</p>
          </div>
          {hourly && terms.length > 0 && (
            <>
              <SalaryHistory
                terms={terms}
                onEdit={(term) => choose(term.id)}
                onDeleted={(term) => {
                  if (draft?.termId === term.id) setDraft(null)
                  router.refresh()
                }}
              />
              <Button variant="outline" onClick={() => choose('')}>
                Thêm mức mới
              </Button>
              {draft && (
                <p className="font-medium">
                  {selected ? `Sửa mức từ ${formatDateVN(selected.effectiveDate)}` : 'Mức mới'}
                </p>
              )}
            </>
          )}
          {!hourly && terms.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="edit-term">Mức đang sửa</Label>
              <div className="flex items-center gap-2">
                <OptionSelect
                  id="edit-term"
                  ariaLabel="Mức đang sửa"
                  value={draft?.termId ?? ''}
                  onValueChange={choose}
                  options={[
                    ...terms.map((term) => ({
                      value: term.id,
                      label: `Áp dụng từ ${formatDateVN(term.effectiveDate)}`,
                    })),
                    { value: '', label: 'Thêm mức mới' },
                  ]}
                />
                {selected && (
                  <DeleteButton
                    label="Xoá mức lương"
                    title="Xoá mức lương này?"
                    description={`Mức áp dụng từ ${formatDateVN(selected.effectiveDate)}.`}
                    action={() => deleteTermsAction(selected.id)}
                    onDeleted={() => {
                      setDraft(null)
                      router.refresh()
                    }}
                  />
                )}
              </div>
            </div>
          )}
          {draft && (
            <TermsFields
              group={fields.form.group}
              values={draft.values}
              onChange={setValues}
              dateLocked={!!selected}
              hideSchedule
              shiftTemplates={shiftTemplates}
              twoColumns
            />
          )}
        </section>
        {!hourly && draft && (
          <section className="mt-6 border-t border-border/70 pt-5">
            <ScheduleFields values={draft.values} onChange={setValues} />
          </section>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end border-t pt-4">
        <Button disabled={pending} onClick={save}>
          Lưu thay đổi
        </Button>
      </div>
    </div>
  )
}
