import { MapPin } from 'lucide-react'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'

/** Vị trí sự cố gọn một chip nhỏ, màu theo toà (cùng một kiểu trên thẻ và dòng). */
export function LocationChip({
  facilityId,
  facilityName,
  roomCode,
}: {
  facilityId: string
  facilityName: string
  roomCode: string | null
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-4 font-medium',
        facilityColor(facilityId),
      )}
    >
      <MapPin className="size-3 shrink-0" />
      <span className="font-semibold">{roomCode ? `Phòng ${roomCode}` : 'Khu chung'}</span>
      <span className="truncate opacity-80">· {facilityName}</span>
    </span>
  )
}
