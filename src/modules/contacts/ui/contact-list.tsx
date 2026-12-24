'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PhoneIcon } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { PageHeader } from '@/components/list/page-header'
import { OptionSelect } from '@/components/option-select'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { formatDateVN } from '@/domain/dates'
import { CONTACT_GROUPS, contactGroupLabel } from '../domain/groups'
import { deleteContactAction } from '../server/contacts/actions'
import { ContactFormDialog, type ContactFormValue } from './contact-form'
import { ContactProfileDialog } from './contact-profile'

export type ContactRow = ContactFormValue & { isActive: boolean; lastLinkOn: string | null; linkCount: number }

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

export function ContactList({
  items,
  facilities,
  canDelete,
  canEdit = true,
  recentCount,
}: {
  items: ContactRow[]
  facilities: { id: string; name: string }[]
  canDelete: boolean
  canEdit?: boolean
  /** Số lần xử lý trong 30 ngày gần đây (tính ở server). */
  recentCount: number
}) {
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const router = useRouter()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<ContactRow | null>(null)

  const facilityName = (id: string | null) => facilities.find((f) => f.id === id)?.name ?? null
  const shown = useMemo(() => {
    const text = fold(q)
    return items.filter(
      (c) =>
        (showArchived || c.isActive) &&
        (!group || c.group === group) &&
        (!facilityId || !c.facilityId || c.facilityId === facilityId) &&
        (!text || fold(`${c.name} ${c.phone} ${c.phone2}`).includes(text)),
    )
  }, [items, q, group, facilityId, showArchived])
  const open = items.find((c) => c.id === openId) ?? null
  const active = items.filter((c) => c.isActive).length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Liên hệ"
        action={
          canEdit && (
            <Button data-add onClick={() => setAdding(true)}>
              Thêm liên hệ
            </Button>
          )
        }
      />
      <p className="-mt-2 text-sm text-muted-foreground max-md:hidden">
        Thợ, nhà cung cấp, đối tác. Bấm một người để xem họ đã xử lý việc gì.
      </p>
      {/* Điện thoại: bỏ ô đếm, vào là tìm người và gọi. */}
      <div className="max-md:hidden">
        <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-y-0">
          {[
            ['Tổng liên hệ', items.length],
            ['Đang dùng', active],
            ['Đã lưu trữ', items.length - active],
            ['Việc đã xử lý trong 30 ngày', recentCount],
          ].map(([label, n]) => (
            <div key={label} className="px-4 py-3">
              <div className="text-[13px] text-muted-foreground">{label}</div>
              <div className="text-2xl font-semibold tabular-nums">{n}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Tìm liên hệ"
          placeholder="Tìm theo tên hoặc số điện thoại"
          className="h-9 min-w-0 flex-1 basis-56"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div data-filters className="contents">
          <OptionSelect
            ariaLabel="Nhóm"
            className="w-full sm:w-44"
            value={group}
            onValueChange={setGroup}
            options={[
              { value: '', label: 'Mọi nhóm' },
              ...CONTACT_GROUPS.map((g) => ({ value: g.value, label: g.label })),
            ]}
          />
          <OptionSelect
            ariaLabel="Cơ sở"
            className="w-full sm:w-44"
            value={facilityId}
            onValueChange={setFacilityId}
            options={[{ value: '', label: 'Mọi cơ sở' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
          />
          <label className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Hiện đã lưu trữ
          </label>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="hidden grid-cols-[minmax(0,2fr)_9rem_minmax(0,1fr)_minmax(0,1.4fr)_5rem_5.5rem] gap-3 border-b border-border/70 px-4 py-2.5 text-[13px] text-muted-foreground lg:grid">
          <span>Liên hệ</span>
          <span>Điện thoại</span>
          <span>Cơ sở</span>
          <span>Lần gần nhất</span>
          <span className="text-right">Số lần</span>
          <span />
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {items.length === 0
              ? 'Chưa có liên hệ nào. Thêm người đầu tiên để gắn vào sự cố.'
              : 'Không có liên hệ nào khớp bộ lọc.'}
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {shown.map((c) => (
              <li key={c.id} className="flex items-center transition-colors hover:bg-muted">
                <button
                  type="button"
                  onClick={() => setOpenId(c.id)}
                  className={cn(
                    'group grid min-w-0 flex-1 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 py-2.5 pl-4 pr-2 text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none lg:grid-cols-[minmax(0,2fr)_9rem_minmax(0,1fr)_minmax(0,1.4fr)_5rem]',
                    !c.isActive && 'opacity-60',
                  )}
                >
                  <span className="min-w-0 max-lg:col-span-2">
                    <span className="block truncate text-sm font-medium group-hover:text-primary group-hover:underline">
                      {c.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{contactGroupLabel(c.group)}</span>
                  </span>
                  <span className="text-sm tabular-nums">{c.phone}</span>
                  <span className="text-xs lg:text-sm">
                    {c.facilityId ? (
                      <span
                        className={cn(
                          'inline-flex items-center whitespace-nowrap rounded-full border h-5.5 px-2 text-xs leading-none font-medium',
                          facilityColor(c.facilityId),
                        )}
                      >
                        {facilityName(c.facilityId) ?? '—'}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Tất cả</span>
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground max-lg:hidden">
                    {c.lastLinkOn ? formatDateVN(c.lastLinkOn) : '—'}
                  </span>
                  <span className="text-right text-sm tabular-nums max-lg:hidden">{c.linkCount}</span>
                </button>
                {c.phone && (
                  <a
                    href={`tel:${c.phone}`}
                    aria-label={`Gọi ${c.name}`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/5 text-primary focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none lg:hidden"
                  >
                    <PhoneIcon className="size-5" />
                  </a>
                )}
                <RowActions className="relative z-10 shrink-0 gap-0.5 pr-2 lg:min-w-28 lg:pr-3">
                  {canEdit && <RowEditButton label={`Sửa ${c.name}`} onClick={() => setEditingId(c.id)} />}
                  {canDelete && <RowDeleteButton label={`Xoá ${c.name}`} onClick={() => setDeleting(c)} />}
                </RowActions>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editingId && items.find((c) => c.id === editingId) && (
        <ContactFormDialog
          contact={items.find((c) => c.id === editingId)}
          facilities={facilities}
          open
          onOpenChange={(o) => !o && setEditingId(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá ${deleting?.name ?? ''}?`}
        description="Liên hệ đã gắn vào sự cố, món hàng hay việc định kỳ thì không xoá được; hãy lưu trữ thay vì xoá."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deleteContactAction(deleting.id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá liên hệ')
          setDeleting(null)
          router.refresh()
        }}
      />
      {adding && <ContactFormDialog facilities={facilities} open onOpenChange={setAdding} />}
      {open && (
        <ContactProfileDialog
          contact={open}
          isActive={open.isActive}
          linkCount={open.linkCount}
          facilities={facilities}
          facilityName={facilityName(open.facilityId)}
          canDelete={canDelete}
          open
          onOpenChange={(o) => !o && setOpenId(null)}
        />
      )}
    </div>
  )
}
