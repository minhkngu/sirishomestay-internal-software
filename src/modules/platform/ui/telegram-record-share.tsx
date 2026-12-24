'use client'

import {
  CheckIcon as Check,
  ClockCounterClockwiseIcon as History,
  CopyIcon as Copy,
  LinkSimpleIcon as LinkIcon,
  MagnifyingGlassIcon as Search,
  PaperPlaneTiltIcon as PaperPlane,
  UsersThreeIcon as UsersGroup,
} from '@phosphor-icons/react/ssr'
import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { listTelegramShareDestinationsAction, shareRecordToTelegramAction } from '../actions'
import type { ShareDestinations } from '../server/telegram/share'
import { isHydrated } from './react-hydrated'

type ShareDraft = {
  path: string
  title: string
  href?: string
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

const MORE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor" class="size-4" aria-hidden="true"><path d="M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm56-12a12,12,0,1,0,12,12A12,12,0,0,0,196,116ZM60,116a12,12,0,1,0,12,12A12,12,0,0,0,60,116Z"/></svg>'

function hasRowRecordId(el: HTMLElement | null): boolean {
  if (!el) return false
  const direct = el.getAttribute('data-record-id')?.trim()
  if (direct && UUID_RE.test(direct)) return true
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (UUID_RE.test(a.getAttribute('href') ?? '')) return true
  }
  return false
}

function createAutoExtrasButton(): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.setAttribute('data-row-extras', 'auto')
  btn.setAttribute('aria-label', 'Thao tác khác')
  btn.title = 'Thao tác khác'
  btn.className =
    'relative z-10 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
  btn.innerHTML = MORE_SVG
  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    const el = (btn.closest('tr, li, [data-record-id]') as HTMLElement | null) ?? btn.parentElement ?? btn
    window.dispatchEvent(
      new CustomEvent('siris:row-extras-menu', {
        detail: { el, rect: btn.getBoundingClientRect() },
      }),
    )
  })
  return btn
}

function isElementHidden(el: HTMLElement): boolean {
  if (el.classList.contains('opacity-0') || el.classList.contains('lg:opacity-0')) return true
  return window.getComputedStyle(el).display === 'none'
}

function findActionContainer(row: HTMLTableRowElement): HTMLElement | null {
  const cells = Array.from(row.children).filter((c): c is HTMLTableCellElement => c.tagName === 'TD')
  const candidates = Array.from(
    new Set([cells[cells.length - 1], cells[0], cells[1]].filter((c): c is HTMLTableCellElement => !!c)),
  )
  for (const td of candidates) {
    if (td.hasAttribute('data-share-cell')) continue
    if (window.getComputedStyle(td).display === 'none') continue
    const hasBtn = !!td.querySelector('button:not([role="checkbox"])')
    if (!hasBtn) continue
    if (cleanCellText(td) && !td.querySelector('.flex, .inline-flex')) continue
    const flex = Array.from(td.querySelectorAll<HTMLElement>('.flex, .inline-flex')).find((f) => !isElementHidden(f))
    if (flex) return flex
    if (!td.querySelector('.flex, .inline-flex')) return td
  }
  return null
}

