import { StayEditContent } from '../stay-detail-content'

export default async function ShortTermStayEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Sửa hồ sơ khách</h1>
      <StayEditContent id={id} />
    </div>
  )
}
