import { RouteModal } from '@/components/route-modal'
import { NewPayment } from '../../../payments/new/new-payment'

// Bấm "Lập phiếu" thì mở popup; mở thẳng /payments/new hoặc tải lại vẫn ra trang đầy đủ.
export default function InterceptedNewPayment() {
  return (
    <RouteModal title="Lập phiếu thanh toán">
      <NewPayment showHeading={false} />
    </RouteModal>
  )
}
