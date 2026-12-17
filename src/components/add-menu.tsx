'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Cụm nút "thêm" đầu trang. Máy tính giữ nguyên các nút; điện thoại gom vào một nút + nổi, bấm mới hiện
 * menu chọn việc (bố cục ở globals.css). Nút vẫn nằm nguyên trong cây nên popup riêng của nó chạy như cũ.
 */
export function AddMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <div
        ref={menu}
        data-add-menu
        data-open={open || undefined}
        className="flex flex-wrap items-center gap-2"
        onClick={(e) => {
          // Popup của nút nằm ngoài menu nhưng sự kiện vẫn nổi lên đây: chỉ đóng khi bấm đúng trong menu.
          const target = e.target as Element
          if (e.currentTarget.contains(target) && target.closest('a, button')) setOpen(false)
        }}
      >
        {children}
      </div>
      {open && <div data-add-menu-backdrop aria-hidden="true" className="md:hidden" onClick={() => setOpen(false)} />}
      <button
        type="button"
        data-add-menu-toggle
        aria-label="Thêm mới"
        aria-expanded={open}
        className="md:hidden"
        onClick={() => {
          const items = menu.current?.querySelectorAll<HTMLElement>('a, button')
          // Chỉ có một việc thì làm luôn, khỏi mở menu.
          if (items?.length === 1) items[0].click()
          else setOpen(!open)
        }}
      />
    </>
  )
}
