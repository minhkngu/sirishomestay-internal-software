import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { RouteModal } from '@/components/route-modal'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { currentSalary, listEmployees } from '@/modules/hr'
import { listEmploymentTerms } from '@/modules/hr-attendance'
import { EmployeeEdit } from '@/modules/hr-attendance/ui'
import { EmployeeList } from '@/modules/hr/ui'
import { listShiftTemplatesForEmployees } from '@/modules/hr-schedule'
import { getAccessContext } from '@/modules/platform'
import { EmployeeDetailBody } from './employee-detail'

export default async function HrPage({
  searchParams,
}: {
  searchParams: Promise<{ employee?: string; edit?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr')) notFound()
  const employees = await listEmployees(db, ctx)
  // Chỉ mở popup cho người còn trong danh sách (vừa xoá thì popup tự đóng).
  // Bấm tên chỉ xem; nút bút ở dòng (`edit=1`) mới sửa được.
  const { employee: opened, edit } = await searchParams
  const viewed = employees.find((employee) => employee.id === opened)
  const today = todayVN()
  const terms = Object.fromEntries(
    await Promise.all(employees.map(async ({ id }) => [id, await listEmploymentTerms(db, ctx, id)] as const)),
  )
  const salaries = Object.fromEntries(employees.map(({ id }) => [id, currentSalary(terms[id], today)]))
  const editing = edit === '1' && can(ctx, 'hr')
  const shiftTemplates = editing && viewed ? await listShiftTemplatesForEmployees(db, ctx) : []
  return (
    <div className="space-y-4">
      <PageHeader title="Nhân viên" />
      <EmployeeList employees={employees} salaries={salaries} canEdit={can(ctx, 'hr')} />
      {viewed && (
        <RouteModal
          key={`${viewed.id}-${edit}`}
          title={editing ? `Sửa ${viewed.fullName}` : viewed.fullName}
          size="lg"
          closeHref="/hr"
        >
          {editing ? (
            <EmployeeEdit
              employeeId={viewed.id}
              terms={terms[viewed.id]}
              currentTermId={salaries[viewed.id]?.id}
              shiftTemplates={shiftTemplates}
            />
          ) : (
            <EmployeeDetailBody ctx={ctx} employeeId={viewed.id} readOnly />
          )}
        </RouteModal>
      )}
    </div>
  )
}
