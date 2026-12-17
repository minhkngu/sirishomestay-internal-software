'use client'

import { useEffect, useRef } from 'react'

/**
 * Bảng có thuộc tính `data-cards` chuyển thành thẻ dưới `lg` (CSS ở globals.css, khối "table-cards").
 * `<CardLabels />` đặt ngay sau bảng, gắn `data-label` cho từng ô theo chữ ở tiêu đề cột để CSS hiện nhãn.
 * Gắn nhãn từ trong cây của bảng để effect chỉ chạy sau khi phần đó đã hydrate (gắn từ app shell gây lệch HTML).
 */
function label(table: HTMLTableElement) {
  const heads = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent?.trim() ?? '')
  for (const row of table.querySelectorAll('tbody tr')) {
    const cells = Array.from(row.children)
    cells.forEach((cell, i) => {
      if (cell.tagName !== 'TD') return
      // Cột "Thao tác" chỉ có nút, không cần nhãn khi thành thẻ.
      const head = heads[i] ?? ''
      const text = head === 'Thao tác' ? '' : head
      // Trên điện thoại ô trống hoặc chỉ có dấu gạch được ẩn cho đỡ rối.
      const blank = ['', '—'].includes(cell.textContent?.trim() ?? '')
      cell.toggleAttribute('data-blank', blank && !cell.querySelector('input, button, a, img, svg'))
      if (cell.getAttribute('data-label') !== text) cell.setAttribute('data-label', text)
    })
  }
}

export function CardLabels() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const root = ref.current?.parentElement
    if (!root) return
    const run = () => root.querySelectorAll<HTMLTableElement>('table[data-cards]').forEach(label)
    run()
    const observer = new MutationObserver(run)
    observer.observe(root, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])
  return <span ref={ref} hidden />
}

/** Ô số đang focus: lăn chuột trên trang không được đổi giá trị ô. */
export function TableCards() {
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const el = document.activeElement
      if (el instanceof HTMLInputElement && el.type === 'number' && e.target === el) el.blur()
    }
    document.addEventListener('wheel', onWheel, { passive: true })
    return () => document.removeEventListener('wheel', onWheel)
  }, [])
  return null
}
