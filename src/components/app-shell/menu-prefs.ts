'use client'

import { useMemo, useSyncExternalStore } from 'react'
import { currentHref } from './nav-routes'

/** Số mục tối đa ghim xuống thanh dưới (ô còn lại là nút "Thêm"). */
export const MAX_TABS = 4

const DEFAULT_TABS = ['/', '/rooms', '/meters', '/incidents', '/invoices', '/contracts', '/facilities']

/** `tabs` là null khi người dùng chưa chọn, thanh dưới dùng mặc định. */
export type MenuPrefs = { tabs: string[] | null; hidden: string[] }

const DEFAULTS: MenuPrefs = { tabs: null, hidden: [] }

/** Chuỗi đường dẫn đã lưu, đổi đường cũ sang đích mới và bỏ trùng (giữ thứ tự). */
const strings = (value: unknown): string[] | null =>
  Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string').map(currentHref))] : null

/** Mục ẩn: ẩn đường cũ không có nghĩa là ẩn Khách hàng, nên bỏ hẳn đường cũ thay vì đổi sang đích mới. */
const hiddenStrings = (value: unknown): string[] | null =>
  Array.isArray(value)
    ? [...new Set(value.filter((v): v is string => typeof v === 'string' && currentHref(v) === v))]
    : null

export function parsePrefs(raw: string | null): MenuPrefs {
  if (!raw) return DEFAULTS
  try {
    const data = JSON.parse(raw) as { tabs?: unknown; hidden?: unknown }
    return { tabs: strings(data.tabs)?.slice(0, MAX_TABS) ?? null, hidden: hiddenStrings(data.hidden) ?? [] }
  } catch {
    return DEFAULTS
  }
}

/** Đường dẫn các mục trên thanh dưới, chỉ lấy mục người dùng được thấy. */
export function tabHrefs(prefs: MenuPrefs, allowed: string[]): string[] {
  if (prefs.tabs) return prefs.tabs.filter((href) => allowed.includes(href))
  const shown = allowed.filter((href) => !prefs.hidden.includes(href))
  return [...new Set([...DEFAULT_TABS.filter((href) => shown.includes(href)), ...shown])].slice(0, MAX_TABS)
}

/** Ghim hoặc bỏ ghim. Mục được ghim thì hiện lại trong menu; đã đủ chỗ thì giữ nguyên. */
export function toggleTab(prefs: MenuPrefs, href: string, allowed: string[]): MenuPrefs {
  const tabs = tabHrefs(prefs, allowed)
  if (tabs.includes(href)) return { ...prefs, tabs: tabs.filter((h) => h !== href) }
  if (tabs.length >= MAX_TABS) return prefs
  return { tabs: [...tabs, href], hidden: prefs.hidden.filter((h) => h !== href) }
}

/** Ẩn hoặc hiện một mục trong menu. Ẩn mục đang ghim thì bỏ ghim luôn. */
export function toggleHidden(prefs: MenuPrefs, href: string, allowed: string[]): MenuPrefs {
  if (prefs.hidden.includes(href)) return { ...prefs, hidden: prefs.hidden.filter((h) => h !== href) }
  return { tabs: tabHrefs(prefs, allowed).filter((h) => h !== href), hidden: [...prefs.hidden, href] }
}

const KEY = 'siris-menu'
const EVENT = 'siris-menu-change'
// Trình duyệt chặn lưu thì vẫn giữ lựa chọn cho phiên này.
let memory: string | null = null

function read() {
  try {
    return localStorage.getItem(KEY) ?? memory
  } catch {
    return memory
  }
}

export function saveMenuPrefs(prefs: MenuPrefs | null) {
  memory = prefs && JSON.stringify(prefs)
  try {
    if (memory) localStorage.setItem(KEY, memory)
    else localStorage.removeItem(KEY)
  } catch {
    // Không lưu được thì thôi, `memory` đã giữ.
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** Lựa chọn menu trên máy này. */
export function useMenuPrefs(): MenuPrefs {
  const raw = useSyncExternalStore(subscribe, read, () => null)
  return useMemo(() => parsePrefs(raw), [raw])
}
