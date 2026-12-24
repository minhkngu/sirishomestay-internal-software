import { db } from '@/db/client'
import { can } from '@/domain/access'
import { RequirePermission, getAccessContext } from '@/modules/platform'
import {
  listInvoiceTemplatePreviews,
  listInvoiceTemplates,
  listTemplatePreviews,
  listTemplates,
} from '@/modules/documents'
import { TemplatesView } from '@/modules/documents/ui'

export default async function TemplatesPage() {
  return (
    <RequirePermission perm="templates">
      <Templates />
    </RequirePermission>
  )
}

async function Templates() {
  const ctx = await getAccessContext()
  const [list, invoiceTemplates] = await Promise.all([listTemplates(db, ctx), listInvoiceTemplates(db, ctx)])
  // Chỉ gửi sẵn bản xem của mẫu mặc định (mở sẵn); mẫu thu gọn lấy khi bấm mở. Một mẫu duy nhất của loại cũng mở sẵn.
  const openInvoice = invoiceTemplates
    .filter((t) => t.isDefault || invoiceTemplates.filter((x) => x.kind === t.kind).length < 2)
    .map((t) => t.id)
  const openWord = list
    .filter((t) => !!t.body && (t.isDefault || list.filter((x) => x.docType === t.docType).length < 2))
    .map((t) => t.id)
  const [previews, wordPreviews] = await Promise.all([
    listInvoiceTemplatePreviews(db, ctx, openInvoice),
    listTemplatePreviews(db, ctx, openWord),
  ])
  return (
    <TemplatesView
      canEdit={can(ctx, 'templates')}
      invoiceTemplates={invoiceTemplates.map((t) => ({
        id: t.id,
        name: t.name,
        isDefault: t.isDefault,
        isSystem: t.isSystem,
        hasBody: !!t.body,
        kind: t.kind as 'standard' | 'termination' | 'room_change',
        style: t.style as 'formal' | 'modern',
        body: t.body,
        preview: previews[t.id] ?? null,
      }))}
      wordTemplates={list.map((t) => ({
        id: t.id,
        docType: t.docType,
        name: t.name,
        hasFile: !!t.fileId,
        hasBody: !!t.body,
        isDefault: t.isDefault,
        style: t.style,
        body: t.body,
        preview: wordPreviews[t.id] ?? null,
      }))}
    />
  )
}
