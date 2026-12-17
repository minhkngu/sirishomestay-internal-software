'use client'

import type { ReactNode } from 'react'
import { CaretDownIcon as ChevronDown } from '@phosphor-icons/react/ssr'
import { PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

/**
 * Ô mở popover để chọn mục, dùng bên trong `Popover`. Nút mở phủ kín ô và nằm dưới nội dung,
 * nên nút "Bỏ" trên từng thẻ là nút anh em với nó: HTML không cho đặt nút trong nút.
 */
export function PickerField({
  label,
  open,
  disabled,
  children,
}: {
  label: string
  open: boolean
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={cn('relative flex min-h-9 w-full items-center gap-2 px-2.5 py-1 text-sm', disabled && 'opacity-60')}
    >
      <PopoverTrigger
        type="button"
        aria-label={label}
        disabled={disabled}
        className="absolute inset-0 rounded-md border border-input shadow-xs transition-colors hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed"
      />
      {/* Bấm xuyên qua chữ xuống nút mở; riêng các nút trên thẻ vẫn bấm được. */}
      <span className="pointer-events-none relative flex min-w-0 flex-1 flex-wrap items-center gap-1 [&_button]:pointer-events-auto">
        {children}
      </span>
      <ChevronDown
        className={cn(
          'pointer-events-none relative size-4 shrink-0 text-muted-foreground transition-transform',
          open && 'rotate-180',
        )}
      />
    </div>
  )
}
