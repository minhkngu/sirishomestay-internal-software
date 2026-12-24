'use client'

import { Fragment, useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import {
  ArrowsClockwiseIcon as Refresh,
  AtIcon as AtSign,
  LinkSimpleIcon as Link2,
  PaperPlaneTiltIcon as Send,
} from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { RowDeleteButton, RowEditButton, RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { formatDateVN, formatTimeVN, todayVN } from '@/domain/dates'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'
import { cn } from '@/lib/utils'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { IncidentPeek } from './incident-peek'
import {
  addIncidentCommentAction,
  deleteIncidentCommentAction,
  listIncidentCommentsAction,
  listIncidentMentionableAction,
  listIncidentRefOptionsAction,
  updateIncidentCommentAction,
} from '../../server/incidents/actions'

export type IncidentThreadComment = Comment
type Comment = {
  id: string
  kind: 'message' | 'status'
  authorName: string
  body: string
  mentions: { id: string; name: string }[]
  photos: { id: string; name: string }[]
  refs: { id: string; title: string; status: string }[]
  createdAt: string
  editedAt: string | null
  mine: boolean
  canEdit: boolean
  canDelete: boolean
}
type Person = { id: string; name: string }
type RefOption = { id: string; title: string; status: string; createdAt: string }

const MAX_LENGTH = 2000
const MAX_REFS = 5

/** Tô đậm các `@Tên` đã nhắc trong tin. */
function withMentions(body: string, mentions: Person[], mine: boolean): ReactNode {
  const names = mentions.map((m) => m.name).filter(Boolean)
  if (names.length === 0) return body
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = body.split(new RegExp(`(@(?:${escaped.join('|')}))`, 'g'))
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i % 2 === 1 ? (
        <span className={cn('font-semibold', mine ? 'text-primary-foreground underline' : 'text-primary')}>{part}</span>
      ) : (
        part
      )}
    </Fragment>
  ))
}

