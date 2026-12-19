'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { renderTelegramTemplate, TELEGRAM_EVENT_META } from '@/lib/telegram/notifications'
import { cn } from '@/lib/utils'
import {
  NEXT_ACTOR_LABELS,
  NOTICE_EVENTS,
  NOTICE_HEADINGS,
  NOTICE_LABELS,
  TEMPLATE_MAX,
  type NoticeEvent,
  type NoticeRule,
} from '../domain/approval-settings'
import { saveApprovalSettingsAction } from '../server/settings/actions'
import type { ApprovalSettingsPage } from '../server/settings/service'

type Person = ApprovalSettingsPage['people'][number]

const META = TELEGRAM_EVENT_META.payment_request
const SAMPLE = Object.fromEntries(META.variables.map((v) => [v.key, v.sample]))
// Dòng đầu viết thẳng trong mẫu của từng lúc nên không cần chèn.
const VARIABLES = META.variables.filter((v) => v.key !== 'tieu_de_tin')

const PREVIEW_EXTRA: Record<NoticeEvent, string> = {
  pending: 'Đã có báo giá',
  approved: 'Duyệt bởi: (người duyệt)',
  returned: 'Lý do: (người từ chối ghi)',
  paid: 'Chi bởi: (người chi)',
}

const defaultTemplate = (event: NoticeEvent) => META.defaultTemplate.replace('{{tieu_de_tin}}', NOTICE_HEADINGS[event])

/** Tin như người nhận thấy, bỏ thẻ định dạng của Telegram. */
const preview = (template: string, event: NoticeEvent) =>
  renderTelegramTemplate(template, { ...SAMPLE, tieu_de_tin: NOTICE_HEADINGS[event], ghi_chu: PREVIEW_EXTRA[event] })
    .replace(/<\/?(b|i|u)>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Tick({
  label,
  note,
  checked,
  disabled,
  inline,
  onChange,
}: {
  label: string
  note?: string
  checked: boolean
  disabled?: boolean
  /** Ghi chú nằm cùng hàng, canh phải (dùng cho danh sách người). */
  inline?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-2 text-sm',
        inline ? 'items-center rounded-lg px-2 py-1.5 hover:bg-muted/50' : 'items-start',
        disabled && 'cursor-default text-muted-foreground hover:bg-transparent',
      )}
    >
      <Checkbox
        className={inline ? undefined : 'mt-0.5'}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
      {inline ? (
        <>
          <span className="min-w-0 flex-1 leading-tight">{label}</span>
          {note && <span className="shrink-0 text-xs text-muted-foreground">{note}</span>}
        </>
      ) : (
        <span>
          {label}
          {note && <span className="block text-xs text-muted-foreground">{note}</span>}
        </span>
      )}
    </label>
  )
}

