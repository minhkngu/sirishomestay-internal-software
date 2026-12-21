'use client'

import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export type FormDialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'full'

const SIZE: Record<FormDialogSize, string> = {
  sm: 'sm:max-w-lg',
  md: 'sm:max-w-3xl',
  lg: 'sm:max-w-5xl',
  xl: 'sm:max-w-6xl',
  full: 'h-[94vh] w-[96vw] max-w-none sm:max-w-none',
}

/** Khung popup chung cho mọi thao tác thêm mới: tiêu đề, thân cuộn dọc, đóng bằng Esc hoặc nút đóng. */
export function FormDialog({
  title,
  description,
  open,
  onOpenChange,
  size = 'md',
  children,
}: {
  title: string
  description?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  size?: FormDialogSize
  children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn('max-h-[90dvh] w-[calc(100vw-1rem)] grid-rows-[auto_1fr] overflow-hidden sm:w-full', SIZE[size])}
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="min-h-0 -mx-1 overflow-y-auto px-1 py-0.5">{children}</div>
      </DialogContent>
    </Dialog>
  )
}
