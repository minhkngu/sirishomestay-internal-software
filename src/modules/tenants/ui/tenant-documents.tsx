'use client'

import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'

type Doc = { id: string; name: string }

export function TenantDocuments({ tenantId, docs, canDelete }: { tenantId: string; docs: Doc[]; canDelete: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">Ảnh giấy tờ</h2>
      <FileUpload
        ownerType="tenant_document"
        ownerId={tenantId}
        capture
        label="Thêm ảnh giấy tờ"
        nameFor={(f) => window.prompt('Ghi chú cho ảnh (vd. Passport, Visa, CCCD mặt trước)', f.name) ?? f.name}
      />
      <AttachmentPhotos photos={docs} readOnly={!canDelete} />
    </section>
  )
}