/** Thread trao đổi trong sự cố: người thực hiện và người theo dõi đọc, gửi, nhắc tên và đính ảnh được. */
export function IncidentThread({
  incidentId,
  canPost,
  initial,
}: {
  incidentId: string
  canPost: boolean
  /** Thread đã tải kèm chi tiết sự cố; không có thì khung tự tải. */
  initial?: Comment[]
}) {
  const [items, setItems] = useState<Comment[] | null>(initial ?? null)
  const [seen, setSeen] = useState(initial)
  if (initial !== seen) {
    setSeen(initial)
    if (initial) setItems(initial)
  }
  const [refreshing, startRefresh] = useTransition()
  const hasInitial = useRef(!!initial)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [mentions, setMentions] = useState<Person[]>([])
  const [photos, setPhotos] = useState<Person[]>([])
  const [refs, setRefs] = useState<RefOption[]>([])
  const [refOptions, setRefOptions] = useState<RefOption[] | null>(null)
  const [pickingRef, setPickingRef] = useState(false)
  const [refQuery, setRefQuery] = useState('')
  const [people, setPeople] = useState<Person[] | null>(null)
  const [pickingPerson, setPickingPerson] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [pending, start] = useTransition()
  const listRef = useRef<HTMLDivElement>(null)
  const lastCount = useRef(0)

  const load = useCallback(async () => {
    const r = await listIncidentCommentsAction(incidentId)
    if (r.ok) {
      setItems(r.data as Comment[])
      setError(null)
    } else setError(r.error)
  }, [incidentId])

  // Không tự làm mới định kỳ: tải khi mở (nếu chưa có sẵn), sau khi gửi, hoặc bấm "Làm mới".
  useEffect(() => {
    if (hasInitial.current) return
    let alive = true
    void listIncidentCommentsAction(incidentId).then((r) => {
      if (!alive) return
      if (r.ok) {
        setItems(r.data as Comment[])
        setError(null)
      } else setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [incidentId])

  // Có tin mới thì kéo xuống cuối.
  useEffect(() => {
    if (items && items.length > lastCount.current) listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
    lastCount.current = items?.length ?? 0
  }, [items])

  async function openPeople(open: boolean) {
    setPickingPerson(open)
    if (open && !people) {
      const r = await listIncidentMentionableAction(incidentId)
      if (r.ok) setPeople(r.data as Person[])
      else toast.error(r.error)
    }
  }

  async function openRefs(open: boolean) {
    setPickingRef(open)
    if (open && !refOptions) {
      const r = await listIncidentRefOptionsAction(incidentId)
      if (r.ok) setRefOptions(r.data as RefOption[])
      else toast.error(r.error)
    }
  }

  function addRef(option: RefOption) {
    setRefs((cur) => (cur.some((x) => x.id === option.id) || cur.length >= MAX_REFS ? cur : [...cur, option]))
    setPickingRef(false)
    setRefQuery('')
  }

  // Gõ "@" trong ô soạn thì gợi ý tên ngay tại chỗ.
  const atMatch = /(^|\s)@([^@\n]{0,30})$/.exec(text)
  const atQuery = atMatch ? atMatch[2].toLowerCase() : null
  const suggestions =
    atQuery === null || !people
      ? []
      : people.filter((p) => p.name.toLowerCase().includes(atQuery) && !text.includes(`@${p.name}`)).slice(0, 6)
  const [suggestIndex, setSuggestIndex] = useState(0)

  function onTextChange(value: string) {
    setText(value)
    setSuggestIndex(0)
    if (!people && /(^|\s)@[^@\n]{0,30}$/.test(value)) void loadPeople()
  }

  async function loadPeople() {
    if (people) return
    const r = await listIncidentMentionableAction(incidentId)
    if (r.ok) setPeople(r.data as Person[])
    else toast.error(r.error)
  }

  function pickSuggestion(person: Person) {
    setText((cur) => cur.replace(/@[^@\n]{0,30}$/, `@${person.name} `))
    setMentions((cur) => (cur.some((m) => m.id === person.id) ? cur : [...cur, person]))
  }

  function mention(person: Person) {
    setText((cur) => `${cur}${cur && !/\s$/.test(cur) ? ' ' : ''}@${person.name} `)
    setMentions((cur) => (cur.some((m) => m.id === person.id) ? cur : [...cur, person]))
    setPickingPerson(false)
  }

  const canSend = text.trim() !== '' || photos.length > 0 || refs.length > 0

  function send() {
    if (!canSend) return
    start(async () => {
      // Chỉ gửi những người còn được nhắc trong nội dung.
      const stillMentioned = mentions.filter((m) => text.includes(`@${m.name}`)).map((m) => m.id)
      const r = await addIncidentCommentAction(incidentId, {
        body: text.trim(),
        mentionIds: stillMentioned,
        photoIds: photos.map((p) => p.id),
        incidentRefIds: refs.map((x) => x.id),
      })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setText('')
      setMentions([])
      setPhotos([])
      setRefs([])
      await load()
    })
  }

  function remove(id: string) {
    start(async () => {
      const r = await deleteIncidentCommentAction(id)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      await load()
    })
  }

  function saveEdit() {
    if (!editingId) return
    const id = editingId
    start(async () => {
      const r = await updateIncidentCommentAction(id, { body: editText })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setEditingId(null)
      await load()
    })
  }

  return (
    <section className="space-y-2" aria-label="Trao đổi về sự cố">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium">
          Trao đổi
          {items && items.some((c) => c.kind === 'message') ? (
            <span className="text-muted-foreground"> ({items.filter((c) => c.kind === 'message').length})</span>
          ) : null}
        </p>
        <Button type="button" size="sm" variant="ghost" disabled={refreshing} onClick={() => startRefresh(load)}>
          <Refresh className={cn('mr-1 size-3.5', refreshing && 'animate-spin')} /> Làm mới
        </Button>
      </div>
      <div ref={listRef} className="max-h-80 space-y-2 overflow-y-auto rounded-xl bg-muted/40 p-2.5">
        {!items && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {items?.length === 0 && (
          <p className="py-2 text-center text-sm text-muted-foreground">
            Chưa có trao đổi nào.{canPost ? ' Viết tin đầu tiên bên dưới.' : ''}
          </p>
        )}
        {items?.map((c) =>
          c.kind === 'status' ? (
            <p key={c.id} className="text-center text-xs text-muted-foreground">
              {c.authorName} đổi trạng thái: <span className="font-medium text-foreground/80">{c.body}</span> ·{' '}
              <span className="tabular-nums">{formatTimeVN(c.createdAt)}</span>
            </p>
          ) : (
            <div key={c.id} className={cn('group/msg flex flex-col gap-0.5', c.mine ? 'items-end' : 'items-start')}>
              <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                <span className="font-medium text-foreground/80">{c.mine ? 'Bạn' : c.authorName}</span>
                <span className="tabular-nums">{formatTimeVN(c.createdAt)}</span>
                {c.editedAt && <span>· đã sửa</span>}
                <span className="flex opacity-0 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100 [@media(hover:none)]:opacity-100">
                  {c.canEdit && (
                    <RowEditButton
                      label="Sửa tin này"
                      onClick={() => {
                        setEditingId(c.id)
                        setEditText(c.body)
                      }}
                    />
                  )}
                  {c.canDelete && (
                    <RowDeleteButton label="Xoá tin này" disabled={pending} onClick={() => remove(c.id)} />
                  )}
                </span>
              </div>
              {editingId === c.id ? (
                <div className="w-full max-w-[85%] space-y-1.5">
                  <Textarea
                    aria-label="Sửa nội dung"
                    rows={2}
                    maxLength={MAX_LENGTH}
                    value={editText}
                    disabled={pending}
                    className="min-h-0 resize-none"
                    onChange={(e) => setEditText(e.target.value)}
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => setEditingId(null)}
                    >
                      Huỷ
                    </Button>
                    <Button type="button" size="sm" disabled={pending || editText.trim() === ''} onClick={saveEdit}>
                      Lưu
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {c.body && (
                    <p
                      className={cn(
                        'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm',
                        c.mine
                          ? 'rounded-tr-md bg-primary text-primary-foreground'
                          : 'rounded-tl-md border border-border/70 bg-card',
                      )}
                    >
                      {withMentions(c.body, c.mentions, c.mine)}
                    </p>
                  )}
                  {c.refs.length > 0 && (
                    <ul className="flex max-w-[85%] flex-wrap gap-1.5">
                      {c.refs.map((x) => (
                        <li
                          key={x.id}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2 py-0.5 text-xs"
                        >
                          <Link2 className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                          <IncidentPeek id={x.id} title={x.title} className="truncate" />
                          <span className="shrink-0 text-muted-foreground">
                            {INCIDENT_STATUS_LABELS[x.status as IncidentStatus] ?? x.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {c.photos.length > 0 && (
                    <div className="max-w-[85%]">
                      <AttachmentPhotos photos={c.photos} readOnly />
                    </div>
                  )}
                </>
              )}
            </div>
          ),
        )}
      </div>
      {canPost && (
        <div className="space-y-1.5">
          {refs.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {refs.map((x) => (
                <li
                  key={x.id}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border/70 py-0.5 pl-2.5 pr-1 text-xs"
                >
                  <Link2 className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{x.title}</span>
                  <RowRemoveButton
                    label={`Bỏ sự cố ${x.title} khỏi tin`}
                    onClick={() => setRefs((cur) => cur.filter((y) => y.id !== x.id))}
                  />
                </li>
              ))}
            </ul>
          )}
          {photos.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {photos.map((p) => (
                <li
                  key={p.id}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border/70 py-0.5 pl-2.5 pr-1 text-xs"
                >
                  <span className="truncate">{p.name || 'Ảnh'}</span>
                  <RowRemoveButton
                    label={`Bỏ ${p.name || 'ảnh'} khỏi tin`}
                    onClick={() => setPhotos((cur) => cur.filter((x) => x.id !== p.id))}
                  />
                </li>
              ))}
            </ul>
          )}
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="Gợi ý người nhắc tên"
              className="rounded-xl border border-border/70 bg-popover p-1 shadow-md"
            >
              {suggestions.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === suggestIndex}>
                  <button
                    type="button"
                    className={cn(
                      'w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60',
                      i === suggestIndex && 'bg-muted',
                    )}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      pickSuggestion(p)
                    }}
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="overflow-hidden rounded-xl border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/25">
            <Textarea
              aria-label="Nội dung trao đổi"
              placeholder="Viết trao đổi, cập nhật tiến độ…"
              rows={2}
              maxLength={MAX_LENGTH}
              value={text}
              disabled={pending}
              className="min-h-0 resize-none rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
              onChange={(e) => onTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (suggestions.length > 0) {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    const step = e.key === 'ArrowDown' ? 1 : -1
                    setSuggestIndex((i) => (i + step + suggestions.length) % suggestions.length)
                    return
                  }
                  if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') {
                    e.preventDefault()
                    pickSuggestion(suggestions[Math.min(suggestIndex, suggestions.length - 1)])
                    return
                  }
                }
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            <div className="flex items-center gap-1 border-t border-border/60 bg-muted/30 px-1.5 py-1">
              <Popover open={pickingPerson} onOpenChange={(o) => void openPeople(o)}>
                <PopoverTrigger render={<Button type="button" size="sm" variant="ghost" />}>
                  <AtSign className="mr-1 size-3.5" /> Nhắc tên
                </PopoverTrigger>
                <PopoverContent align="start" className="w-60 gap-1 p-1.5">
                  {!people && <p className="px-2 py-1.5 text-sm text-muted-foreground">Đang tải…</p>}
                  {people?.length === 0 && (
                    <p className="px-2 py-1.5 text-sm text-muted-foreground">Chưa có ai khác để nhắc.</p>
                  )}
                  {people?.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60"
                      onClick={() => mention(p)}
                    >
                      {p.name}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
              <Popover open={pickingRef} onOpenChange={(o) => void openRefs(o)}>
                <PopoverTrigger
                  render={<Button type="button" size="sm" variant="ghost" disabled={refs.length >= MAX_REFS} />}
                >
                  <Link2 className="mr-1 size-3.5" /> Gắn sự cố
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 gap-1 p-1.5">
                  <Input
                    aria-label="Tìm sự cố cũ"
                    placeholder="Tìm theo tiêu đề…"
                    value={refQuery}
                    onChange={(e) => setRefQuery(e.target.value)}
                  />
                  <div className="max-h-64 overflow-y-auto">
                    {!refOptions && <p className="px-2 py-1.5 text-sm text-muted-foreground">Đang tải…</p>}
                    {refOptions &&
                      (() => {
                        const q = refQuery.trim().toLowerCase()
                        const shown = refOptions
                          .filter((o) => !refs.some((x) => x.id === o.id))
                          .filter((o) => !q || o.title.toLowerCase().includes(q))
                          .slice(0, 50)
                        return shown.length === 0 ? (
                          <p className="px-2 py-1.5 text-sm text-muted-foreground">Không có sự cố phù hợp.</p>
                        ) : (
                          shown.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              className="flex w-full flex-col rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60"
                              onClick={() => addRef(o)}
                            >
                              <span className="truncate">{o.title}</span>
                              <span className="text-xs text-muted-foreground">
                                {INCIDENT_STATUS_LABELS[o.status as IncidentStatus] ?? o.status} ·{' '}
                                {formatDateVN(todayVN(new Date(o.createdAt)))}
                              </span>
                            </button>
                          ))
                        )
                      })()}
                  </div>
                </PopoverContent>
              </Popover>
              <FileUpload
                ownerType="incident_photo"
                ownerId={incidentId}
                multiple
                capture
                label="Đính ảnh"
                size="sm"
                variant="ghost"
                onUploaded={(id, file) => setPhotos((cur) => [...cur, { id, name: file.name }])}
              />
              <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">Ctrl+Enter để gửi</span>
              <Button type="button" size="sm" disabled={pending || !canSend} onClick={send}>
                <Send className="mr-1.5 size-3.5" /> Gửi
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
