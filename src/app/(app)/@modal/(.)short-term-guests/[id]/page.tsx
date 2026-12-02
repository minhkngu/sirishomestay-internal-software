import { RouteModal } from '@/components/route-modal'
import { StayDetailContent } from '../../../short-term-guests/[id]/stay-detail-content'

export default async function InterceptedShortTermStay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const normalizedId = id.replace(/^(?:\(\.\))+/, '')
  return (
    <RouteModal title="Hồ sơ khách ngắn hạn" description="Thông tin khách, giấy tờ và lịch dọn phòng." size="lg">
      <StayDetailContent id={normalizedId} />
    </RouteModal>
  )
}
