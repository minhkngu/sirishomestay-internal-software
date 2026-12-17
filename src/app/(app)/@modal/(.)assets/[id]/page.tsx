import { RouteModal } from '@/components/route-modal'
import { RequirePermission } from '@/modules/platform'
import { AssetDetail } from '../../../assets/[id]/asset-detail'

export default async function InterceptedAsset({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const normalizedId = id.replace(/^(?:\(\.\))+/, '')
  return (
    <RequirePermission perm="assets">
      <RouteModal title="Chi tiết tài sản" description="Thông tin và lịch sử vòng đời tài sản (chỉ xem)." size="xl">
        <AssetDetail id={normalizedId} embedded />
      </RouteModal>
    </RequirePermission>
  )
}
