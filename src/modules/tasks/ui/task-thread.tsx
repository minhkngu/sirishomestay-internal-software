'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { AtIcon as AtSign, PaperPlaneTiltIcon as Send } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { formatTimeVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { TASK_COMMENT_MAX_LENGTH } from '../domain/constants'
import { addTaskCommentAction, listTaskCommentsAction, listTaskMentionableAction } from '../server/tasks/actions'

type Comment = {
  id: string
  kind: 'message' | 'status'
  authorName: string
  body: string
  mentions: { id: string; name: string }[]
  photos: { id: string; name: string }[]
  createdAt: string
  mine: boolean
}
type Person = { id: string; name: string }

const REFRESH_MS = 60_000

/** Trao đổi trong công việc, giữa người thực hiện và người theo dõi: chữ, ảnh, nhắc tên và dòng đổi trạng thái tự ghi. */
export function TaskThread({ taskId, onPhotosChanged }: { taskId: string; onPhotosChanged: () => void }) {
  const [items, setItems] = useState<Comment[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [mentions, setMentions] = useState<Person[]>([])
  const [photos, setPhotos] = useState<{ id: string; name: string }[]>([])
  const [people, setPeople] = useState<Person[] | null>(null)
  const [picking, setPicking] = useState(false)
  const [pending, start] = useTransition()
  const listRef = useRef<HTMLDivElement>(null)
  const lastCount = useRef(0)

  const load = useCallback(async () => {
    const r = await listTaskCommentsAction(taskId)
    if (r.ok) {
      setItems(r.data as Comment[])
      setError(null)
    } else setError(r.error)
  }, [taskId])

  useEffect(() => {
    let alive = true
    const fetchNow = () =>
      void listTaskCommentsAction(taskId).then((r) => {
        if (!alive) return
        if (r.ok) {
          setItems(r.data as Comment[])
          setError(null)
        } else setError(r.error)
      })
    fetchNow()
    // Tab ẩn thì không gọi server; quay lại tab là làm mới ngay.
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') fetchNow()
    }
    const timer = setInterval(refreshIfVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [taskId])

  useEffect(() => {
    if (items && items.length > lastCount.current) listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
    lastCount.current = items?.length ?? 0
  }, [items])

  async function openPeople(open: boolean) {
    setPicking(open)
    if (open && !people) {
      const r = await listTaskMentionableAction(taskId)
      if (r.ok) setPeople(r.data as Person[])
      else toast.error(r.error)
    }
  }

  function mention(p: Person) {
    setText((cur) => `${cur}${cur && !/\s$/.test(cur) ? ' ' : ''}@${p.name} `)
    setMentions((cur) => (cur.some((m) => m.id === p.id) ? cur : [...cur, p]))
    setPicking(false)
  }

  const canSend = !!text.trim() || photos.length > 0

  function send() {
    if (!canSend) return
    start(async () => {
      const stillMentioned = mentions.filter((m) => text.includes(`@${m.name}`)).map((m) => m.id)
      const r = await addTaskCommentAction(taskId, {
        body: text.trim(),
        mentionIds: stillMentioned,
        photoIds: photos.map((p) => p.id),
      })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setText('')
      setMentions([])
      setPhotos([])
      await load()
    })
  }

  return (
    <section aria-label="Trao đổi" className="space-y-2">
      <h3 className="text-[13px] font-semibold">Trao đổi</h3>
      <div ref={listRef} className="max-h-64 space-y-2 overflow-y-auto rounded-xl bg-muted/30 p-2.5">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!items && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {items?.length === 0 && <p className="text-sm text-muted-foreground">Chưa có trao đổi nào.</p>}
        {items?.map((c) =>
          c.kind === 'status' ? (
            <p key={c.id} className="text-center text-xs text-muted-foreground">
              {c.authorName} đổi trạng thái: {c.body} · {formatTimeVN(c.createdAt)}
            </p>
          ) : (
            <div key={c.id} className={cn('flex flex-col gap-0.5', c.mine ? 'items-end' : 'items-start')}>
              <span className="text-xs text-muted-foreground">
                {c.mine ? 'Bạn' : c.authorName} · {formatTimeVN(c.createdAt)}
              </span>
              {c.body && (
                <p
                  className={cn(
                    'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm',
                    c.mine
                      ? 'rounded-tr-md bg-primary text-primary-foreground'
                      : 'rounded-tl-md border border-border/70 bg-card',
                  )}
                >
                  {c.body}
                </p>
              )}
              {c.photos.length > 0 && <AttachmentPhotos photos={c.photos} readOnly compact />}
            </div>
          ),
        )}
      </div>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {photos.map((p) => (
            <li
              key={p.id}
              className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border/70 py-0.5 pr-1 pl-2.5 text-xs"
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
      <div className="overflow-hidden rounded-xl border border-input bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/25">
        <Textarea
          aria-label="Nội dung trao đổi"
          placeholder="Cập nhật tiến độ, hỏi thêm…"
          rows={2}
          maxLength={TASK_COMMENT_MAX_LENGTH}
          value={text}
          disabled={pending}
          className="min-h-0 resize-none rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              send()
            }
          }}
        />
        <div className="flex items-center gap-1 border-t border-border/60 bg-muted/30 px-1.5 py-1">
          <Popover open={picking} onOpenChange={(o) => void openPeople(o)}>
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
          <FileUpload
            ownerType="task_photo"
            ownerId={taskId}
            multiple
            capture
            label="Đính ảnh"
            size="sm"
            variant="ghost"
            onUploaded={(id, file) => {
              setPhotos((cur) => [...cur, { id, name: file.name }])
              onPhotosChanged()
            }}
          />
          <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">Ctrl+Enter để gửi</span>
          <Button type="button" size="sm" disabled={pending || !canSend} onClick={send}>
            <Send className="mr-1.5 size-3.5" /> Gửi
          </Button>
        </div>
      </div>
    </section>
  )
}
