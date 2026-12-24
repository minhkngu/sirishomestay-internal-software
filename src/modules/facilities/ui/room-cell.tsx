import Link from 'next/link'
import { HoverTip } from '@/components/ui/tooltip'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { hasTenant } from '../domain/room-occupancy'
import { ROOM_STATUS_LABELS, type RoomStatus } from '@/domain/room-status'
import { cn } from '@/lib/utils'
import { RoomQuickActions, type RoomManage } from './room-quick-actions'

export type CellRoom = {
  id: string
  code: string
  status: RoomStatus
  tenantName?: string | null
  monthlyRent?: number | null
  depositBalance?: number | null
  leaseEndDate?: string | null
  isActive?: boolean
  roomType?: string | null
  areaM2?: string | null
  beds?: number | null
  capacity?: number | null
  listPrice?: number | null
  /** Có thì (chỉ admin) hiện menu ⋯ sửa nhanh, ngừng, xoá ngay trên ô. */
  manage?: RoomManage
}

/** Có khách = xanh lá, đã cọc = xanh dương, trống = xám. Phòng sắp trả vẫn xanh lá nhưng viền cảnh báo; phòng ngừng sử dụng viền đứt, mờ. */
function tone(status: RoomStatus, isActive: boolean): string {
  if (!isActive) return 'border-dashed border-border bg-muted/30 text-muted-foreground opacity-60'
  if (status === 'deposited') return 'border-sky-300 bg-sky-50 text-sky-900'
  if (!hasTenant(status)) return 'border-border bg-muted/60 text-muted-foreground'
  return status === 'ending_soon'
    ? 'border-amber-400 bg-emerald-50 text-emerald-900 ring-1 ring-amber-300'
    : 'border-emerald-300 bg-emerald-50 text-emerald-900'
}

/** Ô phòng: bấm để vào chi tiết; rê chuột (hoặc focus) để xem thông tin cơ bản, phòng có khách thêm giá thuê, cọc, hạn. */
export function RoomCell({ room }: { room: CellRoom }) {
  const status = room.isActive === false ? 'Ngừng sử dụng' : ROOM_STATUS_LABELS[room.status]
  const details: [string, string][] = []
  if (room.roomType) details.push(['Loại phòng', room.roomType])
  if (room.areaM2) details.push(['Diện tích', `${room.areaM2} m²`])
  if (room.beds != null) details.push(['Số giường', String(room.beds)])
  if (room.capacity != null) details.push(['Sức chứa', `${room.capacity} người`])
  if (room.listPrice != null) details.push(['Giá niêm yết', formatVND(room.listPrice)])
  if (hasTenant(room.status)) {
    if (room.tenantName) details.push(['Khách', room.tenantName])
    if (room.monthlyRent != null) details.push(['Giá thuê', formatVND(room.monthlyRent)])
    if (room.depositBalance != null) details.push(['Đã cọc', formatVND(room.depositBalance)])
    if (room.leaseEndDate) details.push(['Hết hạn', formatDateVN(room.leaseEndDate)])
  }
  const quiet = room.isActive !== false && room.status === 'occupied'
  const short = room.isActive !== false && room.status === 'occupied_with_next' ? 'Có cọc chờ' : status
  return (
    <div className="group relative">
      <HoverTip
        content={
          <div role="tooltip" className="space-y-1.5 px-1.5 py-1">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-sm font-semibold">{room.code}</span>
              <span className="text-muted-foreground">{status}</span>
            </div>
            {details.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border/60 pt-1.5">
                {details.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        }
      >
        <Link
          prefetch={false}
          href={`/rooms/${room.id}`}
          className={cn(
            'flex h-full min-h-[4.25rem] flex-col rounded-lg border p-1.5 text-sm transition-[border-color,box-shadow] hover:border-primary hover:ring-2 hover:ring-primary/20 md:p-2',
            tone(room.status, room.isActive ?? true),
          )}
        >
          <div className="text-base leading-5 font-bold break-words tabular-nums">
            {/* Chừa chỗ cho nút ⋯ ở dòng đầu; tên dài xuống dòng thay vì bị cắt. */}
            {room.manage && <span aria-hidden className="float-right h-5 w-4" />}
            {room.code}
          </div>
          {/* Đang ở là chuyện thường: màu đã nói đủ, chỉ ghi chữ cho phòng cần để ý. */}
          <div className={cn('truncate text-[11px] font-semibold', quiet && 'sr-only')}>{short}</div>
          {room.tenantName && (
            <div className="mt-0.5 line-clamp-2 text-[11px] leading-tight break-words opacity-80">
              {room.tenantName}
            </div>
          )}
        </Link>
      </HoverTip>
      {room.manage && (
        <RoomQuickActions id={room.id} code={room.code} isActive={room.isActive ?? true} manage={room.manage} />
      )}
    </div>
  )
}
