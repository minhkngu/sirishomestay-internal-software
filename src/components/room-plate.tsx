import { cn } from '@/lib/utils'

const TONES = {
  danger: 'border-red-300 bg-red-50 text-red-900',
  plain: 'border-border bg-muted/50 text-foreground',
  stay: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  ending: 'border-amber-400 bg-amber-50 text-amber-900',
  deposit: 'border-sky-300 bg-sky-50 text-sky-900',
  none: 'border-dashed border-input bg-muted/50 text-muted-foreground',
}

export type RoomPlateTone = keyof typeof TONES

/** Biển phòng đầu mỗi dòng: số phòng to, toà nhỏ bên dưới, cùng màu với ô ở trang Phòng. */
export function RoomPlate({
  code,
  place,
  tone = 'stay',
  more = 0,
  className,
}: {
  code?: string | null
  place?: string | null
  tone?: RoomPlateTone
  /** Số phòng khác ngoài phòng đang hiện. */
  more?: number
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex w-14 shrink-0 flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center',
        TONES[tone],
        className,
      )}
    >
      {/* Chữ dài (Chung, Studio A) thu nhỏ để không gãy giữa từ. */}
      <span
        className={cn(
          'leading-5 font-bold break-all tabular-nums',
          (code?.length ?? 0) > 4 ? 'text-[13px]' : 'text-base',
        )}
      >
        {code || '—'}
      </span>
      {place && <span className="line-clamp-2 text-[10px] leading-tight opacity-80">{place}</span>}
      {more > 0 && <span className="text-[10px] leading-tight font-semibold">+{more} phòng</span>}
    </span>
  )
}