/** Gắn nút `⋯` vào các dòng React đã hydrate xong; trả về true nếu còn dòng phải chờ để gắn sau. */
function injectRowExtrasButtons(root: Element): boolean {
  let waiting = false
  const ready = (el: Element) => {
    if (isHydrated(el)) return true
    waiting = true
    return false
  }

  for (const table of root.querySelectorAll('table')) {
    // Phiếu lương là bảng tính, dòng của nó không phải bản ghi để thao tác.
    if (table.closest('[role="dialog"]') || table.matches('[data-payslip]')) continue
    const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr'))

    for (const tr of rows) {
      if (tr.querySelector('[data-row-extras], [data-row-share]')) continue
      const cells = Array.from(tr.children).filter((c) => c.tagName === 'TD')
      // Dòng tiêu đề nhóm chỉ có <th>, không phải dòng dữ liệu.
      if (cells.length === 0) continue
      if (cells.length === 1 && Number(cells[0].getAttribute('colspan') || '1') > 1) continue
      if (!cleanCellText(tr)) continue

      const actionContainer = findActionContainer(tr)
      if (!ready(actionContainer ?? tr)) continue
      if (actionContainer) {
        actionContainer.appendChild(createAutoExtrasButton())
        continue
      }

      const td = document.createElement('td')
      td.setAttribute('data-share-cell', '')
      td.className = 'w-px px-1.5 py-1 text-right align-middle whitespace-nowrap'
      td.appendChild(createAutoExtrasButton())
      tr.appendChild(td)
    }

    // Xét theo ô đang có, không theo lượt chạy này: tiêu đề có thể hydrate xong sau các dòng.
    if (table.querySelector(':scope > tbody > tr > [data-share-cell]')) {
      for (const htr of table.querySelectorAll(':scope > thead > tr')) {
        if (!htr.querySelector('[data-share-head]') && ready(htr)) {
          const th = document.createElement('th')
          th.setAttribute('data-share-head', '')
          th.setAttribute('aria-label', 'Thao tác khác')
          th.className = 'w-px p-0'
          htr.appendChild(th)
        }
      }
    }
  }

  for (const li of root.querySelectorAll<HTMLLIElement>('ul.divide-y > li')) {
    if (li.closest('[role="dialog"], [data-empty]') || li.querySelector('[data-row-extras], [data-row-share]')) continue
    if (window.getComputedStyle(li).display === 'none') continue
    if (!cleanCellText(li)) continue
    const flexes = Array.from(li.querySelectorAll<HTMLElement>('.flex, .inline-flex')).reverse()
    const flex = flexes.find((f) => !isElementHidden(f) && f.querySelector('button') && !cleanCellText(f))
    if (!ready(flex ?? li)) continue
    if (flex) {
      flex.appendChild(createAutoExtrasButton())
    } else {
      const btn = createAutoExtrasButton()
      btn.classList.add('ml-2')
      li.appendChild(btn)
    }
  }
  return waiting
}

function cleanCellText(cell: Element): string {
  const clone = cell.cloneNode(true) as HTMLElement
  clone.querySelectorAll('button, [role="button"], input, select, textarea, svg').forEach((n) => n.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** Link đầy đủ của dòng: link riêng của dòng nếu có, không thì địa chỉ trang đang mở. */
function absoluteRowLink(href: string | undefined): string {
  return `${window.location.origin}${href ?? `${window.location.pathname}${window.location.search}`}`
}

/** Sao chép link; trình duyệt không cho ghi clipboard (vd. trang http) thì hiện hộp để tự chép. */
async function copyLink(url: string) {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard')
    await navigator.clipboard.writeText(url)
    toast.success('Đã sao chép link')
  } catch {
    window.prompt('Sao chép link này:', url)
  }
}

const ROW_SELECTOR = 'table > tbody > tr, ul.divide-y > li, [data-record-id]'
const ROW_HASH_KEY = 'dong'

function hashText(text: string): string {
  let h = 5381
  for (const ch of text) h = ((h << 5) + h + (ch.codePointAt(0) ?? 0)) | 0
  return (h >>> 0).toString(36)
}

/** Các dòng dữ liệu của trang (cùng cách chọn với nút `⋯` tự gắn), kèm mã nhận diện của từng dòng. */
function listRowTokens(main: Element): Map<HTMLElement, string> {
  const tokens = new Map<HTMLElement, string>()
  const seen = new Map<string, number>()
  for (const row of main.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
    if (row.closest('[role="dialog"], thead') || row.closest('td, th')) continue
    const id = row.getAttribute('data-record-id')?.trim()
    const text = cleanCellText(row)
    if (!id && !text) continue
    const base = id && UUID_RE.test(id) ? id : hashText(text)
    // Hai dòng giống hệt nhau thì đánh số theo thứ tự xuất hiện
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    tokens.set(row, n ? `${base}.${n}` : base)
  }
  return tokens
}

/**
 * Link riêng của dòng:
 * 1. `data-record-href` trên dòng (nơi nào cần link cố định thì tự gắn);
 * 2. đường dẫn có mã bản ghi trong dòng (trang chi tiết);
 * 3. còn lại: địa chỉ trang đang mở kèm `#dong=<mã dòng>`, mở ra sẽ cuộn tới và nháy sáng đúng dòng đó.
 */
function rowOwnLink(el: HTMLElement): string {
  const explicit = (el.matches('[data-record-href]') ? el : el.querySelector<HTMLElement>('[data-record-href]'))
    ?.getAttribute('data-record-href')
    ?.trim()
  if (explicit?.startsWith('/') && !explicit.startsWith('//')) return explicit.slice(0, 300)
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
    const href = a.getAttribute('href') ?? ''
    if (!href.startsWith('//') && UUID_RE.test(href)) return href.slice(0, 300)
  }
  const page = `${window.location.pathname}${window.location.search}`
  const main = document.querySelector('main')
  const token = main ? listRowTokens(main).get(el) : undefined
  return token ? `${page}#${ROW_HASH_KEY}=${token}` : page
}

