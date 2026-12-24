'use client'

import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { TENANT_DOC_KIND_LABELS, TENANT_DOC_KINDS } from '../domain/doc-kinds'

type Doc = { id: string; name: string }

export function TenantDocuments({ tenantId, docs, canDelete }: { tenantId: string; docs: Doc[]; canDelete: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">Ảnh giấy tờ</h2>
      <div className="flex flex-wrap gap-2">
        {TENANT_DOC_KINDS.map((docKind) => (
          <FileUpload
            key={docKind}
            ownerType="tenant_document"
            ownerId={tenantId}
            capture
            variant="outline"
            label={`Thêm ${TENANT_DOC_KIND_LABELS[docKind]}`}
            nameFor={() => TENANT_DOC_KIND_LABELS[docKind]}
            meta={{ docKind }}
          />
        ))}
        <FileUpload
          ownerType="tenant_document"
          ownerId={tenantId}
          capture
          variant="ghost"
          label="Ảnh khác"
          nameFor={(f) => window.prompt('Ghi chú cho ảnh', f.name) ?? f.name}
        />
      </div>
      <AttachmentPhotos photos={docs} readOnly={!canDelete} />
    </section>
  )
}
