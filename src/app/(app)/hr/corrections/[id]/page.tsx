import Link from 'next/link'
import { CorrectionContent } from './correction-content'

/** Một yêu cầu sửa chấm công: mở thẳng, F5 hoặc từ nút "Mở yêu cầu" trong tin Telegram. */
export default async function CorrectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <div className="max-w-2xl space-y-4">
      <Link
        prefetch={false}
        href="/approvals"
        className="text-sm text-muted-foreground underline-offset-2 hover:underline"
      >
        ← Trang Duyệt
      </Link>
      <CorrectionContent id={id} heading="Yêu cầu sửa chấm công" />
    </div>
  )
}
