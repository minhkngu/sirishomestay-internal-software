'use client'

import { useState } from 'react'
import { ArrowCounterClockwiseIcon as RotateCcw } from '@phosphor-icons/react/ssr'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { TelegramTemplateVar } from '@/lib/telegram/notifications'

export type TemplateDraft = {
  title: string
  variables: TelegramTemplateVar[]
  defaultTemplate: string
  /** Nội dung đang dùng, để mở sẵn trong ô sửa. */
  initial: string
  preview: (text: string) => string
  save: (text: string) => void
}

/** Gắn `key` theo mẫu đang sửa để ô nhập bắt đầu lại từ `initial`. */
export function TelegramTemplateDialog({
  draft,
  pending,
  onClose,
}: {
  draft: TemplateDraft
  pending: boolean
  onClose: () => void
}) {
  const [text, setText] = useState(draft.initial)
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Sửa mẫu tin nhắn: ${draft.title}`}
      description="Bấm vào thẻ biến bên dưới để chèn nhanh. Hỗ trợ thẻ HTML cơ bản như <b>in đậm</b>, <i>in nghiêng</i>."
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label>Chèn biến nhanh</Label>
          <div className="flex flex-wrap gap-1.5">
            {draft.variables.map((v) => (
              <button
                key={v.key}
                type="button"
                title={v.label}
                onClick={() =>
                  setText(
                    (prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') || !prev ? '' : ' '}{{${v.key}}}`,
                  )
                }
                className="rounded-md border border-border/80 bg-muted/50 px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/10 hover:text-primary"
              >
                + {v.label} <code className="text-xs text-muted-foreground">{`{{${v.key}}}`}</code>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tg-tpl-textarea">Nội dung mẫu</Label>
          <Textarea
            id="tg-tpl-textarea"
            rows={7}
            className="font-mono text-xs"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Xem trước (với dữ liệu mẫu)</Label>
          <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border/70 bg-muted/30 p-3 text-xs leading-relaxed">
            {draft.preview(text).replace(/<[^>]+>/g, '')}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setText(draft.defaultTemplate)}>
            <RotateCcw className="mr-1.5 size-3.5" />
            Khôi phục mặc định
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="button" disabled={pending || !text.trim()} onClick={() => draft.save(text)}>
              Lưu mẫu
            </Button>
          </div>
        </div>
      </div>
    </FormDialog>
  )
}