function extractRowRecord(el: HTMLElement): ShareDraft {
  const title = (document.querySelector('main h1')?.textContent?.trim() || 'Siris').slice(0, 120)
  return { path: window.location.pathname, title, href: rowOwnLink(el) }
}

/** Cuộn tới và nháy sáng dòng có mã `token`; trả về false nếu chưa thấy dòng đó. */
function revealRow(token: string): boolean {
  const main = document.querySelector('main')
  if (!main) return false
  for (const [row, t] of listRowTokens(main)) {
    if (t !== token) continue
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const flash = ['bg-primary/10', 'outline', 'outline-2', 'outline-primary/50', '-outline-offset-2']
    row.classList.add(...flash)
    window.setTimeout(() => row.classList.remove(...flash), 3500)
    return true
  }
  return false
}

type RowExtrasMenuState = {
  path: string
  el: HTMLElement
  top: number
  left: number
  canHistory: boolean
  canShare: boolean
}

/**
 * Luôn gắn menu thao tác phụ (`⋯`: Lịch sử chỉnh sửa, Chia sẻ qua Telegram) vào từng dòng dữ liệu.
 * Bấm vào chia sẻ sẽ mở popup chọn nhóm Telegram đã duyệt hoặc người trong tổ chức để gửi nhanh.
 */
