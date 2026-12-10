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

const CLOCK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor" class="size-4" aria-hidden="true"><path d="M136,80v43.47l36.12,21.67a8,8,0,0,1-8.24,13.72l-40-24A8,8,0,0,1,120,128V80a8,8,0,0,1,16,0Zm-8-48A95.44,95.44,0,0,0,60.08,60.15C52.81,67.51,46.35,74.59,40,82V64a8,8,0,0,0-16,0v40a8,8,0,0,0,8,8H72a8,8,0,0,0,0-16H49c7.15-8.42,14.27-16.35,22.39-24.57a80,80,0,1,1,1.66,114.75,8,8,0,1,0-11,11.64A96,96,0,1,0,128,32Z"/></svg>'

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

function createAutoHistoryButton(): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.setAttribute('data-row-history', 'auto')
  btn.setAttribute('aria-label', 'Lịch sử chỉnh sửa')
  btn.title = 'Lịch sử chỉnh sửa'
  btn.className =
    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
  btn.innerHTML = CLOCK_SVG
  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    const el = btn.closest('tr, li') as HTMLElement | null
    if (el) window.dispatchEvent(new CustomEvent('siris:record-history', { detail: { el } }))
  })
  return btn
}

function injectHistoryButtons(root: Element) {
  for (const row of root.querySelectorAll<HTMLElement>('main tbody tr, main ul.divide-y > li')) {
    if (row.closest('[role="dialog"]') || row.querySelector('[data-row-history]')) continue
    if (!extractRecordId(row)) continue
    const shareBtn = row.querySelector<HTMLElement>('[data-row-share]')
    if (shareBtn?.parentElement) {
      shareBtn.parentElement.insertBefore(createAutoHistoryButton(), shareBtn)
      continue
    }
    const flexes = Array.from(row.querySelectorAll<HTMLElement>('.flex')).reverse()
    const actionFlex = flexes.find((f) => f.querySelector('button') && !(f.textContent ?? '').trim())
    if (actionFlex) {
      actionFlex.appendChild(createAutoHistoryButton())
    }
  }
}

export function RecordAuditHistory() {
  const pathname = usePathname()
  const [target, setTarget] = useState<{ path: string; id: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<RecordAuditHistoryItem[]>([])

  const activeTarget = target?.path === pathname ? target : null

  useEffect(() => {
    const main = document.querySelector('main')
    if (!main) return
    let raf = 0
    const run = () => {
      raf = 0
      injectHistoryButtons(main)
    }
    run()
    const observer = new MutationObserver(() => {
      if (!raf) raf = requestAnimationFrame(run)
    })
    observer.observe(main, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [pathname])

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
        <p className="py-6 text-center text-sm text-muted-foreground">Chưa có lịch sử chỉnh sửa được ghi nhận cho mục này.</p>
      ) : (
        <ol className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          {items.map((item) => {
            const badge = ACTION_LABELS[item.action] ?? ACTION_LABELS.update
            return (
              <li key={item.id} className="rounded-xl border border-border/70 bg-muted/20 p-3 text-sm space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-medium', badge.cls)}>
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
