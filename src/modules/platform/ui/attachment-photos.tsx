'use client'

import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useState, useTransition } from 'react'
import { RowDeleteButton } from '@/components/row-actions'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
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
  const [toDelete, setToDelete] = useState<Photo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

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
                <Dialog>
                  <DialogTrigger
                    aria-label={`Phóng to ${name}`}
                    className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Image src={`${url}?thumb=1`} alt={name} fill unoptimized className="object-cover" />
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-4xl">
                    <DialogHeader className="pr-9">
                      <DialogTitle className="break-all">{name}</DialogTitle>
                    </DialogHeader>
                    {/* eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư đã nén và có tỷ lệ tùy ý */}
                    <img src={url} alt={name} className="mx-auto max-h-[75dvh] max-w-full rounded-md object-contain" />
                  </DialogContent>
                </Dialog>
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
