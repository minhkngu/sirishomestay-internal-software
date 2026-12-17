import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { canView } from '@/domain/access'
import { getEmployee } from '@/modules/hr'
import { getAccessContext } from '@/modules/platform'
import { EmployeeDetailBody } from '../employee-detail'

export default async function EmployeePage({ params }: { params: Promise<{ employeeId: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr')) notFound()
  const { employeeId } = await params
  const employee = await getEmployee(db, ctx, employeeId)
  return (
    <div className="space-y-4">
      <PageHeader title={employee.fullName} />
      <EmployeeDetailBody ctx={ctx} employeeId={employeeId} />
    </div>
  )
}
