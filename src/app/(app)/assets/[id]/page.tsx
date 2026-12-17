import { RequirePermission } from '@/modules/platform'
import { AssetDetail } from './asset-detail'

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <RequirePermission perm="assets">
      <AssetDetail id={id} />
    </RequirePermission>
  )
}
