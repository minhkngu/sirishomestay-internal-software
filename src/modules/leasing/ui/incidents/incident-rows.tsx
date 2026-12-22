'use client'

import { IncidentContacts } from './incident-contacts'
import { useRouter } from 'next/navigation'
import type { CSSProperties } from 'react'
import { RowActions, RowDeleteButton, RowDoneButton, RowEditButton, RowStartButton } from '@/components/row-actions'
import { HoverTip, IconTipGroup } from '@/components/ui/tooltip'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { roomOrAreaLabel } from '@/domain/location-areas'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { advanceLabel, hasIncidentHandler, useAdvanceIncident } from './receive-incident'
import type { BoardItem } from './incident-board'
import { LocationChip } from './location-chip'

// Chia cột theo bề rộng của chính bảng (không theo màn hình): đủ chỗ mới bày hàng ngang, hẹp thì xếp chồng.
// Cột Tài sản và Người xử lý chỉ hiện khi có dữ liệu, nên mẫu cột ghép theo danh sách đang xem.
const COLUMNS = '@[53rem]:grid-cols-[var(--cols)] @[53rem]:gap-x-2 @[53rem]:px-3'

function columnTemplate(showAsset: boolean, showAssignee: boolean, hasExtraContacts: boolean) {
  return [
    'minmax(0,1.2fr)',
    showAsset && 'minmax(0,1fr)',
    '5rem 3.75rem',
    // Rộng thêm khi có dòng cần chỗ cho nút "+n" bên cạnh chip liên hệ.
    hasExtraContacts ? '7rem' : '5.25rem',
    '5rem',
    showAssignee && '4.25rem',
    '5rem 8.75rem',
  ]
    .filter(Boolean)
    .join(' ')
}

/** Chip vị trí của dòng: nhiều phòng thì hiện phòng đầu kèm "+n" (rê chuột xem đủ), tên dài thì xuống dòng. */
function RoomCell({ label, facilityId }: { label: string; facilityId: string }) {
  const parts = label.split(', ')
  // Cột đã ghi "Phòng" nên bỏ chữ đó trước mã phòng khi phải rút gọn danh sách.
  const first = parts.length > 1 ? parts[0].replace(/^Phòng (?=[A-Z]?\d)/, '') : label
  const chip = (
    <span
      className={cn(
        'inline-block max-w-full rounded-xl border px-2 py-0.5 align-middle text-xs font-semibold break-words',
        facilityColor(facilityId),
      )}
    >
      {first}
    </span>
  )
  if (parts.length === 1) return chip
  return (
    <HoverTip content={<p className="max-w-64 p-2 text-xs text-foreground">{label}</p>}>
      <span tabIndex={0} className="inline-flex max-w-full cursor-default items-center gap-1">
        {chip}
        <span className="shrink-0 text-xs text-muted-foreground">+{parts.length - 1}</span>
      </span>
    </HoverTip>
  )
}

const STATUS_CHIP: Record<string, string> = {
  new: 'border-amber-200 bg-amber-50 text-amber-800',
  in_progress: 'border-sky-200 bg-sky-50 text-sky-800',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}
/** Trên màn hẹp trạng thái chỉ là chữ màu cho gọn. */
const STATUS_TEXT: Record<string, string> = {
  new: 'text-amber-700',
  in_progress: 'text-sky-700',
  done: 'text-emerald-700',
}
const PRIORITY_CHIP: Record<string, string> = {
  high: 'border-rose-200 bg-rose-50 text-rose-700',
  low: 'border-border/80 bg-muted/40 text-muted-foreground',
}
const NEXT: Record<string, ['in_progress' | 'done', typeof RowDoneButton]> = {
  new: ['in_progress', RowStartButton],
  in_progress: ['done', RowDoneButton],
}

