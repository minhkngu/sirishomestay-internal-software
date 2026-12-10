'use client'

import {
  CheckIcon as Check,
  LinkSimpleIcon as LinkIcon,
  MagnifyingGlassIcon as Search,
  PaperPlaneTiltIcon as PaperPlane,
  UsersThreeIcon as UsersGroup,
} from '@phosphor-icons/react/ssr'
import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { listTelegramShareDestinationsAction, shareRecordToTelegramAction } from '../actions'
import type { ShareDestinations } from '../server/telegram/share'

type ShareDraft = {
  path: string
  title: string
  href?: string
}

const PAPER_PLANE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor" class="size-4" aria-hidden="true"><path d="M231.4,44.34s0,.1,0,.15l-58.2,191.94a15.88,15.88,0,0,1-14,11.51q-.69.06-1.38.06a15.86,15.86,0,0,1-14.42-9.15L107,164.15a4,4,0,0,1,.77-4.58l57.92-57.92a8,8,0,0,0-11.31-11.31L96.43,148.26a4,4,0,0,1-4.58.77L17.08,112.64a16,16,0,0,1,2.49-29.8l191.94-58.2.15,0A16,16,0,0,1,231.4,44.34Z"/></svg>'

function createAutoShareButton(): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.setAttribute('data-row-share', 'auto')
  btn.setAttribute('aria-label', 'Chia sẻ qua Telegram')
  btn.title = 'Chia sẻ qua Telegram'
  btn.className =
    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-primary'
  btn.innerHTML = PAPER_PLANE_SVG
  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    const el = btn.closest('tr, li') as HTMLElement | null
    if (el) window.dispatchEvent(new CustomEvent('siris:telegram-share', { detail: { el } }))
  })
  return btn
}

function findActionContainer(row: HTMLTableRowElement): HTMLElement | null {
  const cells = Array.from(row.children).filter((c): c is HTMLTableCellElement => c.tagName === 'TD')
  const candidates = [cells[cells.length - 1], cells[0]].filter((c): c is HTMLTableCellElement => !!c)
  for (const td of candidates) {
    if (td.hasAttribute('data-share-cell')) continue
    const hasBtn = !!td.querySelector('button')
    if (!hasBtn) continue
    if (cleanCellText(td) && !td.querySelector('.flex')) continue
    const flex = td.querySelector<HTMLElement>('.flex')
    return flex ?? td
  }
  return null
}

function injectRowShareButtons(root: Element) {
  for (const table of root.querySelectorAll('table')) {
    if (table.closest('[role="dialog"]')) continue
    const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr'))
    let addedFallbackCell = false

    for (const tr of rows) {
      if (tr.querySelector('[data-row-share]')) continue
      const cells = Array.from(tr.children).filter((c) => c.tagName === 'TD')
      if (cells.length === 1 && Number(cells[0].getAttribute('colspan') || '1') > 1) continue
      if (!cleanCellText(tr)) continue

      const actionContainer = findActionContainer(tr)
      if (actionContainer) {
        actionContainer.appendChild(createAutoShareButton())
        continue
      }

      const td = document.createElement('td')
      td.setAttribute('data-share-cell', '')
      td.className = 'w-px px-1.5 py-1 text-right align-middle whitespace-nowrap'
      td.appendChild(createAutoShareButton())
      tr.appendChild(td)
      addedFallbackCell = true
    }

    if (addedFallbackCell) {
      for (const htr of table.querySelectorAll(':scope > thead > tr')) {
        if (!htr.querySelector('[data-share-head]')) {
          const th = document.createElement('th')
          th.setAttribute('data-share-head', '')
          th.setAttribute('aria-label', 'Chia sẻ')
          th.className = 'w-px p-0'
          htr.appendChild(th)
        }
      }
    }
  }

  for (const li of root.querySelectorAll<HTMLLIElement>('ul.divide-y > li')) {
    if (li.closest('[role="dialog"]') || li.querySelector('[data-row-share]')) continue
    if (!cleanCellText(li)) continue
    const flexes = Array.from(li.querySelectorAll<HTMLElement>('.flex')).reverse()
    const flex = flexes.find((f) => f.querySelector('button') && !cleanCellText(f))
    if (flex) {
      flex.appendChild(createAutoShareButton())
    } else {
      const btn = createAutoShareButton()
      btn.classList.add('ml-2')
      li.appendChild(btn)
    }
  }
}

