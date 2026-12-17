import { StayDetailContent } from './stay-detail-content'

export default async function ShortTermStayDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <StayDetailContent id={id} />
}
