import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { employeeSummary, getEmployee } from '@/modules/hr'
import { listEmploymentTerms } from '@/modules/hr-attendance'
import { EmployeeProfile } from '@/modules/hr/ui'
import { EmploymentTermsPanel } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function EmployeePage({ params }: { params: Promise<{ employeeId: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr')) notFound()
  const { employeeId } = await params
  const [employee, terms] = await Promise.all([
    getEmployee(db, ctx, employeeId),
    listEmploymentTerms(db, ctx, employeeId),
  ])
  return (
    <div className="space-y-4">
      <PageHeader title={employee.fullName} />
      <EmployeeProfile employee={employeeSummary(employee)} canEdit={can(ctx, 'hr')} />
      <EmploymentTermsPanel employeeId={employee.id} group={employee.group} terms={terms} canEdit={can(ctx, 'hr')} />
    </div>
  )
}