export function ApprovalSettingsForm({ data }: { data: ApprovalSettingsPage }) {
  const { pending, error, ok, run } = useRun()
  const [settings, setSettings] = useState(data.settings)
  const [drafts, setDrafts] = useState(
    () =>
      Object.fromEntries(
        NOTICE_EVENTS.map((e) => [e, data.settings.events[e].template || defaultTemplate(e)]),
      ) as Record<NoticeEvent, string>,
  )
  const [rights, setRights] = useState<Record<string, { approve: boolean; pay: boolean }>>({})
  const [event, setEvent] = useState<NoticeEvent>('pending')
  const templateRef = useRef<HTMLTextAreaElement>(null)

  const rightsOf = (p: Person) => rights[p.id] ?? { approve: p.approve, pay: p.pay }
  const changed = data.people
    .map((p) => ({ userId: p.id, ...rightsOf(p), old: p }))
    .filter((p) => p.approve !== p.old.approve || p.pay !== p.old.pay)
    .map(({ userId, approve, pay }) => ({ userId, approve, pay }))
  const setRule = (key: NoticeEvent, patch: Partial<NoticeRule>) =>
    setSettings((s) => ({ ...s, events: { ...s.events, [key]: { ...s.events[key], ...patch } } }))

  const rule = settings.events[event]
  const draft = drafts[event]
  const setDraft = (text: string) => setDrafts((d) => ({ ...d, [event]: text }))
  const actorsOf = (key: NoticeEvent) =>
    data.people
      .filter((p) => (key === 'pending' ? rightsOf(p).approve : rightsOf(p).pay))
      .map((p) => (p.telegram ? p.name : `${p.name} (chưa có Telegram)`))
      .join(', ')

  const groupValue = !rule.topic ? 'none' : (rule.groupId ?? 'rule')
  const groupItems = [
    { value: 'none', label: 'Không gửi vào nhóm' },
    { value: 'rule', label: `Theo quy tắc Telegram: ${data.ruleTargets || 'chưa có quy tắc nào bật'}` },
    ...data.groups.map((g) => ({ value: g.id, label: g.label })),
  ]
  if (!groupItems.some((i) => i.value === groupValue))
    groupItems.push({ value: groupValue, label: 'Nhóm đã bị xoá hoặc tắt' })

  /** Nơi nhận của từng lúc, viết ngắn để hiện thành thẻ nhỏ trên nút chọn. */
  const targets = (key: NoticeEvent) => {
    const r = settings.events[key]
    return [
      r.topic && (r.groupId ? (data.groups.find((g) => g.id === r.groupId)?.label ?? 'Nhóm đã xoá') : 'Nhóm'),
      r.creator && 'Người gửi',
      r.next && NEXT_ACTOR_LABELS[key],
      r.userIds.length > 0 && `+${r.userIds.length} người`,
    ].filter((x): x is string => Boolean(x))
  }

  const insert = (key: string) => {
    const el = templateRef.current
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
    const events = Object.fromEntries(
      NOTICE_EVENTS.map((key) => {
        const text = drafts[key].trim()
        const template = !text || text === defaultTemplate(key) ? '' : text
        return [key, { ...settings.events[key], template }]
      }),
    )
    run(() => saveApprovalSettingsAction({ settings: { ...settings, events }, people: changed }))
  }

  return (
    <div className="max-w-4xl space-y-4">
      <Section title="Người duyệt và người chi">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nhân viên</TableHead>
              <TableHead className="text-center">Duyệt chi</TableHead>
              <TableHead className="text-center">Chi tiền</TableHead>
              <TableHead>Telegram</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.people.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="whitespace-normal">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground">{p.facilities || 'Chưa gán cơ sở'}</div>
                </TableCell>
                {(['approve', 'pay'] as const).map((key) => (
                  <TableCell key={key} className="text-center">
                    <Checkbox
                      className="mx-auto"
                      aria-label={`${p.name}: ${key === 'approve' ? 'Duyệt chi' : 'Chi tiền'}`}
                      checked={rightsOf(p)[key]}
                      disabled={p.isAdmin || !data.canManagePeople}
                      onCheckedChange={(checked) =>
                        setRights((r) => ({ ...r, [p.id]: { ...rightsOf(p), [key]: checked } }))
                      }
                    />
                  </TableCell>
                ))}
                <TableCell className={cn(!p.telegram && 'text-muted-foreground')}>
                  {p.telegram ?? 'Chưa liên kết'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="text-xs text-muted-foreground">
          {data.canManagePeople
            ? 'Quản trị viên luôn có cả hai quyền. Người khác chỉ duyệt, chi được phiếu thuộc cơ sở được gán.'
            : 'Chỉ quản trị viên đổi được người duyệt, người chi.'}
        </p>
      </Section>

      <Section title="Tin Telegram">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {NOTICE_EVENTS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === event}
              className={cn(
                'flex min-h-20 cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left transition-colors',
                key === event
                  ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                  : 'border-border hover:bg-muted/50',
              )}
              onClick={() => setEvent(key)}
            >
              <span className="text-sm font-medium leading-tight">{NOTICE_LABELS[key]}</span>
              <span className="flex flex-wrap gap-1">
                {targets(key).length ? (
                  targets(key).map((label) => (
                    <span key={label} className="rounded-full bg-muted px-2 py-0.5 text-[11px] leading-none">
                      {label}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground">Không gửi</span>
                )}
              </span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-border p-3">
            <Label htmlFor="approval-group">Gửi vào nhóm</Label>
            <Select
              value={groupValue}
              onValueChange={(v) =>
                v && setRule(event, { topic: v !== 'none', groupId: v === 'none' || v === 'rule' ? null : v })
              }
              items={groupItems}
            >
              <SelectTrigger id="approval-group" aria-label="Gửi vào nhóm" className="w-full min-w-0">
                <SelectValue>{groupItems.find((i) => i.value === groupValue)?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {groupItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {groupValue === 'rule'
                ? 'Quy tắc có mẫu riêng thì nhóm nhận theo mẫu đó, trừ khi bạn sửa mẫu ở dưới.'
                : 'Thêm nhóm, topic ở mục Nhóm & nút gửi thủ công.'}
            </p>
          </div>

          <div role="group" aria-labelledby="notice-private" className="space-y-3 rounded-xl border border-border p-3">
            <p id="notice-private" className="text-sm font-medium">
              Nhắn riêng cho
            </p>
            <div className="space-y-2">
              <Tick
                label="Người gửi phiếu"
                checked={rule.creator}
                onChange={(creator) => setRule(event, { creator })}
              />
              {NEXT_ACTOR_LABELS[event] && (
                <Tick
                  label={NEXT_ACTOR_LABELS[event]}
                  note={actorsOf(event) || 'Chưa chọn ai ở bảng trên'}
                  checked={rule.next}
                  onChange={(next) => setRule(event, { next })}
                />
              )}
            </div>
            <div className="space-y-1 border-t border-border/60 pt-2">
              <p className="px-2 text-xs font-medium text-muted-foreground">
                Người cụ thể{rule.userIds.length > 0 && ` · đã chọn ${rule.userIds.length}`}
              </p>
              <div className="max-h-44 overflow-y-auto">
                {data.people.map((p) => {
                  const checked = rule.userIds.includes(p.id)
                  return (
                    <Tick
                      key={p.id}
                      inline
                      label={p.name}
                      note={p.telegram ?? 'Chưa liên kết'}
                      checked={checked}
                      disabled={!p.telegram && !checked}
                      onChange={(on) =>
                        setRule(event, {
                          userIds: on ? [...rule.userIds, p.id] : rule.userIds.filter((id) => id !== p.id),
                        })
                      }
                    />
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="notice-template">Mẫu tin · {NOTICE_LABELS[event]}</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={draft === defaultTemplate(event)}
                onClick={() => setDraft(defaultTemplate(event))}
              >
                Dùng mẫu mặc định
              </Button>
            </div>
            <Textarea
              id="notice-template"
              ref={templateRef}
              maxLength={TEMPLATE_MAX}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {VARIABLES.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  title={`{{${v.key}}}`}
                  className="cursor-pointer rounded-full border border-border px-2 py-0.5 text-xs hover:bg-muted"
                  onClick={() => insert(v.key)}
                >
                  + {v.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Bọc chữ trong &lt;b&gt;…&lt;/b&gt; để in đậm. Số tài khoản không bao giờ gửi lên Telegram.
            </p>
          </div>
          <div className="space-y-1.5 self-start rounded-xl bg-muted/50 p-3">
            <p className="rounded-xl bg-card p-3 text-[13px] leading-relaxed whitespace-pre-line">
              {preview(draft, event)}
            </p>
            {[...(event === 'pending' ? ['✅ Duyệt', '❌ Từ chối'] : []), 'Mở phiếu'].map((label) => (
              <div key={label} className="rounded-lg border border-border bg-card py-1.5 text-center text-xs">
                {label}
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Nhắn riêng chỉ tới được người đã liên kết Telegram. Bị từ chối mà không nhắn riêng được người gửi thì bot nhắc
          tên trong nhóm.
        </p>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Label htmlFor="resend-hours">Gửi duyệt lại cách nhau</Label>
          <Input
            id="resend-hours"
            className="w-20"
            inputMode="numeric"
            value={settings.resendHours || ''}
            onChange={(e) =>
              setSettings((s) => ({ ...s, resendHours: Number(e.target.value.replace(/\D/g, '')) || 0 }))
            }
          />
          giờ
        </div>
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Msg error={error} ok={ok} />
        </div>
        <Button disabled={pending} onClick={save}>
          Lưu cấu hình duyệt chi
        </Button>
      </div>
    </div>
  )
}