/** Danh sách sự cố dạng dòng: mỗi dòng đủ thông tin và thao tác nhanh (xem, sửa, đổi trạng thái); xoá nhanh ngay trên dòng. */
export function IncidentRows({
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
  const { advance, pending, busyId, dialog } = useAdvanceIncident(() => router.refresh())
  const showAssignee = items.some((i) => i.assigneeName)
  const showAsset = items.some((i) => i.assetLabel)
  const hasExtraContacts = items.some((i) => i.contacts.length > 1)
  const columnStyle = { '--cols': columnTemplate(showAsset, showAssignee, hasExtraContacts) } as CSSProperties

  return (
    <IconTipGroup>
      {dialog}
      <div className="@container overflow-hidden rounded-2xl border border-border/80 bg-card">
        <div
          className={cn(
            'hidden gap-3 border-b border-border/70 bg-muted/35 px-4 py-2.5 text-[13px] font-medium text-muted-foreground @[53rem]:grid',
            COLUMNS,
          )}
          style={columnStyle}
        >
          <span>Sự cố</span>
          {showAsset && <span>Tài sản</span>}
          <span>Phòng</span>
          <span>Toà</span>
          <span>Liên hệ</span>
          <span>Trạng thái</span>
          {showAssignee && <span>Người xử lý</span>}
          <span>Ngày báo</span>
          <span className="text-right">Thao tác</span>
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Không có sự cố nào khớp bộ lọc. Đổi bộ lọc hoặc bấm Báo sự cố để thêm mới.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {items.map((i) => {
              const next = NEXT[i.status]
              const NextButton = next?.[1]
              // Sự cố cũ gắn kèm không thuộc cột Tài sản nên vẫn nằm dưới tiêu đề.
              const relatedNote = i.relatedCount > 0 ? `${i.relatedCount} sự cố cũ` : null
              const narrowNote = [i.assetLabel, i.assigneeName, relatedNote].filter(Boolean).join(' · ')
              const status = INCIDENT_STATUS_LABELS[i.status as keyof typeof INCIDENT_STATUS_LABELS] ?? i.status
              // Màn hẹp bỏ năm nếu là năm nay.
              const shortDate = i.reportedOn.endsWith(`/${new Date().getFullYear()}`)
                ? i.reportedOn.slice(0, 5)
                : i.reportedOn
              return (
                <li
                  key={i.id}
                  data-record-href={`/incidents/${i.id}`}
                  aria-label={i.title}
                  className={cn(
                    'relative flex flex-col gap-1.5 px-4 py-2.5 hover:bg-muted/30 @[53rem]:grid @[53rem]:items-center @[53rem]:py-3',
                    COLUMNS,
                  )}
                  style={columnStyle}
                >
                  <div className="min-h-6 min-w-0 pr-20 md:pr-36 @[53rem]:min-h-0 @[53rem]:pr-0">
                    <button
                      type="button"
                      onClick={() => onOpen(i.id)}
                      className="max-w-full text-left text-sm font-medium break-words hover:text-primary hover:underline"
                    >
                      {i.title}
                    </button>
                    {/* Mức "Bình thường" không ghi; chỉ gắn nhãn khi khác thường. */}
                    {i.priority !== 'normal' && (
                      <span
                        className={cn(
                          'ml-1.5 inline-block rounded-full border h-5.5 px-2 text-xs leading-none font-medium whitespace-nowrap',
                          PRIORITY_CHIP[i.priority],
                        )}
                      >
                        {INCIDENT_PRIORITY_LABELS[i.priority as keyof typeof INCIDENT_PRIORITY_LABELS] ?? i.priority}
                      </span>
                    )}
                    {narrowNote && (
                      <p className="mt-0.5 text-xs break-words text-muted-foreground @[53rem]:hidden">{narrowNote}</p>
                    )}
                    {relatedNote && (
                      <p className="mt-0.5 hidden text-xs text-muted-foreground @[53rem]:block">{relatedNote}</p>
                    )}
                  </div>
                  {/* Màn hẹp: vị trí, liên hệ bên trái; trạng thái, ngày báo bên phải trên cùng một dòng. */}
                  <div className="flex flex-wrap items-center gap-1.5 @[53rem]:hidden">
                    <LocationChip
                      facilityId={i.facilityId}
                      facilityName={i.facilityName}
                      roomCode={i.roomCode}
                      area={i.locationArea}
                      places={i.places}
                    />
                    <IncidentContacts items={i.contacts} />
                    <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      <span className={cn('font-semibold', STATUS_TEXT[i.status] ?? STATUS_TEXT.new)}>{status}</span>
                      {' · '}
                      {shortDate}
                    </span>
                  </div>
                  {showAsset && (
                    <span className="hidden min-w-0 text-xs break-words text-muted-foreground @[53rem]:block">
                      {i.assetLabel || '—'}
                    </span>
                  )}
                  <span className="hidden min-w-0 @[53rem]:block">
                    <RoomCell
                      label={
                        i.places && i.places.length > 1
                          ? i.places.map((p) => p.label).join(', ')
                          : (i.roomCode ?? roomOrAreaLabel(null, i.locationArea))
                      }
                      facilityId={i.facilityId}
                    />
                  </span>
                  <span className="hidden truncate text-sm text-muted-foreground @[53rem]:block">{i.facilityName}</span>
                  <span className="hidden min-w-0 @[53rem]:block">
                    {i.contacts.length > 0 ? (
                      <IncidentContacts items={i.contacts} max={1} />
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'hidden w-fit whitespace-nowrap rounded-full border h-5.5 px-2 text-xs leading-none font-medium @[53rem]:inline-block',
                      STATUS_CHIP[i.status] ?? STATUS_CHIP.new,
                    )}
                  >
                    {status}
                  </span>
                  {showAssignee && (
                    <span className="hidden truncate text-sm text-muted-foreground @[53rem]:block">
                      {i.assigneeName ?? 'Chưa giao'}
                    </span>
                  )}
                  <span className="hidden text-sm tabular-nums text-muted-foreground @[53rem]:block">
                    {i.reportedOn}
                  </span>
                  <RowActions className="absolute top-1.5 right-2 gap-0.5 @[53rem]:static @[53rem]:justify-end">
                    {editableIds.includes(i.id) && i.status === 'new' && (
                      <RowDoneButton
                        label={busyId === i.id ? 'Đang lưu…' : 'Hoàn tất'}
                        onClick={() => advance(i.id, 'done')}
                        disabled={pending}
                      />
                    )}
                    {editableIds.includes(i.id) && next && NextButton && (
                      <NextButton
                        label={advanceLabel(i.status, hasIncidentHandler(i), busyId === i.id)}
                        onClick={() => advance(i.id, next[0])}
                        disabled={pending}
                      />
                    )}
                    {editableIds.includes(i.id) && (
                      <RowEditButton label={`Sửa ${i.title}`} onClick={() => onOpen(i.id, true)} />
                    )}
                    {onDelete && deletableIds.includes(i.id) && (
                      <RowDeleteButton label={`Xoá ${i.title}`} onClick={() => onDelete(i.id, i.title)} />
                    )}
                  </RowActions>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </IconTipGroup>
  )
}
