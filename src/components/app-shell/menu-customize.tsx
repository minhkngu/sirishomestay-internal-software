'use client'

import { PushPinIcon as Pin } from '@phosphor-icons/react/ssr'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import { MAX_TABS, saveMenuPrefs, tabHrefs, toggleHidden, toggleTab, type MenuPrefs } from './menu-prefs'
import { NAV_SECTION_LABELS, NAV_SECTION_ORDER, type NavItem } from './nav'

/** Chế độ tuỳ chỉnh trong menu điện thoại: ghim mục xuống thanh dưới, ẩn mục không dùng. */
export function MenuCustomize({ items, prefs }: { items: NavItem[]; prefs: MenuPrefs }) {
  const { hapticSelect } = useTelegram()
  const allowed = items.map((i) => i.href)
  const tabs = tabHrefs(prefs, allowed)
  const change = (next: MenuPrefs) => {
    hapticSelect()
    saveMenuPrefs(next)
  }
  return (
    <>
      <section aria-label="Thanh dưới" className="space-y-2">
        <p className="px-2 text-sm text-muted-foreground">
          Ghim tối đa {MAX_TABS} mục xuống thanh dưới. Tắt công tắc để ẩn mục khỏi menu.
        </p>
        <ol className="grid grid-cols-4 gap-1 rounded-3xl bg-card p-2">
          {Array.from({ length: MAX_TABS }, (_, index) => {
            const item = items.find((i) => i.href === tabs[index])
            return (
              <li
                key={index}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center text-xs font-semibold',
                  item ? 'bg-primary/10 text-primary' : 'border border-dashed border-border text-muted-foreground',
                )}
              >
                {item ? (
                  <>
                    <item.icon className="size-5" />
                    <span className="line-clamp-2">{item.tabLabel ?? item.label}</span>
                  </>
                ) : (
                  'Trống'
                )}
              </li>
            )
          })}
        </ol>
      </section>
      {NAV_SECTION_ORDER.map((section) => {
        const group = items.filter((i) => i.section === section)
        if (group.length === 0) return null
        return (
          <div key={section}>
            {NAV_SECTION_LABELS[section] && (
              <h2 className="px-2 pb-2 text-sm font-semibold text-muted-foreground">{NAV_SECTION_LABELS[section]}</h2>
            )}
            <ul className="overflow-hidden rounded-3xl bg-card">
              {group.map((item) => {
                const pinned = tabs.includes(item.href)
                const shown = !prefs.hidden.includes(item.href)
                return (
                  <li
                    key={item.href}
                    className="flex min-h-14 items-center gap-3 border-t border-border/60 px-4 first:border-t-0"
                  >
                    <item.icon className={cn('size-5 shrink-0', shown ? 'text-primary' : 'text-muted-foreground')} />
                    <span className={cn('min-w-0 flex-1 text-sm', !shown && 'text-muted-foreground')}>
                      {item.label}
                    </span>
                    <button
                      type="button"
                      aria-pressed={pinned}
                      aria-label={`Ghim ${item.label} xuống thanh dưới`}
                      disabled={!pinned && tabs.length >= MAX_TABS}
                      onClick={() => change(toggleTab(prefs, item.href, allowed))}
                      className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-full active:bg-muted disabled:opacity-30',
                        pinned ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      <Pin className="size-5" weight={pinned ? 'fill' : 'regular'} />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shown}
                      aria-label={`Hiện ${item.label}`}
                      onClick={() => change(toggleHidden(prefs, item.href, allowed))}
                      className="flex h-11 shrink-0 items-center"
                    >
                      <span
                        className={cn(
                          'flex h-7 w-12 items-center rounded-full transition-colors',
                          shown ? 'bg-primary' : 'bg-muted-foreground/30',
                        )}
                      >
                        <span
                          className={cn(
                            'size-6 rounded-full bg-white shadow-xs transition-transform',
                            shown ? 'translate-x-5.5' : 'translate-x-0.5',
                          )}
                        />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      <button
        type="button"
        onClick={() => {
          hapticSelect()
          saveMenuPrefs(null)
        }}
        className="flex h-12 w-full items-center justify-center rounded-3xl bg-card text-base font-semibold text-muted-foreground active:scale-[0.98]"
      >
        Về mặc định
      </button>
    </>
  )
}
