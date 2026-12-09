'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { WarningCircleIcon } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatTimeVN, todayVN, VN_TIME_ZONE } from '@/domain/dates'
import { clockInAction, clockOutAction } from '../server/checkin/actions'
import type { ClockView } from '../domain/checkin'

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
  `${hourMinute(shift.startsAt)} – ${timeOf(shift.endsAt, shift.startsAt)}`

/** Thẻ Vào ca, Ra ca ở đầu Lịch & chấm công của tôi. */
export function ClockCard({ clock }: { clock: ClockView }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<ClockError | null>(null)
  const [templateId, setTemplateId] = useState<string | null>(null)

  const punch = (kind: 'in' | 'out') =>
    start(async () => {
      try {
        const point = await currentPoint()
        const result = await (kind === 'in'
          ? clockInAction(templateId ? { ...point, templateId } : point)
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
    <section aria-label="Chấm công" className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
      {clock.kind === 'ready' && shift && (
        <>
          <div>
            <h2 className="font-semibold">Ca {range(shift)}</h2>
            <p className="text-sm text-muted-foreground">
              Bấm Vào ca khi đã đến cơ sở. Giờ vào lấy theo thời điểm bấm.
            </p>
          </div>
          {alert}
          <Button
            className="h-12 w-full text-base sm:w-auto sm:min-w-40 sm:px-8"
            aria-busy={pending}
            disabled={pending}
            onClick={() => punch('in')}
          >
            Vào ca
          </Button>
        </>
      )}
      {clock.kind === 'working' && clock.since && (
        <>
          <div>
            <h2 className="font-semibold">{shift ? `Đang trong ca ${range(shift)}` : 'Đang làm, chưa có ca'}</h2>
            <p className="text-sm text-muted-foreground">
              Đã vào ca lúc {timeOf(clock.since, shift ? shift.startsAt : clock.since)}.
              {!shift && ' Quản trị viên sẽ xếp ca sau.'}
            </p>
          </div>
          {alert}
          <Button
            className="h-12 w-full text-base sm:w-auto sm:min-w-40 sm:px-8"
            aria-busy={pending}
            disabled={pending}
            onClick={() => punch('out')}
          >
            Ra ca
          </Button>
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
      {clock.kind === 'no_shift' && (
        <>
          <div>
            <h2 className="font-semibold">
              {clock.options?.length ? 'Chọn ca bạn đang làm' : 'Chưa có ca để chấm công'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {clock.options?.length
                ? 'Sau khi vào ca, chỉ quản trị viên mới sửa được ca.'
                : 'Hiện chưa có ca nào trong khung giờ chấm công. Hãy báo quản trị viên xếp ca.'}
            </p>
          </div>
          {!!clock.options?.length && (
            <div role="group" aria-label="Chọn ca" className="grid grid-cols-2 gap-2">
              {clock.options.map((option) => {
                const selected = templateId === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={pending}
                    onClick={() => setTemplateId(option.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted/60'
                    }`}
                  >
                    <span className="block font-medium text-foreground">{option.name}</span>
                    <span className="block tabular-nums">
                      {hourMinute(option.startsAt)} – {hourMinute(option.endsAt)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {alert}
          {!!clock.options?.length && (
            <Button
              className="h-12 w-full text-base sm:w-auto sm:min-w-40 sm:px-8"
              aria-busy={pending}
              disabled={pending || !templateId}
              onClick={() => punch('in')}
            >
              Vào ca
            </Button>
          )}
        </>
      )}
    </section>
  )
}
