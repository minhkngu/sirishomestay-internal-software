'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { CheckIcon as Check, UsersThreeIcon as UsersGroup } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { saveTelegramShareSettingsAction } from '../actions'
import type { TelegramGroupRow } from '../server/telegram-notifications'
import type { TelegramShareSettings } from '../server/telegram/share'

const PLACEHOLDERS = [
  { token: '{tieu_de}', desc: 'Tên trang' },
  { token: '{link}', desc: 'Tiêu đề gắn link' },
  { token: '{ghi_chu}', desc: 'Ghi chú' },
  { token: '{nguoi_gui}', desc: 'Người chia sẻ' },
] as const

export function TelegramShareSettingsCard({
  initial,
  groups,
}: {
  initial: TelegramShareSettings
  groups: TelegramGroupRow[]
}) {
  const [enabled, setEnabled] = useState(initial.enabled)
  const [template, setTemplate] = useState(initial.template)
  const [allowedGroupIds, setAllowedGroupIds] = useState<string[]>(initial.allowedGroupIds)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()

  const activeGroups = groups.filter((g) => g.isActive)

  const toggleGroup = (id: string) => {
    setAllowedGroupIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const insertToken = (token: string) => {
    setTemplate((prev) => (prev ? `${prev} ${token}` : token))
  }

  const preview = (template || '📤 {link} — {ghi_chu} · {nguoi_gui}')
    .replace(/\{link\}/g, 'Mua hàng')
    .replace(/\{tieu_de\}/g, 'Mua hàng')
    .replace(/\{ghi_chu\}/g, 'Kiểm tra giúp')
    .replace(/\{nguoi_gui\}/g, 'Admin')

  const save = () => {
    start(async () => {
      setError('')
      const r = await saveTelegramShareSettingsAction({ enabled, template, allowedGroupIds })
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success('Đã lưu cài đặt chia sẻ nhanh qua Telegram')
    })
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Chia sẻ nhanh từng dòng qua Telegram</h2>
          <p className="text-xs text-muted-foreground">
            Cấu hình nút chia sẻ link gắn ở từng dòng dữ liệu, mẫu tin nhắn 1 dòng và nhóm được phép nhận.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 bg-background px-3 py-1.5 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="size-4 cursor-pointer accent-primary"
          />
          <span className="font-medium">{enabled ? 'Đang bật' : 'Đang tắt'}</span>
        </label>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tg-share-template">Mẫu tin chia sẻ</Label>
        <Input
          id="tg-share-template"
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          placeholder="📤 {link} — {ghi_chu} · {nguoi_gui}"
        />
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-xs text-muted-foreground">Chèn biến:</span>
          {PLACEHOLDERS.map((p) => (
            <button
              key={p.token}
              type="button"
              onClick={() => insertToken(p.token)}
              className="cursor-pointer rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-xs text-foreground transition-colors hover:bg-muted"
            >
              <code>{p.token}</code> <span className="text-muted-foreground">({p.desc})</span>
            </button>
          ))}
        </div>
        <p className="rounded-lg bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Xem trước:</span> {preview}
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label>Nhóm được phép chia sẻ</Label>
          <span className="text-xs text-muted-foreground">
            {allowedGroupIds.length === 0
              ? 'Đang cho phép tất cả nhóm đã duyệt'
              : `Đang giới hạn ${allowedGroupIds.length} nhóm`}
          </span>
        </div>
        {activeGroups.length === 0 ? (
          <p className="text-xs text-muted-foreground">Chưa có nhóm Telegram nào đang bật.</p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {activeGroups.map((g) => {
              const picked = allowedGroupIds.includes(g.id)
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => toggleGroup(g.id)}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                    picked
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border/70 bg-background text-foreground hover:bg-muted/40',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <UsersGroup className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{g.title}</span>
                  </span>
                  <span
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded border',
                      picked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background',
                    )}
                  >
                    {picked && <Check className="size-3" />}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <Button type="button" disabled={pending} onClick={save}>
          Lưu cài đặt chia sẻ
        </Button>
      </div>
    </section>
  )
}
