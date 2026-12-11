'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { WarningCircleIcon } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatTimeVN, todayVN, VN_TIME_ZONE } from '@/domain/dates'
import { clockInAction, clockOutAction } from '../server/checkin/actions'
import type { ClockView } from '../domain/checkin'
import { ShiftChoices } from './shift-choices'

type Point = { lat: number; lng: number; accuracy: number }

/** Lỗi hiện cho nhân viên: dòng chính và gợi ý cách xử lý. */
type ClockError = { title: string; hint?: string }

class GeoError extends Error {
  constructor(public detail: ClockError) {
    super(detail.title)
  }
}

const GEO_ERRORS: Record<number, ClockError> = {
  1: {
    title: 'Chưa bật quyền vị trí',
    hint: 'Cho phép truy cập vị trí cho trình duyệt hoặc Telegram, rồi bấm lại.',
  },
  2: { title: 'Chưa xác định được vị trí', hint: 'Hãy bật GPS và thử lại.' },
  3: { title: 'Lấy vị trí quá lâu', hint: 'Hãy ra chỗ thoáng hơn và thử lại.' },
}

/** Lấy vị trí hiện tại; luôn đo mới, không dùng vị trí cũ. */
function currentPoint(): Promise<Point> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new GeoError({ title: 'Thiết bị không hỗ trợ lấy vị trí' }))
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(new GeoError(GEO_ERRORS[err.code] ?? { title: 'Không lấy được vị trí' })),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  })
}

const hourMinute = (at: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at))
/** Chỉ hiện giờ khi cùng ngày với mốc so sánh; khác ngày (ca qua đêm) thì kèm ngày. */
const timeOf = (at: string, ref: string) =>
  todayVN(new Date(at)) === todayVN(new Date(ref)) ? hourMinute(at) : formatTimeVN(at)
const range = (shift: { startsAt: string; endsAt: string }) =>
  `${hourMinute(shift.startsAt)} – ${hourMinute(shift.endsAt)}${
    todayVN(new Date(shift.startsAt)) === todayVN(new Date(shift.endsAt)) ? '' : ' hôm sau'
  }`

/** Thẻ Vào ca, Ra ca ở đầu Lịch & chấm công của tôi. */
export function ClockCard({ clock }: { clock: ClockView }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<ClockError | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const options = clock.options ?? []
  const openOptions = options.filter((o) => o.availability === 'open')
  const current = openOptions.find((o) => o.id === picked) ?? openOptions.find((o) => o.id === clock.selected)

  const punch = (kind: 'in' | 'out') =>
    start(async () => {
      try {
        const point = await currentPoint()
        const result = await (kind === 'in'
          ? clockInAction(!current ? point : { ...point, [current.assigned ? 'shiftId' : 'templateId']: current.id })
          : clockOutAction(point))
        if (!result.ok) return setError({ title: result.error })
        setError(null)
        toast.success(kind === 'in' ? 'Đã ghi giờ vào ca' : 'Đã ghi giờ ra ca')
        router.refresh()
      } catch (e) {
        setError(e instanceof GeoError ? e.detail : { title: 'Không lấy được vị trí' })
      }
    })
  if (clock.kind === 'no_profile') return null
  const { shift } = clock
  const hint =
    current && !current.assigned && options.some((o) => o.assigned)
      ? 'Khác ca được phân: nếu trùng giờ, ca được phân sẽ bị thay.'
      : openOptions.length
        ? 'Vào ca rồi thì chỉ quản trị viên sửa được ca.'
        : options.length
          ? 'Chưa tới giờ chấm công của ca nào.'
          : 'Chưa có ca để chấm công. Hãy báo quản trị viên xếp ca.'
  const alert = error && (
    <div
      role="alert"
      className={`flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm transition-opacity ${pending ? 'opacity-50' : ''}`}
    >
      <WarningCircleIcon weight="fill" className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="space-y-0.5">
        <p className="font-medium text-destructive">{error.title}</p>
        {error.hint && <p className="text-muted-foreground">{error.hint}</p>}
      </div>
    </div>
  )
  return (
    <section aria-label="Chấm công" className="max-w-md space-y-2 rounded-2xl border border-border/70 bg-card p-3">
      {(clock.kind === 'ready' || clock.kind === 'no_shift') && (
        <>
          {!!options.length && (
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <ShiftChoices
                  items={options.map((o) => ({
                    value: o.id,
                    name: o.name,
                    start: hourMinute(o.startsAt),
                    end: hourMinute(o.endsAt),
                    assigned: o.assigned,
                    blocked:
                      o.availability === 'early'
                        ? `Mở lúc ${timeOf(o.opensAt, o.startsAt)}`
                        : o.availability === 'late'
                          ? 'Hết giờ chấm'
                          : undefined,
                  }))}
                  value={current?.id ?? null}
                  onChange={setPicked}
                  disabled={pending}
                />
              </div>
              <Button
                className="h-11 shrink-0 px-5"
                aria-busy={pending}
                disabled={pending || !current}
                onClick={() => punch('in')}
              >
                Vào ca
              </Button>
            </div>
          )}
          <p className="px-1 text-xs text-muted-foreground">{hint}</p>
          {alert}
        </>
      )}
      {clock.kind === 'working' && clock.since && (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 px-1">
              <h2 className="font-semibold">{shift ? `Đang trong ca ${range(shift)}` : 'Đang làm, chưa có ca'}</h2>
              <p className="text-sm text-muted-foreground">
                Đã vào ca lúc {timeOf(clock.since, shift ? shift.startsAt : clock.since)}.
                {!shift && ' Quản trị viên sẽ xếp ca sau.'}
              </p>
            </div>
            <Button className="h-11 shrink-0 px-5" aria-busy={pending} disabled={pending} onClick={() => punch('out')}>
              Ra ca
            </Button>
          </div>
          {alert}
        </>
      )}
      {clock.kind === 'done' && shift && clock.start && clock.end && (
        <div>
          <h2 className="font-semibold">Đã chấm công ca {range(shift)}</h2>
          <p className="text-sm text-muted-foreground">
            Vào {timeOf(clock.start, shift.startsAt)}, ra {timeOf(clock.end, shift.startsAt)}.
          </p>
        </div>
      )}
    </section>
  )
}
