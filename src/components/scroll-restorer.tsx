'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'

const KEY_PREFIX = 'siris_scroll:'
const LAST_URL_KEY = 'siris_scroll_last_url'

function isReloadNavigation(): boolean {
  try {
    const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (entries[0]?.type === 'reload') return true
    if (typeof performance !== 'undefined' && 'navigation' in performance) {
      const legacy = (performance as Performance & { navigation?: { type?: number } }).navigation
      if (legacy?.type === 1) return true
    }
  } catch {
    // Bỏ qua nếu môi trường không hỗ trợ Navigation Timing API.
  }
  return false
}

function getCurrentUrl(pathname: string, search: string): string {
  if (typeof window !== 'undefined') {
    return `${window.location.pathname}${window.location.search}`
  }
  return search ? `${pathname}?${search}` : pathname
}

export function ScrollRestorer() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const qs = searchParams.toString()

  useEffect(() => {
    const currentUrl = getCurrentUrl(pathname, qs)
    const storageKey = `${KEY_PREFIX}${currentUrl}`
    const lastUrl = sessionStorage.getItem(LAST_URL_KEY)
    const raw = sessionStorage.getItem(storageKey)
    sessionStorage.setItem(LAST_URL_KEY, currentUrl)

    let cancelled = false
    const timers: number[] = []
    const cancelOnUserScroll = () => {
      cancelled = true
    }

    const prevScrollRestoration = typeof history !== 'undefined' ? history.scrollRestoration : undefined
    if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
      history.scrollRestoration = 'manual'
    }

    if (raw) {
      try {
        const saved = JSON.parse(raw) as { y?: number }
        if ((isReloadNavigation() || lastUrl === currentUrl) && typeof saved.y === 'number' && saved.y > 0) {
          const targetY = saved.y
          const restore = () => {
            if (cancelled) return
            window.scrollTo({ top: targetY, behavior: 'instant' })
          }
          window.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true })
          window.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true })
          window.addEventListener('pointerdown', cancelOnUserScroll, { passive: true, once: true })
          requestAnimationFrame(() => {
            restore()
            for (const delay of [50, 150, 350, 600]) {
              timers.push(window.setTimeout(restore, delay))
            }
          })
        }
      } catch {
        // Bỏ qua dữ liệu lưu cũ không hợp lệ.
      }
    }

    let raf = 0
    const save = () => {
      try {
        const activeUrl = getCurrentUrl(pathname, qs)
        sessionStorage.setItem(`${KEY_PREFIX}${activeUrl}`, JSON.stringify({ y: window.scrollY }))
        sessionStorage.setItem(LAST_URL_KEY, activeUrl)
      } catch {
        // Bỏ qua nếu sessionStorage bị đầy/chặn.
      }
    }
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        save()
      })
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save()
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    window.addEventListener('beforeunload', save)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      if (raf) cancelAnimationFrame(raf)
      for (const id of timers) window.clearTimeout(id)
      window.removeEventListener('wheel', cancelOnUserScroll)
      window.removeEventListener('touchstart', cancelOnUserScroll)
      window.removeEventListener('pointerdown', cancelOnUserScroll)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', save)
      window.removeEventListener('beforeunload', save)
      document.removeEventListener('visibilitychange', onVisibility)
      if (prevScrollRestoration && typeof history !== 'undefined' && 'scrollRestoration' in history) {
        history.scrollRestoration = prevScrollRestoration
      }
    }
  }, [pathname, qs])

  return null
}
