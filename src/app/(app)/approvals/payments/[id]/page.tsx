import { RequestContent } from '../../../payments/[id]/request-content'

export default async function ApprovalPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  return <RequestContent id={(await params).id} approvalOnly />
}
