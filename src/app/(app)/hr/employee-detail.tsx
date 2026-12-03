import { db } from '@/db/client'
import { can } from '@/domain/access'
import { employeeSummary, getEmployee } from '@/modules/hr'
import { EmployeeProfile } from '@/modules/hr/ui'
import { listEmploymentTerms } from '@/modules/hr-attendance'
import { EmploymentTermsPanel } from '@/modules/hr-attendance/ui'
import type { getAccessContext } from '@/modules/platform'
import { listShiftTemplatesForEmployees } from '@/modules/hr-schedule'

/** Thân hồ sơ nhân viên, dùng chung cho popup ở danh sách và trang đầy đủ. Trang gọi đã kiểm quyền xem. */
export async function EmployeeDetailBody({
  ctx,
  employeeId,
  readOnly = false,
}: {
  ctx: Awaited<ReturnType<typeof getAccessContext>>
  employeeId: string
  readOnly?: boolean
}) {
  const canEdit = !readOnly && can(ctx, 'hr')
  const [employee, terms, shiftTemplates] = await Promise.all([
    getEmployee(db, ctx, employeeId),
    listEmploymentTerms(db, ctx, employeeId),
    listShiftTemplatesForEmployees(db, ctx),
  ])
  return (
    <div className="space-y-4">
      <EmployeeProfile employee={employeeSummary(employee)} canEdit={canEdit} />
      <EmploymentTermsPanel
        employeeId={employee.id}
        group={employee.group}
        terms={terms}
        canEdit={canEdit}
        shiftTemplates={shiftTemplates}
      />
    </div>
  )
}
