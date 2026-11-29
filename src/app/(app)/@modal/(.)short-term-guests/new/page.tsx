import { RouteModal } from '@/components/route-modal'
import { NewStay } from '../../../short-term-guests/new-stay'

export default function InterceptedNewShortTermGuest() {
  return (
    <RouteModal title="Thêm khách ngắn hạn" size="lg">
      <NewStay showHeading={false} />
    </RouteModal>
  )
}
