'use client'

import { ClockCounterClockwiseIcon as History } from '@phosphor-icons/react/ssr'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { VN_TIME_ZONE } from '@/domain/dates'
import { cn } from '@/lib/utils'
import { listRecordAuditHistoryAction } from '../actions'
import type { RecordAuditHistoryItem } from '../server/audit'

const UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i

const ACTION_LABELS: Record<RecordAuditHistoryItem['action'], { label: string; cls: string }> = {
  create: { label: 'Tạo mới', cls: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20' },
  update: { label: 'Cập nhật', cls: 'bg-sky-500/10 text-sky-700 border-sky-500/20' },
  delete: { label: 'Xoá', cls: 'bg-rose-500/10 text-rose-700 border-rose-500/20' },
  import: { label: 'Nhập dữ liệu', cls: 'bg-amber-500/10 text-amber-700 border-amber-500/20' },
}

const fmtDateTime = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))

function extractRecordId(el: HTMLElement): string | null {
  const direct = el.getAttribute('data-record-id')?.trim()
  if (direct && UUID_RE.test(direct)) return direct.match(UUID_RE)![1]
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const m = a.getAttribute('href')?.match(UUID_RE)
    if (m) return m[1]
  }
  return null
}

export function RecordAuditHistory() {
  const pathname = usePathname()
  const [target, setTarget] = useState<{ path: string; id: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<RecordAuditHistoryItem[]>([])

  const activeTarget = target?.path === pathname ? target : null
  const isExcludedPath = pathname === '/'

  useEffect(() => {
    document.documentElement.dataset.rowHistory = isExcludedPath ? 'off' : 'on'
  }, [isExcludedPath])

  useEffect(() => {
    const onOpen = (e: Event) => {
      const el = (e as CustomEvent<{ el?: HTMLElement }>).detail?.el
      if (!el) return
      const id = extractRecordId(el)
      if (!id) return
      setTarget({ path: pathname, id })
      setItems([])
      setError('')
      setLoading(true)
      void listRecordAuditHistoryAction(id, pathname).then((r) => {
        setLoading(false)
        if (!r.ok) {
          setError(r.error)
          return
        }
        setItems(r.data)
      })
    }
    window.addEventListener('siris:record-history', onOpen)
    return () => window.removeEventListener('siris:record-history', onOpen)
  }, [pathname])

  return (
    <FormDialog
      open={!!activeTarget}
      onOpenChange={(o) => !o && setTarget(null)}
      title="Lịch sử chỉnh sửa"
      description="Theo dõi ai đã tạo hoặc thay đổi dòng dữ liệu này."
      size="md"
    >
      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <History className="size-4 animate-spin" />
          Đang tải lịch sử chỉnh sửa…
        </div>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Chưa có lịch sử chỉnh sửa được ghi nhận cho mục này.
        </p>
      ) : (
        <ol className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          {items.map((item) => {
            const badge = ACTION_LABELS[item.action] ?? ACTION_LABELS.update
            return (
              <li key={item.id} className="rounded-xl border border-border/70 bg-muted/20 p-3 text-sm space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center whitespace-nowrap rounded-full border h-5.5 px-2 text-xs leading-none font-medium',
                        badge.cls,
                      )}
                    >
                      {badge.label}
                    </span>
                    <span className="font-medium text-foreground">{item.actorName}</span>
                  </div>
                  <span className="text-xs tabular-nums text-muted-foreground">{fmtDateTime(item.createdAt)}</span>
                </div>
                <p className="text-xs text-muted-foreground">{item.summary}</p>
                {item.changes.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-border/60 bg-background px-2.5 py-2 text-xs">
                    {item.changes.map((c, idx) => (
                      <div key={idx} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <span className="font-medium text-foreground/85">{c.field}:</span>
                        {item.action === 'create' ? (
                          <span className="text-emerald-700">{c.after}</span>
                        ) : (
                          <>
                            <span className="text-muted-foreground line-through">{c.before}</span>
                            <span className="text-muted-foreground">→</span>
                            <span className="font-medium text-foreground">{c.after}</span>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </FormDialog>
  )
}
