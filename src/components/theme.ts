'use client'

import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

/** Lựa chọn của người dùng, giữ trên máy. Đoạn script trong `src/app/layout.tsx` đọc cùng khoá này. */
const STORAGE_KEY = 'siris-theme'
export const THEME_CHANGE_EVENT = 'siris-theme-change'

export function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'dark' || value === 'light' ? value : null
  } catch {
    return null
  }
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Trình duyệt chặn lưu: vẫn đổi cho phiên này.
  }
  document.documentElement.classList.toggle('dark', theme === 'dark')
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
}

// Theo dõi class trên <html> vì Telegram cũng đổi nó.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'),
    () => 'light',
  )
}
