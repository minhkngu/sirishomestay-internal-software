'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { renderTelegramTemplate, TELEGRAM_EVENT_META } from '@/lib/telegram/notifications'
import { CORRECTION_TEMPLATE_MAX, type CorrectionNotice } from '../domain/correction-notice'
import { saveCorrectionNoticeAction } from '../actions'

const META = TELEGRAM_EVENT_META.attendance_request
const SAMPLE = Object.fromEntries(META.variables.map((v) => [v.key, v.sample]))

/** Tin như người duyệt thấy, bỏ thẻ định dạng của Telegram. */
const preview = (template: string) =>
  renderTelegramTemplate(template, SAMPLE)
    .replace(/<\/?(b|i|u)>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

/** Mẫu tin gửi thẳng người duyệt khi có yêu cầu sửa chấm công. */
export function CorrectionNoticeEditor({ initial, canEdit }: { initial: CorrectionNotice; canEdit: boolean }) {
  const { pending, error, ok, run } = useRun()
  const [draft, setDraft] = useState(initial.template || META.defaultTemplate)
  const ref = useRef<HTMLTextAreaElement>(null)

  const insert = (key: string) => {
    const el = ref.current
    const from = el?.selectionStart ?? draft.length
    const to = el?.selectionEnd ?? draft.length
    const token = `{{${key}}}`
    setDraft(draft.slice(0, from) + token + draft.slice(to))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(from + token.length, from + token.length)
    })
  }

  const save = () => {
    const text = draft.trim()
    run(() => saveCorrectionNoticeAction({ template: !text || text === META.defaultTemplate ? '' : text }))
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Mẫu tin gửi người duyệt</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="correction-template">Nội dung tin</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canEdit || draft === META.defaultTemplate}
              onClick={() => setDraft(META.defaultTemplate)}
            >
              Dùng mẫu mặc định
            </Button>
          </div>
          <Textarea
            id="correction-template"
            ref={ref}
            rows={8}
            maxLength={CORRECTION_TEMPLATE_MAX}
            value={draft}
            disabled={!canEdit}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex flex-wrap gap-1.5">
            {META.variables.map((v) => (
              <button
                key={v.key}
                type="button"
                title={`{{${v.key}}}`}
                disabled={!canEdit}
                className="cursor-pointer rounded-full border border-border px-2 py-0.5 text-xs hover:bg-muted disabled:cursor-not-allowed"
                onClick={() => insert(v.key)}
              >
                + {v.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Bọc chữ trong &lt;b&gt;…&lt;/b&gt; để in đậm.</p>
        </div>
        <div className="space-y-1.5 self-start rounded-xl bg-muted/50 p-3">
          <p className="rounded-xl bg-card p-3 text-[13px] leading-relaxed whitespace-pre-line">{preview(draft)}</p>
          {['✅ Duyệt', '❌ Từ chối'].map((label) => (
            <div key={label} className="rounded-lg border border-border bg-card py-1.5 text-center text-xs">
              {label}
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Msg error={error} ok={ok} />
        </div>
        {canEdit && (
          <Button disabled={pending} onClick={save}>
            Lưu mẫu tin
          </Button>
        )}
      </div>
    </section>
  )
}
