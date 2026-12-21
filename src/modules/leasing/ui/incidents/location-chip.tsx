import { CheckIcon as Check, MapPinIcon as MapPin } from '@phosphor-icons/react/ssr'
import { roomOrAreaLabel } from '@/domain/location-areas'
import { facilityColor } from '@/lib/facility-color'
import { HoverTip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** Vị trí sự cố gọn một chip nhỏ, màu theo toà (cùng một kiểu trên thẻ và dòng). */
export function LocationChip({
  facilityId,
  facilityName,
  roomCode,
  area,
  places,
}: {
  facilityId: string
  facilityName: string
  roomCode: string | null
  area?: string
  /** Nhiều vị trí trong toà: chip hiện vị trí đầu, số vị trí còn lại và tiến độ xong. */
  places?: { label: string; done: boolean }[]
}) {
  const many = places && places.length > 1 ? places : null
  const chip = (
    <span
      tabIndex={many ? 0 : undefined}
      className={cn(
        'inline-flex max-w-full shrink-0 items-start gap-1 rounded-full border px-2 py-0.5 text-xs leading-4 font-medium',
        facilityColor(facilityId),
      )}
    >
      <MapPin className="mt-0.5 size-3 shrink-0 opacity-75" />
      <span className="font-semibold whitespace-nowrap">
        {many ? `${many[0].label} +${many.length - 1}` : (places?.[0]?.label ?? roomOrAreaLabel(roomCode, area))}
      </span>
      {many && (
        <span className="whitespace-nowrap opacity-80">
          {many.filter((p) => p.done).length}/{many.length} xong
        </span>
      )}
      <span className="truncate opacity-80">· {facilityName}</span>
    </span>
  )
  if (!many) return chip
  // Rê chuột là thấy đủ các vị trí và vị trí nào đã xong.
  return (
    <HoverTip
      content={
        <ul className="grid max-h-64 min-w-44 gap-0.5 overflow-y-auto p-1 text-[13px]">
          {many.map((p, index) => (
            <li key={index} className="flex items-center gap-2 rounded-md px-1.5 py-1">
              <span
                className={cn(
                  'flex size-4 shrink-0 items-center justify-center rounded-[5px] border',
                  p.done ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                )}
              >
                {p.done && <Check className="size-3" weight="bold" />}
              </span>
              <span className={cn(p.done && 'text-muted-foreground line-through')}>{p.label}</span>
            </li>
          ))}
        </ul>
      }
    >
      {chip}
    </HoverTip>
  )
}
