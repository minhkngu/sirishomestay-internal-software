import { RouteModal } from '@/components/route-modal'
import PaymentRequestPage from '../../../payments/[id]/page'

// Bấm vào phiếu ở danh sách thì mở popup; F5 hoặc mở thẳng (từ Telegram) vẫn ra trang đầy đủ.
export default async function InterceptedPayment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const normalizedId = id.replace(/^(?:\(\.\))+/, '')
  return (
    <RouteModal title="Phiếu thanh toán" size="lg">
      <PaymentRequestPage params={Promise.resolve({ id: normalizedId })} />
    </RouteModal>
  )
}
