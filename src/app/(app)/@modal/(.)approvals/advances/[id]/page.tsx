import { RouteModal } from '@/components/route-modal'
import { AdvanceContent } from '../../../../approvals/advances/[id]/advance-content'

export default async function InterceptedAdvance({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <RouteModal title="Ứng lương" size="sm">
      <AdvanceContent id={id.replace(/^(?:\(\.\))+/, '')} />
    </RouteModal>
  )
}
