'use client'

import Link from 'next/link'
import { useOptimistic, useState, useTransition } from 'react'
import { CheckIcon as Check } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { saveCorrectionApproversAction } from '../server/corrections/actions'

export type CorrectionApprover = {
  id: string
  name: string
  isAdmin: boolean
  telegramLinked: boolean
  /** Được chọn nhận tin duyệt. */
  selected: boolean
  /** Đang duyệt được thật (người được chọn, hoặc mọi người có quyền khi chưa chọn ai). */
  active: boolean
}

/** Chọn ai duyệt được yêu cầu sửa chấm công và nhận tin riêng trên Telegram; bấm tên để bật hoặc tắt. */
export function CorrectionApprovers({ approvers }: { approvers: CorrectionApprover[] }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // Đổi ngay trên màn hình khi bấm; lưu lỗi thì tự trở về danh sách đã lưu.
  const [chosen, setChosen] = useOptimistic(approvers.filter((a) => a.selected).map((a) => a.id))
  const everyone = chosen.length === 0
  const activeCount = everyone ? approvers.length : chosen.length

  const toggle = (id: string) =>
    start(async () => {
      setError(null)
      const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]
      setChosen(next)
      const r = await saveCorrectionApproversAction({ userIds: next })
      if (!r.ok) {
        setError(r.error)
        toast.error(r.error)
      }
    })

  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">Người nhận tin duyệt sửa chấm công</h2>
        <span className="text-xs text-muted-foreground">
          {everyone ? `Mọi người có quyền Chấm công (${activeCount})` : `${activeCount} người đang duyệt được`}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Bấm tên để chọn người nhận tin Telegram riêng khi có yêu cầu. Chưa chọn ai thì mọi người có quyền Duyệt sửa chấm
        công đều nhận tin. Người đủ quyền nhưng không được chọn vẫn duyệt được trong ứng dụng. Đổi quyền ở{' '}
        <Link prefetch={false} href="/users" className="underline">
          Người dùng
        </Link>
        .
      </p>
      {approvers.length ? (
        // div thay vì ul.divide-y: danh sách đó bị script chung gắn thêm nút ⋯.
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Người duyệt sửa chấm công">
          {approvers.map((a) => {
            const body = (
              <>
                <span className="font-medium">{a.name}</span>
                <span className="text-xs text-muted-foreground">{a.isAdmin ? 'Quản trị' : 'Chấm công'}</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs ${a.telegramLinked ? 'text-primary' : 'text-muted-foreground'}`}
                >
                  <span
                    className={`size-1.5 rounded-full ${a.telegramLinked ? 'bg-primary' : 'bg-muted-foreground/40'}`}
                  />
                  {a.telegramLinked ? 'Telegram' : 'Chưa liên kết'}
                </span>
              </>
            )
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={chosen.includes(a.id)}
                disabled={pending}
                onClick={() => toggle(a.id)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60',
                  chosen.includes(a.id)
                    ? 'border-primary bg-primary/10'
                    : everyone
                      ? 'border-dashed bg-background hover:bg-muted/50'
                      : 'bg-background text-muted-foreground hover:bg-muted/50',
                )}
              >
                {chosen.includes(a.id) && <Check className="size-3.5 text-primary" />}
                {body}
              </button>
            )
          })}
        </div>
      ) : (
        <p className="mt-3 text-sm text-destructive">
          Chưa có ai duyệt được. Hãy cấp quyền Chấm công cho ít nhất một người.
        </p>
      )}
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </section>
  )
}