function cleanCellText(cell: Element): string {
  const clone = cell.cloneNode(true) as HTMLElement
  clone.querySelectorAll('button, [role="button"], input, select, textarea, svg').forEach((n) => n.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function extractRowRecord(el: HTMLElement): ShareDraft {
  const title = (document.querySelector('main h1')?.textContent?.trim() || 'Siris').slice(0, 120)
  const firstLink = el.querySelector<HTMLAnchorElement>('a[href^="/"]')
  const rawHref = firstLink?.getAttribute('href') ?? `${window.location.pathname}${window.location.search}`
  const href = rawHref.startsWith('/') && !rawHref.startsWith('//') ? rawHref.slice(0, 300) : undefined
  return { path: window.location.pathname, title, href }
}

/**
 * Luôn gắn nút chia sẻ nhanh qua Telegram vào từng dòng dữ liệu trên mọi màn hình.
 * Bấm vào mở popup chọn nhóm Telegram đã duyệt hoặc người trong tổ chức để gửi nhanh.
 */
export function TelegramRecordShare({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname()
  const [draft, setDraft] = useState<ShareDraft | null>(null)
  const [destinations, setDestinations] = useState<{ path: string; data: ShareDestinations } | null>(null)
  const [loadingDest, setLoadingDest] = useState(false)
  const [groupIds, setGroupIds] = useState<string[]>([])
  const [userIds, setUserIds] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()

  const activeDraft = draft?.path === pathname ? draft : null

  useEffect(() => {
    document.documentElement.dataset.telegramShare = enabled ? 'on' : 'off'
    if (!enabled) return
    const main = document.querySelector('main')
    if (!main) return
    let raf = 0
    const run = () => {
      raf = 0
      injectRowShareButtons(main)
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
  }, [enabled, pathname])

  const openShare = (el: HTMLElement) => {
    const extracted = extractRowRecord(el)
    const targetPath = extracted.href || pathname
    setDraft(extracted)
    setGroupIds([])
    setUserIds([])
    setNote('')
    setQuery('')
    setError('')
    if (destinations?.path !== targetPath && !loadingDest) {
      setLoadingDest(true)
      void listTelegramShareDestinationsAction(targetPath).then((r) => {
        setLoadingDest(false)
        if (r.ok) setDestinations({ path: targetPath, data: r.data })
        else setError(r.error)
      })
    }
  }

  useEffect(() => {
    const onShareEvent = (e: Event) => {
      const el = (e as CustomEvent<{ el?: HTMLElement }>).detail?.el
      if (el) openShare(el)
    }
    window.addEventListener('siris:telegram-share', onShareEvent)
    return () => window.removeEventListener('siris:telegram-share', onShareEvent)
  })

  const toggleId = (list: string[], id: string, setList: (next: string[]) => void) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  const q = query.trim().toLowerCase()
  const activeDest =
    destinations?.path === (activeDraft?.href || pathname) ? destinations.data : null
  const filteredGroups = useMemo(
    () => (activeDest?.groups ?? []).filter((g) => !q || g.title.toLowerCase().includes(q)),
    [activeDest, q],
  )
  const filteredUsers = useMemo(
    () =>
      (activeDest?.users ?? []).filter(
        (u) =>
          !q ||
          u.fullName.toLowerCase().includes(q) ||
          (u.telegramUsername && u.telegramUsername.toLowerCase().includes(q)),
      ),
    [activeDest, q],
  )

  const totalSelected = groupIds.length + userIds.length

  const submit = () => {
    if (!activeDraft) return
    start(async () => {
      setError('')
      const r = await shareRecordToTelegramAction({
        groupIds,
        userIds,
        title: activeDraft.title,
        note,
        href: activeDraft.href,
        pathname,
      })
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success(`Đã chia sẻ qua Telegram tới ${r.data.sent} nơi nhận`)
      setDraft(null)
    })
  }

  return (
    <>
      <FormDialog
        open={!!activeDraft}
        onOpenChange={(o) => !o && setDraft(null)}
        title="Chia sẻ qua Telegram"
        description="Chọn nhóm Telegram đã duyệt hoặc người trong tổ chức để gửi nhanh."
        size="md"
      >
        {activeDraft && (
          <div className="space-y-4">
            <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/25 p-3.5">
              <div className="text-sm font-semibold text-foreground">{activeDraft.title}</div>
              {activeDraft.href && (
                <div className="flex items-center gap-1.5 text-xs text-primary">
                  <LinkIcon className="size-3.5 shrink-0" />
                  <span className="truncate">
                    {typeof window !== 'undefined' ? `${window.location.origin}${activeDraft.href}` : activeDraft.href}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Gửi đến</Label>
                {totalSelected > 0 && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    Đã chọn {totalSelected}
                  </span>
                )}
              </div>

              <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
                <div className="flex items-center gap-2 border-b border-border/60 bg-muted/20 px-3 py-2">
                  <Search className="size-4 shrink-0 text-muted-foreground" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm nhóm hoặc thành viên…"
                    aria-label="Tìm nơi nhận Telegram"
                    className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                </div>

                {loadingDest ? (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                    Đang tải danh sách nhóm và thành viên…
                  </p>
                ) : (
                  <div className="max-h-56 divide-y divide-border/50 overflow-y-auto">
                    <div>
                      <div className="bg-muted/20 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Nhóm Telegram đã duyệt ({filteredGroups.length})
                      </div>
                      {filteredGroups.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-muted-foreground">Chưa có nhóm phù hợp.</p>
                      ) : (
                        <div className="divide-y divide-border/40">
                          {filteredGroups.map((g) => {
                            const picked = groupIds.includes(g.id)
                            return (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => toggleId(groupIds, g.id, setGroupIds)}
                                className={cn(
                                  'flex w-full cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/40',
                                  picked && 'bg-primary/5',
                                )}
                              >
                                <span className="flex min-w-0 items-center gap-2.5">
                                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <UsersGroup className="size-4" />
                                  </span>
                                  <span className="truncate font-medium text-foreground">{g.title}</span>
                                  {g.isTopic && (
                                    <span className="shrink-0 rounded border border-border/70 bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                      Topic
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={cn(
                                    'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                                    picked
                                      ? 'border-primary bg-primary text-primary-foreground'
                                      : 'border-border bg-background',
                                  )}
                                >
                                  {picked && <Check className="size-3" />}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="bg-muted/20 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Người trong tổ chức có quyền xem ({filteredUsers.length})
                      </div>
                      {filteredUsers.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-muted-foreground">
                          Không có thành viên nào đủ quyền xem và đã liên kết Telegram.
                        </p>
                      ) : (
                        <div className="divide-y divide-border/40">
                          {filteredUsers.map((u) => {
                            const picked = userIds.includes(u.id)
                            const initial = (u.fullName || 'U')[0].toUpperCase()
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => toggleId(userIds, u.id, setUserIds)}
                                className={cn(
                                  'flex w-full cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/40',
                                  picked && 'bg-primary/5',
                                )}
                              >
                                <span className="flex min-w-0 items-center gap-2.5">
                                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                                    {initial}
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium text-foreground">{u.fullName}</span>
                                    {u.telegramUsername && (
                                      <span className="block truncate text-xs text-muted-foreground">
                                        @{u.telegramUsername}
                                      </span>
                                    )}
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                                    picked
                                      ? 'border-primary bg-primary text-primary-foreground'
                                      : 'border-border bg-background',
                                  )}
                                >
                                  {picked && <Check className="size-3" />}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tg-share-note">Ghi chú gửi kèm (không bắt buộc)</Label>
              <Textarea
                id="tg-share-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nhắc việc, ghi chú cho người nhận…"
                className="resize-none text-sm"
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
              <span className="text-xs text-muted-foreground">
                {totalSelected > 0 ? `Sẽ gửi tới ${totalSelected} nơi nhận` : 'Chọn ít nhất 1 nơi nhận'}
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                  Đóng
                </Button>
                <Button type="button" disabled={pending || totalSelected === 0} onClick={submit}>
                  <PaperPlane className="mr-1.5 size-4" />
                  Gửi qua Telegram
                </Button>
              </div>
            </div>
          </div>
        )}
      </FormDialog>
    </>
  )
}
