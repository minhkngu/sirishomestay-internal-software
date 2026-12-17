'use client'

import { CaretLeftIcon as ChevronLeft, CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { RowDeleteButton } from '@/components/row-actions'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { deleteFileAction } from '../server/files/actions'

type Photo = { id: string; name?: string }

export function AttachmentPhotos({
  photos,
  readOnly = false,
  onDeleted,
  compact = false,
}: {
  photos: Photo[]
  readOnly?: boolean
  onDeleted?: () => void
  /** Chỉ ảnh nhỏ bấm để phóng to, dùng trong ô bảng. */
  compact?: boolean
}) {
  const pathname = usePathname()
  const [viewingIndex, setViewingIndex] = useState<number | null>(null)
  const [toDelete, setToDelete] = useState<Photo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const activeIndex = viewingIndex !== null && photos.length > 0 ? Math.min(viewingIndex, photos.length - 1) : null
  const activePhoto = activeIndex !== null ? photos[activeIndex] : null
  const activeName = activePhoto && activeIndex !== null ? activePhoto.name || `Ảnh ${activeIndex + 1}` : ''

  useEffect(() => {
    if (activeIndex === null || photos.length <= 1) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') setViewingIndex((i) => (i !== null && i > 0 ? i - 1 : i))
      else if (e.key === 'ArrowRight') setViewingIndex((i) => (i !== null && i < photos.length - 1 ? i + 1 : i))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeIndex, photos.length])

  function remove(photo: Photo) {
    setError(null)
    start(async () => {
      const result = await deleteFileAction(photo.id, pathname)
      if (!result.ok) setError(result.error)
      else onDeleted?.()
    })
  }

  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {photos.length > 0 && (
        <ul className={cn('flex flex-wrap', compact ? 'gap-1.5' : 'gap-3')}>
          {photos.map((photo, index) => {
            const name = photo.name || `Ảnh ${index + 1}`
            const url = `/api/files/${photo.id}`
            return (
              <li key={photo.id} className={compact ? 'w-10' : 'w-24'}>
                <button
                  type="button"
                  aria-label={`Phóng to ${name}`}
                  onClick={() => setViewingIndex(index)}
                  className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Image src={`${url}?thumb=1`} alt={name} fill unoptimized className="object-cover" />
                </button>
                {!compact && (
                  <div className="mt-1 flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={name}>
                      {name}
                    </span>
                    {!readOnly && (
                      <RowDeleteButton
                        label={`Xoá ảnh ${name}`}
                        disabled={pending}
                        onClick={() => setToDelete(photo)}
                      />
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <Dialog open={activePhoto !== null} onOpenChange={(open) => !open && setViewingIndex(null)}>
        <DialogContent className="sm:max-w-4xl">
          {activePhoto && activeIndex !== null && (
            <>
              <DialogHeader className="pr-9">
                <DialogTitle className="break-all">{activeName}</DialogTitle>
                {photos.length > 1 && (
                  <DialogDescription>
                    {activeIndex + 1} / {photos.length}
                  </DialogDescription>
                )}
              </DialogHeader>
              <div className="flex items-center gap-2">
                {photos.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Ảnh trước"
                    disabled={activeIndex === 0}
                    onClick={() => setViewingIndex(activeIndex - 1)}
                  >
                    <ChevronLeft className="size-5" />
                  </Button>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư đã nén và có tỷ lệ tùy ý */}
                <img
                  src={`/api/files/${activePhoto.id}`}
                  alt={activeName}
                  className="mx-auto max-h-[75dvh] min-w-0 flex-1 rounded-md object-contain"
                />
                {photos.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Ảnh sau"
                    disabled={activeIndex === photos.length - 1}
                    onClick={() => setViewingIndex(activeIndex + 1)}
                  >
                    <ChevronRight className="size-5" />
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null)
        }}
        title="Xoá ảnh?"
        description="Ảnh sẽ bị xoá khỏi hồ sơ này."
        confirmLabel="Xoá ảnh"
        destructive
        onConfirm={() => {
          if (toDelete) remove(toDelete)
        }}
      />
    </>
  )
}
