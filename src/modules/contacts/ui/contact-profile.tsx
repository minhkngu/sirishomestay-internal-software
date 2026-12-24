'use client'

import { DetailDeleteButton, DetailEditButton } from '@/components/row-actions'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CONTACT_LINK_ENTITY_LABELS, type ContactLinkEntity } from '@/domain/contact-links'
import { formatDateVN } from '@/domain/dates'
import { archiveContactAction, deleteContactAction, listContactHistoryAction } from '../server/contacts/actions'
import { contactGroupLabel } from '../domain/groups'
import { BankAccountLines } from './contact-chip'
import { ContactFormDialog, type ContactFormValue } from './contact-form'

type HistoryItem = {
  entityType: ContactLinkEntity
  entityId: string
  role: string
  createdAt: string
  info: { title: string; sub: string; href: string } | null
}

/** Popup hồ sơ liên hệ: đầu popup là tên, nhóm, số điện thoại và nút Gọi; hai tab Lịch sử và Thông tin. */
export function ContactProfileDialog({
  contact,
  isActive,
  linkCount,
  facilities,
  facilityName,
  canDelete,
  open,
  onOpenChange,
}: {
  contact: ContactFormValue
  isActive: boolean
  linkCount: number
  facilities: { id: string; name: string }[]
  facilityName: string | null
  canDelete: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [tab, setTab] = useState<'history' | 'info'>('history')
  const [history, setHistory] = useState<HistoryItem[] | null>(null)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pending, start] = useTransition()

  useEffect(() => {
    if (!open) return
    let alive = true
    listContactHistoryAction(contact.id).then((r) => {
      if (alive) setHistory(r.ok ? (r.data as HistoryItem[]) : [])
    })
    return () => {
      alive = false
    }
  }, [open, contact.id])

  const archive = () =>
    start(async () => {
      const r = await archiveContactAction(contact.id, isActive)
      if (!r.ok) return void toast.error(r.error)
      toast.success(isActive ? 'Đã lưu trữ' : 'Đã bật lại')
      onOpenChange(false)
      router.refresh()
    })
  const remove = () =>
    start(async () => {
      const r = await deleteContactAction(contact.id)
      if (!r.ok) return void toast.error(r.error)
      toast.success('Đã xoá liên hệ')
      setConfirmDelete(false)
      onOpenChange(false)
      router.refresh()
    })

  return (
    <>
      <FormDialog title={contact.name} open={open} onOpenChange={onOpenChange} size="md">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/70 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium">
              {contactGroupLabel(contact.group)}
            </span>
            {!isActive && <span className="text-xs text-muted-foreground">Đã lưu trữ</span>}
            <a
              href={`tel:${contact.phone.replace(/\s/g, '')}`}
              className="ml-auto text-base font-medium tabular-nums hover:underline"
            >
              {contact.phone}
            </a>
            <a href={`tel:${contact.phone.replace(/\s/g, '')}`}>
              <Button size="sm">Gọi</Button>
            </a>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigator.clipboard?.writeText(contact.phone).then(() => toast.success('Đã sao chép'))}
            >
              Sao chép
            </Button>
          </div>
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'history' | 'info')}>
            <TabsList>
              <TabsTrigger value="history">Lịch sử</TabsTrigger>
              <TabsTrigger value="info">Thông tin</TabsTrigger>
            </TabsList>
          </Tabs>
          {tab === 'history' ? (
            history === null ? (
              <p className="text-sm text-muted-foreground">Đang tải…</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Chưa gắn vào việc nào. Chọn người này ở sự cố, mua hàng hoặc việc định kỳ để lịch sử hiện ở đây.
              </p>
            ) : (
              <ul className="divide-y divide-border/70 rounded-xl border border-border/70">
                {history.map((h) => (
                  <li key={`${h.entityType}-${h.entityId}`}>
                    <Link
                      prefetch={false}
                      href={h.info?.href ?? '#'}
                      className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">
                        {formatDateVN(h.createdAt.slice(0, 10))}
                      </span>
                      <span className="shrink-0 inline-flex items-center whitespace-nowrap rounded-full border border-border/70 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium">
                        {CONTACT_LINK_ENTITY_LABELS[h.entityType]}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {h.info?.title ?? 'Mục đã bị xoá'}
                        {h.info?.sub && <span className="text-muted-foreground"> · {h.info.sub}</span>}
                      </span>
                      {h.role && <span className="shrink-0 text-xs text-muted-foreground">{h.role}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <dl className="grid gap-2 text-sm sm:grid-cols-[8rem_1fr]">
              <dt className="text-muted-foreground">Số phụ</dt>
              <dd>{contact.phone2 || '—'}</dd>
              <dt className="text-muted-foreground">Phục vụ</dt>
              <dd>{facilityName ?? 'Tất cả cơ sở'}</dd>
              <dt className="text-muted-foreground">Tài khoản</dt>
              <dd className="break-words">{contact.bankAccount ? <BankAccountLines contact={contact} /> : '—'}</dd>
              <dt className="text-muted-foreground">Ghi chú</dt>
              <dd className="break-words whitespace-pre-line">{contact.note || '—'}</dd>
            </dl>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/70 pt-3">
            <DetailEditButton onClick={() => setEditing(true)} />
            {canDelete && (
              <DetailDeleteButton
                disabled={linkCount > 0}
                title={linkCount > 0 ? 'Đã gắn với công việc, hãy lưu trữ' : undefined}
                onClick={() => setConfirmDelete(true)}
              />
            )}
            <Button size="sm" variant="outline" onClick={archive} disabled={pending}>
              {isActive ? 'Lưu trữ' : 'Bật lại'}
            </Button>
          </div>
        </div>
      </FormDialog>
      {editing && (
        <ContactFormDialog contact={contact} facilities={facilities} open onOpenChange={(o) => setEditing(o)} />
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Xoá ${contact.name}?`}
        description="Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={remove}
      />
    </>
  )
}
