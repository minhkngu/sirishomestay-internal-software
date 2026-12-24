import { RequestContent } from './request-content'

export default async function PaymentRequestPage({ params }: { params: Promise<{ id: string }> }) {
  return <RequestContent id={(await params).id} />
}