export function TelegramRecordShare({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname()
  const [draft, setDraft] = useState<ShareDraft | null>(null)
  const [extrasMenu, setExtrasMenu] = useState<RowExtrasMenuState | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [destinations, setDestinations] = useState<{ path: string; data: ShareDestinations } | null>(null)
  const [loadingDest, setLoadingDest] = useState(false)
  const [groupIds, setGroupIds] = useState<string[]>([])
  const [userIds, setUserIds] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()

  const activeDraft = draft?.path === pathname ? draft : null
  const activeMenu = extrasMenu?.path === pathname ? extrasMenu : null

  const isExcludedPath = pathname === '/'

  useEffect(() => {
    const shareActive = enabled && !isExcludedPath
    const extrasActive = !isExcludedPath
    document.documentElement.dataset.telegramShare = shareActive ? 'on' : 'off'
    document.documentElement.dataset.rowExtras = extrasActive ? 'on' : 'off'
    const main = document.querySelector('main')
    if (!extrasActive) {
      if (main) {
        main
          .querySelectorAll('[data-row-extras="auto"], [data-share-cell], [data-share-head]')
          .forEach((n) => n.remove())
      }
      return
    }
    if (!main) return
    let raf = 0
    let retry = 0
    let tries = 0
    let disposed = false
    const run = () => {
      raf = 0
      window.clearTimeout(retry)
      // Hydrate không đổi DOM nên observer không báo: còn dòng phải chờ thì tự xem lại, tối đa 100 lần
      // (bảng không do React dựng, vd. trong ô soạn thảo, sẽ không bao giờ hydrate).
      if (!disposed && injectRowExtrasButtons(main) && ++tries < 100) retry = window.setTimeout(run, 200)
    }
    const observer = new MutationObserver(() => {
      tries = 0
      if (!raf) raf = requestAnimationFrame(run)
    })
    observer.observe(main, { childList: true, subtree: true })
    run()
    return () => {
      disposed = true
      window.clearTimeout(retry)
      observer.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [enabled, isExcludedPath, pathname])

  useEffect(() => {
    const onMenu = (e: Event) => {
      const detail = (e as CustomEvent<{ el?: HTMLElement; rect?: DOMRect }>).detail
      if (!detail?.el || !detail.rect || isExcludedPath) return
      const canHistory = document.documentElement.dataset.rowHistory !== 'off' && hasRowRecordId(detail.el)
      const canShare = enabled
      const left = Math.min(Math.max(8, detail.rect.right - 208), window.innerWidth - 216)
      const top = Math.min(detail.rect.bottom + 6, window.innerHeight - 110)
      setExtrasMenu({ path: pathname, el: detail.el, top, left, canHistory, canShare })
    }
    window.addEventListener('siris:row-extras-menu', onMenu)
    return () => window.removeEventListener('siris:row-extras-menu', onMenu)
  }, [enabled, isExcludedPath, pathname])

  // Mở link riêng của dòng (`#dong=...`): chờ dòng hiện ra rồi cuộn tới, nháy sáng
  useEffect(() => {
    let timer = 0
    const open = () => {
      window.clearInterval(timer)
      const token = new URLSearchParams(window.location.hash.slice(1)).get(ROW_HASH_KEY)
      if (!token) return
      let tries = 0
      timer = window.setInterval(() => {
        if (revealRow(token)) return window.clearInterval(timer)
        if (++tries >= 20) {
          window.clearInterval(timer)
          toast.info('Không thấy dòng này ở trang đang mở. Có thể nó đã đổi, hoặc nằm ở trang khác của danh sách.')
        }
      }, 500)
    }
    open()
    window.addEventListener('hashchange', open)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('hashchange', open)
    }
  }, [pathname])

  useEffect(() => {
    const onCopyEvent = (e: Event) => {
      const el = (e as CustomEvent<{ el?: HTMLElement }>).detail?.el
      if (el) void copyLink(absoluteRowLink(extractRowRecord(el).href))
    }
    window.addEventListener('siris:copy-link', onCopyEvent)
    return () => window.removeEventListener('siris:copy-link', onCopyEvent)
  }, [])

  useEffect(() => {
    if (!activeMenu) return
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExtrasMenu(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExtrasMenu(null)
    }
    const onScroll = () => setExtrasMenu(null)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [activeMenu])

  const openShare = (el: HTMLElement) => {
    const extracted = extractRowRecord(el)
    const targetPath = (extracted.href || pathname).split('#')[0]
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
  const activeDest = destinations?.path === (activeDraft?.href || pathname).split('#')[0] ? destinations.data : null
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
      {activeMenu && (
        <div
          ref={menuRef}
          role="menu"
          style={{ top: activeMenu.top, left: activeMenu.left }}
          className="fixed z-50 w-52 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {activeMenu.canHistory && (
            <button
              type="button"
              role="menuitem"
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                const el = activeMenu.el
                setExtrasMenu(null)
                window.dispatchEvent(new CustomEvent('siris:record-history', { detail: { el } }))
              }}
            >
              <History className="size-4 text-muted-foreground" />
              Lịch sử chỉnh sửa
            </button>
          )}
          {activeMenu.canShare && (
            <button
              type="button"
              role="menuitem"
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                const el = activeMenu.el
                setExtrasMenu(null)
                openShare(el)
              }}
            >
              <PaperPlane className="size-4 text-muted-foreground" />
              Chia sẻ qua Telegram
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              const el = activeMenu.el
              setExtrasMenu(null)
              void copyLink(absoluteRowLink(extractRowRecord(el).href))
            }}
          >
            <Copy className="size-4 text-muted-foreground" />
            Sao chép link
          </button>
        </div>
      )}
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
              <div className="flex items-center gap-1.5 text-xs text-primary">
                <LinkIcon className="size-3.5 shrink-0" />
                <span className="truncate">{absoluteRowLink(activeDraft.href)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Gửi đến</Label>
                {totalSelected > 0 && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-primary/10 h-5.5 px-2 text-xs leading-none font-medium text-primary">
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

                {!loadingDest && activeDest && activeDest.groups.length === 0 && activeDest.users.length === 0 && (
                  <p className="border-b border-border/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Chưa có nhóm hoặc người nhận Telegram nào. Bấm &quot;Sao chép link&quot; rồi gửi tay.
                  </p>
                )}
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
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copyLink(absoluteRowLink(activeDraft.href))}
                >
                  <Copy className="mr-1.5 size-4" />
                  Sao chép link
                </Button>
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
