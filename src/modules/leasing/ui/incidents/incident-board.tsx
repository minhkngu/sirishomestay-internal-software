'use client'

import { RowDeleteButton, RowEditButton, RowPrimaryButton } from '@/components/row-actions'
import { IncidentContacts } from './incident-contacts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { LinkSimpleIcon as Link2 } from '@phosphor-icons/react/ssr'
import { TelegramShareButton } from '@/components/telegram/telegram-share-button'
import { IconTipGroup } from '@/components/ui/tooltip'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { cn } from '@/lib/utils'
import { LocationChip } from './location-chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAdvanceIncident } from './receive-incident'

export type BoardItem = {
  id: string
  title: string
  priority: string
  status: string
  place: string
  /** Toà và phòng tách riêng để thẻ nhấn mạnh vị trí. */
  facilityId: string
  facilityName: string
  roomCode: string | null
  locationArea?: string
  roomId?: string | null
  assigneeName: string | null
  /** Tài sản liên quan, nếu có. */
  assetLabel: string | null
  /** Ngày báo, đã định dạng. */
  reportedOn: string
  /** Số sự cố cũ đã gắn để tham khảo. */
  relatedCount: number
  /** Sự cố cũ gắn kèm (đã có tiêu đề, trạng thái) để mở ngay không cần tải. */
  related: { id: string; title: string; status: string }[]
  /** Thợ, nhà cung cấp đã gắn. */
  contacts: { id: string; name: string; phone: string }[]
}

const COLS = [
  ['new', INCIDENT_STATUS_LABELS.new, 'bg-amber-500'],
  ['in_progress', INCIDENT_STATUS_LABELS.in_progress, 'bg-sky-500'],
  ['done', INCIDENT_STATUS_LABELS.done, 'bg-primary'],
] as const

const NEXT: Record<string, ['in_progress' | 'done', string]> = {
  new: ['in_progress', 'Nhận xử lý'],
  in_progress: ['done', 'Hoàn tất'],
}

const PRIORITY_CONFIG: Record<string, { label: string; badge: string }> = {
  high: { label: INCIDENT_PRIORITY_LABELS.high, badge: 'border-rose-200/80 bg-rose-50 text-rose-700' },
  normal: { label: INCIDENT_PRIORITY_LABELS.normal, badge: 'border-border/80 bg-muted/60 text-muted-foreground' },
  low: { label: INCIDENT_PRIORITY_LABELS.low, badge: 'border-border/80 bg-muted/40 text-muted-foreground' },
}

