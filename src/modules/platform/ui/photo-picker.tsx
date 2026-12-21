'use client'

import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

/**
 * Chọn ảnh để tải lên sau (khi bấm xác nhận), chưa gửi gì lên server.
 * Người dùng thấy tên ảnh đã chọn và bỏ được từng ảnh.
 */
export function PhotoPicker({
  id,
  label,
  files,
  onChange,
  hint,
  disabled,
}: {
  id: string
  label: string
  files: File[]
  onChange: (files: File[]) => void
  hint?: string
  disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? [])
          if (picked.length) onChange([...files, ...picked])
          e.target.value = ''
        }}
      />
      <div>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          {files.length ? 'Thêm ảnh' : 'Chọn ảnh'}
        </Button>
      </div>
      {files.length > 0 && (
        <ul className="space-y-1 text-sm">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{file.name}</span>
              <button
                type="button"
                disabled={disabled}
                className="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:underline"
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                Bỏ
              </button>
            </li>
          ))}
        </ul>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
