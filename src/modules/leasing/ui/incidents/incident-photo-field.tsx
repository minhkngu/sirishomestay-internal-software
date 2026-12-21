'use client'

import { XIcon } from '@phosphor-icons/react/ssr'
import Image from 'next/image'
import { useEffect, useMemo, useRef } from 'react'
import { Button } from '@/components/ui/button'

/** Số ảnh tối đa khi báo sự cố (cùng mức gửi Telegram một lượt). */
export const INCIDENT_FORM_MAX_PHOTOS = 10

/**
 * Chọn ảnh sự cố ngay lúc báo: ảnh giữ trong trình duyệt, hiện hình nhỏ để xem lại và bỏ từng ảnh,
 * chỉ tải lên sau khi sự cố đã được tạo.
 */
export function IncidentPhotoField({
  files,
  onChange,
  disabled,
}: {
  files: File[]
  onChange: (files: File[]) => void
  disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  const full = files.length >= INCIDENT_FORM_MAX_PHOTOS

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium">
          Ảnh sự cố (tuỳ chọn){files.length > 0 && ` · ${files.length}/${INCIDENT_FORM_MAX_PHOTOS}`}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || full}
          onClick={() => input.current?.click()}
        >
          {files.length ? 'Thêm ảnh' : 'Chọn ảnh'}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="Chọn ảnh sự cố"
        disabled={disabled}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'))
          if (picked.length) onChange([...files, ...picked].slice(0, INCIDENT_FORM_MAX_PHOTOS))
          e.target.value = ''
        }}
      />
      {files.length === 0 ? (
        <p className="text-xs text-muted-foreground">Chụp hoặc chọn ảnh chỗ hỏng để người xử lý nắm tình hình.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="relative size-16 overflow-hidden rounded-lg border border-border/70"
            >
              <Image src={urls[index]} alt={file.name} fill unoptimized sizes="64px" className="object-cover" />
              <button
                type="button"
                disabled={disabled}
                aria-label={`Bỏ ảnh ${file.name}`}
                className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                <XIcon className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
