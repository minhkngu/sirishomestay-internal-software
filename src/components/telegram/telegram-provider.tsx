'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import { storedTheme, THEME_CHANGE_EVENT } from '@/components/theme'
import { resolveTelegramStartParam } from '@/lib/telegram/deep-link'

type TgInset = { top?: number; bottom?: number }
export type TelegramThemeParams = {
  bg_color?: string
  secondary_bg_color?: string
  section_bg_color?: string
  text_color?: string
  hint_color?: string
  button_color?: string
  button_text_color?: string
}

export type TelegramWebApp = {
  initData?: string
  initDataUnsafe?: { start_param?: string }
  colorScheme?: 'light' | 'dark'
  themeParams?: TelegramThemeParams
  ready?: () => void
  expand?: () => void
  disableVerticalSwipes?: () => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  openLink?: (url: string) => void
  downloadFile?: (params: { url: string; file_name: string }, cb?: (accepted: boolean) => void) => void
  shareMessage?: (msgId: string, cb?: (sent: boolean) => void) => void
  switchInlineQuery?: (query: string, chooseChatTypes?: string[]) => void
  HapticFeedback?: {
    selectionChanged?: () => void
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void
  }
  safeAreaInset?: TgInset
  contentSafeAreaInset?: TgInset
  onEvent?: (event: string, cb: () => void) => void
  offEvent?: (event: string, cb: () => void) => void
  BackButton?: {
    show: () => void
    hide: () => void
    onClick: (cb: () => void) => void
    offClick: (cb: () => void) => void
  }
}

type TelegramContextValue = {
  isTelegram: boolean
  initData: string
  registerModalOpen: () => () => void
  hapticSelect: () => void
}

const TelegramContext = createContext<TelegramContextValue>({
  isTelegram: false,
  initData: '',
  registerModalOpen: () => () => {},
  hapticSelect: () => {},
})

export function useTelegram() {
  return useContext(TelegramContext)
}

function getWebApp(): TelegramWebApp | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as Window & { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp
}

function TelegramConflictNotice() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (searchParams.get('tg_link_error') !== 'conflict') return
    toast.warning(
      'Đăng nhập thành công, nhưng chưa thể tự liên kết Telegram vì tài khoản đang gắn liên kết khác. Liên hệ Admin gỡ liên kết cũ trong Người dùng.',
    )
    const next = new URLSearchParams(searchParams.toString())
    next.delete('tg_link_error')
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname)
  }, [pathname, router, searchParams])

  return null
}

const START_PARAM_KEY = 'tg_start_param_handled'
const LINK_SYNCED_KEY = 'tg_link_synced'

const getClientInitData = () => getWebApp()?.initData?.trim() || ''
const getServerInitData = () => ''

function subscribeTelegram(onStoreChange: () => void) {
  if (typeof window === 'undefined') return () => {}
  const onLoad = () => onStoreChange()
  window.addEventListener('load', onLoad)
  let checks = 0
  const timer = window.setInterval(() => {
    checks += 1
    if (getClientInitData() || checks >= 30) {
      window.clearInterval(timer)
      if (getClientInitData()) onStoreChange()
    }
  }, 100)
  return () => {
    window.removeEventListener('load', onLoad)
    window.clearInterval(timer)
  }
}

