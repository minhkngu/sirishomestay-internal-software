'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { generateShiftsAction } from '../actions'
import type { EmployeeOption } from '@/modules/hr'

export function GenerateShiftsButton({
  employees,
  initialWeekStart,
}: {
  employees: EmployeeOption[]
  initialWeekStart: string
}) {
  const eligible = employees.filter((employee) => employee.group === 'housekeeping')
  const [open, setOpen] = useState(false),
    [employeeId, setEmployeeId] = useState(eligible[0]?.id ?? ''),
    [weekStart, setWeekStart] = useState(initialWeekStart),
    [error, setError] = useState(''),
    [pending, start] = useTransition()
  const router = useRouter()
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Tạo lịch buồng phòng
      </Button>
      {open && (
        <FormDialog title="Tạo lịch buồng phòng" open onOpenChange={setOpen} size="sm">
          <div className="space-y-3">
            <div>
              <Label htmlFor="generate-employee">Nhân viên</Label>
              <OptionSelect
                id="generate-employee"
                ariaLabel="Nhân viên"
                value={employeeId}
                onValueChange={setEmployeeId}
                options={eligible.map((employee) => ({ value: employee.id, label: employee.fullName }))}
                placeholder="Chọn nhân viên"
              />
            </div>
            <div>
              <Label htmlFor="generate-week">Ngày đầu tuần</Label>
              <Input
                id="generate-week"
                type="date"
                value={weekStart}
                onChange={(event) => setWeekStart(event.target.value)}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button
              disabled={pending || !employeeId}
              onClick={() =>
                start(async () => {
                  const result = await generateShiftsAction({ employeeId, weekStart })
                  if (!result.ok) {
                    setError(result.error)
                    return
                  }
                  setOpen(false)
                  router.refresh()
                })
              }
            >
              Tạo lịch
            </Button>
          </div>
        </FormDialog>
      )}
    </>
  )
}
