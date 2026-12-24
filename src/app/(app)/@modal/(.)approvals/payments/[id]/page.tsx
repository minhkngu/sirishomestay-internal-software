import { RouteModal } from '@/components/route-modal'
import { RequestContent } from '../../../../payments/[id]/request-content'

export default async function InterceptedApprovalPayment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <RouteModal title="Phiếu thanh toán" size="lg">
      <RequestContent id={id.replace(/^(?:\(\.\))+/, '')} approvalOnly />
    </RouteModal>
  )
}