export function TelegramProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const initData = useSyncExternalStore(subscribeTelegram, getClientInitData, getServerInitData)
  const [modalCount, setModalCount] = useState(0)
  const backHandlerRef = useRef<() => void>(() => {})

  const registerModalOpen = useCallback(() => {
    setModalCount((c) => c + 1)
    return () => setModalCount((c) => Math.max(0, c - 1))
  }, [])

  const hapticSelect = useCallback(() => {
    try {
      getWebApp()?.HapticFeedback?.selectionChanged?.()
    } catch {
      // Bỏ qua nếu thiết bị/phiên bản không hỗ trợ haptic.
    }
  }, [])

  useEffect(() => {
    const webApp = getWebApp()
    if (!initData || !webApp) return
    webApp.ready?.()
    webApp.expand?.()
    const root = document.documentElement
    root.dataset.tg = '1'

    // Người dùng chọn sáng/tối thì theo lựa chọn đó; chưa chọn thì theo Telegram.
    const applyTheme = () => {
      const telegramDark = webApp.colorScheme === 'dark'
      const choice = storedTheme()
      const isDark = choice ? choice === 'dark' : telegramDark
      root.classList.toggle('dark', isDark)
      // Màu của Telegram chỉ dùng khi cùng chế độ, nếu không chữ và nền sẽ lẫn nhau.
      const tp = isDark === telegramDark ? webApp.themeParams : undefined
      const background = tp?.secondary_bg_color || tp?.bg_color
      const card = tp?.section_bg_color || tp?.bg_color
      const colors: [string, string | undefined][] = [
        ['--background', background],
        ['--card', card],
        ['--popover', card],
        ['--foreground', tp?.text_color],
        ['--card-foreground', tp?.text_color],
        ['--popover-foreground', tp?.text_color],
        ['--muted-foreground', tp?.hint_color],
        ['--primary', tp?.button_color],
        ['--primary-foreground', tp?.button_text_color],
      ]
      for (const [name, value] of colors) {
        if (value) root.style.setProperty(name, value)
        else root.style.removeProperty(name)
      }
      try {
        const chrome =
          isDark === telegramDark
            ? 'secondary_bg_color'
            : getComputedStyle(root).getPropertyValue('--background').trim()
        webApp.setHeaderColor?.(chrome)
        webApp.setBackgroundColor?.(chrome)
      } catch {
        // Một số phiên bản Telegram cũ không hỗ trợ key màu ngữ nghĩa.
      }
    }

    applyTheme()

    const applyInsets = () => {
      const top = (webApp.safeAreaInset?.top ?? 0) + (webApp.contentSafeAreaInset?.top ?? 0)
      const bottom = (webApp.safeAreaInset?.bottom ?? 0) + (webApp.contentSafeAreaInset?.bottom ?? 0)
      root.style.setProperty('--tg-safe-top', `${top}px`)
      root.style.setProperty('--tg-safe-bottom', `${bottom}px`)
    }
    applyInsets()
    webApp.onEvent?.('themeChanged', applyTheme)
    window.addEventListener(THEME_CHANGE_EVENT, applyTheme)
    webApp.onEvent?.('safeAreaChanged', applyInsets)
    webApp.onEvent?.('contentSafeAreaChanged', applyInsets)

    const startParam = webApp.initDataUnsafe?.start_param
    if (startParam && pathname === '/' && !sessionStorage.getItem(START_PARAM_KEY)) {
      sessionStorage.setItem(START_PARAM_KEY, '1')
      const target = resolveTelegramStartParam(startParam)
      if (target !== '/') router.replace(target)
    }

    if (pathname === '/login') {
      sessionStorage.removeItem(LINK_SYNCED_KEY)
    } else if (!sessionStorage.getItem(LINK_SYNCED_KEY)) {
      sessionStorage.setItem(LINK_SYNCED_KEY, '1')
      fetch('/api/auth/telegram', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ initData }),
      }).catch(() => {
        sessionStorage.removeItem(LINK_SYNCED_KEY)
      })
    }

    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, applyTheme)
      webApp.offEvent?.('themeChanged', applyTheme)
      webApp.offEvent?.('safeAreaChanged', applyInsets)
      webApp.offEvent?.('contentSafeAreaChanged', applyInsets)
    }
  }, [initData, pathname, router])

  useEffect(() => {
    backHandlerRef.current = () => router.back()
  }, [router])

  useEffect(() => {
    const webApp = getWebApp()
    if (!initData || !webApp?.BackButton) return
    const bb = webApp.BackButton
    const onBack = () => backHandlerRef.current()
    const shouldShow = pathname !== '/' || modalCount > 0

    if (shouldShow) {
      bb.onClick(onBack)
      bb.show()
    } else {
      bb.hide()
    }
    return () => {
      bb.offClick(onBack)
    }
  }, [initData, modalCount, pathname])

  return (
    <TelegramContext.Provider value={{ isTelegram: Boolean(initData), initData, registerModalOpen, hapticSelect }}>
      <Suspense fallback={null}>
        <TelegramConflictNotice />
      </Suspense>
      {children}
    </TelegramContext.Provider>
  )
}
