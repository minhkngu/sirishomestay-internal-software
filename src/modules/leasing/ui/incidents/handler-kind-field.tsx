'use client'

import type { ReactNode } from 'react'

export type HandlerKind = 'staff' | 'external'

const KINDS: { value: HandlerKind; label: string }[] = [
  { value: 'staff', label: 'Nhân viên' },
  { value: 'external', label: 'Bên ngoài' },
]

/**
 * Người xử lý sự cố: chọn một trong hai loại, rồi chọn người ở loại đó.
 * Nhân viên: tài khoản trong hệ thống. Bên ngoài: thợ, nhà cung cấp trong danh bạ Liên hệ.
 * Không có quyền Liên hệ (`allowExternal` false) thì chỉ còn nhân viên, không hiện nút chọn loại.
 */
export function HandlerKindField({
  kind,
  onKindChange,
  allowExternal,
  staff,
  external,
}: {
  kind: HandlerKind
  onKindChange: (k: HandlerKind) => void
  allowExternal: boolean
  staff: ReactNode
  external: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium">Người xử lý</span>
        {allowExternal && (
          <div
            role="radiogroup"
            aria-label="Loại người xử lý"
            className="inline-flex rounded-lg border border-border/70 p-0.5"
          >
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="radio"
                aria-checked={kind === k.value}
                onClick={() => kind !== k.value && onKindChange(k.value)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none ${
                  kind === k.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/60'
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {kind === 'external' && allowExternal ? external : staff}
    </div>
  )
}
