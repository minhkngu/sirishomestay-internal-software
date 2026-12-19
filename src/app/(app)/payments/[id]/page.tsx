import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { NotFoundError } from '@/domain/errors'
import { getRequest, getRequestFormData } from '@/modules/payments'
import { RequestDetail } from '@/modules/payments/ui'
import { getAccessContext, listFiles } from '@/modules/platform'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PaymentRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const [ctx, { id }] = await Promise.all([getAccessContext(), params])
  if (!UUID.test(id)) notFound()
  const request = await getRequest(db, ctx, id).catch((error) => {
    if (error instanceof NotFoundError) notFound()
    throw error
  })
  const [files, formData] = await Promise.all([
    listFiles(db, ctx, 'payment_request', id),
    request.allowed.edit ? getRequestFormData(db, ctx, id) : null,
  ])
  return (
    <RequestDetail
      request={request}
      formData={formData}
      attachments={files.map((f) => ({
        id: f.id,
        name: f.name,
        isImage: f.contentType.startsWith('image/'),
        lineId: (f.meta as { lineId?: string } | null)?.lineId ?? null,
      }))}
    />
  )
}
