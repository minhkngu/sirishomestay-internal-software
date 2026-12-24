'use client'

import { useEffect, useRef, useState } from 'react'
import { MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { setListParams, useListParam } from '@/components/list/use-list-params'

/**
 * Thanh tìm kiếm của danh sách Khách hàng. Bộ lọc nâng cao (loại khách, tình trạng ở, hồ sơ…) nằm trong nút "Bộ lọc"
 * (`trailing`) và đóng sẵn; chỉ giữ lại lọc toà, phòng (`leading`) như các danh sách khác.
 */
export function TenantSearch({ leading, trailing }: { leading?: React.ReactNode; trailing?: React.ReactNode }) {
  const urlQ = useListParam('q') ?? ''
  const [q, setQ] = useState(urlQ)
  const [prevUrlQ, setPrevUrlQ] = useState(urlQ)
  // URL đổi từ ngoài (bấm lại menu, mở link khác): ô tìm theo URL
  if (urlQ !== prevUrlQ) {
    setPrevUrlQ(urlQ)
    setQ(urlQ)
  }
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => setListParams({ q }), 300)
    return () => clearTimeout(t)
  }, [q])

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <div className="relative min-w-52 flex-1 max-md:basis-full">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm tên, SĐT, passport, CCCD…"
          className="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-[13px] text-foreground outline-none transition-[border-color,background-color] placeholder:text-muted-foreground/80 focus:border-ring focus:ring-2 focus:ring-ring/20"
        />
      </div>
      <div data-filters className="contents">
        {leading}
        {trailing}
      </div>
    </div>
  )
}
