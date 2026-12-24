import { RouteModal } from '@/components/route-modal'
import { CorrectionContent } from '../../../../hr/corrections/[id]/correction-content'

// Bấm vào đơn ở trang Duyệt thì mở popup; F5 hoặc mở thẳng (từ Telegram) vẫn ra trang đầy đủ.
export default async function InterceptedCorrection({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <RouteModal title="Yêu cầu sửa chấm công" size="sm">
      <CorrectionContent id={id.replace(/^(?:\(\.\))+/, '')} heading="" />
    </RouteModal>
  )
}
