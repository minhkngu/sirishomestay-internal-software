'use client'

import { CaretLeftIcon as ChevronLeft, CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import { useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'

/** Khung xem ảnh lớn có mũi tên trái phải. */
export function PhotoViewer({
  photos,
  start,
  open,
  onOpenChange,
}: {
  photos: { id: string; name: string }[]
  start: number
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [i, setI] = useState(start)
  const photo = photos[i]
  if (!photo) return null
  return (
    <FormDialog
      title={photo.name || `Ảnh ${i + 1}`}
      description={`${i + 1}/${photos.length}`}
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
    >
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Ảnh trước" disabled={i === 0} onClick={() => setI(i - 1)}>
          <ChevronLeft className="size-5" />
        </Button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/files/${photo.id}`}
          alt={photo.name || `Ảnh ${i + 1}`}
          className="max-h-[70vh] min-w-0 flex-1 object-contain"
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Ảnh sau"
          disabled={i === photos.length - 1}
          onClick={() => setI(i + 1)}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>
    </FormDialog>
  )
}