export function IncidentBoard({
  items,
  onOpen,
  deletableIds = [],
  editableIds = [],
  onDelete,
}: {
  items: BoardItem[]
  onOpen: (id: string, edit?: boolean, title?: string) => void
  deletableIds?: string[]
  editableIds?: string[]
  onDelete?: (id: string, title: string) => void
}) {
  const router = useRouter()
  const { advance, pending, dialog } = useAdvanceIncident(() => router.refresh())

  return (
    <IconTipGroup>
      {dialog}
      <div className="grid gap-4 md:grid-cols-3 md:items-start">
        {COLS.map(([status, label, dotClass]) => {
          const colItems = items.filter((i) => i.status === status)
          const compact = status === 'done'
          return (
            <section key={status} className="rounded-2xl border border-border/70 bg-muted/40">
              <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className={cn('size-2 rounded-full', dotClass)} aria-hidden="true" />
                  <h2 className="text-[13px] font-semibold text-foreground">{label}</h2>
                </div>
                <span className="rounded-full border border-border/70 bg-card px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                  {colItems.length}
                </span>
              </div>

              {/* Mỗi cột tự cuộn, tiêu đề cột luôn thấy; cột Xong gọn hơn vì chỉ để tra cứu. */}
              <div className="max-h-[calc(100dvh-17rem)] min-h-24 space-y-2 overflow-y-auto px-3 pb-3 md:max-h-[calc(100dvh-15rem)]">
                {colItems.map((i) => {
                  const high = i.priority === 'high'
                  const prio = PRIORITY_CONFIG[i.priority]
                  const meta = [i.assetLabel, i.assigneeName].filter(Boolean).join(' · ')
                  const canEdit = editableIds.includes(i.id)
                  const next = canEdit ? NEXT[i.status] : undefined
                  return (
                    <div
                      key={i.id}
                      className={cn(
                        'group/card relative overflow-hidden rounded-xl border border-border/80 bg-card transition-colors hover:border-border',
                        compact ? 'space-y-1.5 px-3.5 py-2.5' : 'space-y-2.5 p-3.5',
                      )}
                    >
                      {/* Sự cố gấp có vạch đỏ bên trái để quét mắt thấy ngay. */}
                      {high && <span className="absolute inset-y-0 left-0 w-1 bg-rose-500" aria-hidden="true" />}
                      <div className="flex items-start gap-1.5">
                        <button
                          type="button"
                          className={cn(
                            'min-w-0 flex-1 text-left font-semibold leading-snug text-foreground hover:text-primary hover:underline',
                            compact ? 'truncate text-[13px]' : 'text-sm',
                          )}
                          onClick={() => onOpen(i.id)}
                        >
                          {i.title}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/card:opacity-100 [@media(hover:hover)]:group-hover/card:opacity-100">
                          {canEdit && <RowEditButton label={`Sửa ${i.title}`} onClick={() => onOpen(i.id, true)} />}
                          {onDelete && deletableIds.includes(i.id) && (
                            <RowDeleteButton label={`Xoá ${i.title}`} onClick={() => onDelete(i.id, i.title)} />
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <LocationChip
                          facilityId={i.facilityId}
                          facilityName={i.facilityName}
                          roomCode={i.roomCode}
                          area={i.locationArea}
                        />
                        {prio && i.priority !== 'normal' && (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
                              prio.badge,
                            )}
                          >
                            {prio.label}
                          </span>
                        )}
                        {compact && (
                          <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                            {i.reportedOn}
                          </span>
                        )}
                      </div>

                      {!compact && (
                        <>
                          {(meta || i.contacts.length > 0) && (
                            <div className="space-y-1.5">
                              {meta && <p className="truncate text-xs text-muted-foreground">{meta}</p>}
                              <IncidentContacts items={i.contacts} />
                            </div>
                          )}
                          <div className="flex min-h-8 items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                {i.reportedOn}
                              </span>
                              {i.related.length > 0 && <RelatedBadge items={i.related} onOpen={onOpen} />}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <TelegramShareButton kind="incident" id={i.id} fallbackQuery={`sc ${i.title}`} />
                              {next && (
                                <RowPrimaryButton disabled={pending} onClick={() => advance(i.id, next[0])}>
                                  {next[1]}
                                </RowPrimaryButton>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                      {compact && i.related.length > 0 && <RelatedBadge items={i.related} onOpen={onOpen} />}
                    </div>
                  )
                })}

                {colItems.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border/70 bg-card/50 p-6 text-center text-xs text-muted-foreground">
                    Chưa có sự cố
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </IconTipGroup>
  )
}

type RelatedItem = { id: string; title: string; status: string }

/**
 * "n sự cố cũ" trên thẻ. Chỉ một sự cố thì bấm mở thẳng cửa sổ của nó; nhiều hơn thì ra danh sách có sẵn ngay
 * (tiêu đề đã tải cùng bảng), bấm một dòng mở cửa sổ sự cố đó với tiêu đề hiện liền.
 */
function RelatedBadge({
  items,
  onOpen,
}: {
  items: RelatedItem[]
  onOpen: (id: string, edit?: boolean, title?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const triggerClass =
    'inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs text-muted-foreground underline-offset-2 hover:bg-muted/60 hover:text-foreground hover:underline'

  if (items.length === 1)
    return (
      <button type="button" className={triggerClass} onClick={() => onOpen(items[0].id, false, items[0].title)}>
        <Link2 className="size-3" />1 sự cố cũ
      </button>
    )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" className={triggerClass} />}>
        <Link2 className="size-3" />
        {items.length} sự cố cũ
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-72 gap-1 p-1.5">
        {items.map((l) => (
          <button
            key={l.id}
            type="button"
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60"
            onClick={() => {
              setOpen(false)
              onOpen(l.id, false, l.title)
            }}
          >
            <span className="min-w-0 flex-1 truncate font-medium">{l.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {INCIDENT_STATUS_LABELS[l.status as keyof typeof INCIDENT_STATUS_LABELS] ?? l.status}
            </span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
