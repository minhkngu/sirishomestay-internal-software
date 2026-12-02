import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { listEmployees } from '@/modules/hr'
import { EmployeeList } from '@/modules/hr/ui'
import { getAccessContext } from '@/modules/platform'

export default async function HrPage() {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr')) notFound()
  const employees = await listEmployees(db, ctx)
  return (
    <div className="space-y-4">
      <PageHeader title="Nhân sự" />
      <EmployeeList employees={employees} canEdit={can(ctx, 'hr')} />
    </div>
  )
}
