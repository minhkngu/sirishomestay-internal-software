import { RouteModal } from '@/components/route-modal'
import { StayEditContent } from '../../../../short-term-guests/[id]/stay-detail-content'

export default async function InterceptedShortTermStayEdit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const normalizedId = id.replace(/^(?:\(\.\))+/, '')
  return (
    <RouteModal title="Sửa hồ sơ khách" size="md">
      <StayEditContent id={normalizedId} />
    </RouteModal>
  )
}
