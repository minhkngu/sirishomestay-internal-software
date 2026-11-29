import { can } from '@/domain/access'
import { notFound } from 'next/navigation'
import { getAccessContext } from '@/modules/platform'
import { ImportWizard } from '@/modules/import/ui'

export default async function ImportPage() {
  const ctx = await getAccessContext()
  if (!can(ctx, 'import')) notFound()
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Nhập dữ liệu từ Excel</h1>
      <ImportWizard />
    </div>
  )
}
