'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { EmptyState } from '@/components/list/empty-state'
import { OptionSelect } from '@/components/option-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateVN, todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import {
  isOverdue,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskPriority,
} from '../domain/constants'
import { deleteTaskAction } from '../server/tasks/actions'
import { TaskDetailDialog, type TaskRow } from './task-detail-dialog'
import { TaskFormDialog } from './task-form-dialog'

// Điện thoại: tiêu đề một hàng, các thông tin còn lại xuống dòng; từ lg thành cột.
const GRID =
  'flex flex-wrap items-center gap-x-3 gap-y-1.5 lg:grid lg:grid-cols-[minmax(0,2.5fr)_1fr_1fr_1fr_6.5rem_6rem_6.5rem]'

const ACTIONS_W = 'relative z-10 shrink-0 max-lg:pr-2 lg:w-32 lg:pl-3'

type Tab = 'mine' | 'assigned' | 'all'

const STATUS_BADGE: Record<string, 'secondary' | 'default' | 'outline'> = {
  todo: 'secondary',
  doing: 'default',
  done: 'outline',
}

/** Danh sách công việc: Giao cho tôi / Tôi đã giao / Tất cả (admin), lọc theo trạng thái, người và chữ. */
export function TaskList({
  items,
  userId,
  isAdmin,
  canAssign,
  assignees,
  facilities,
}: {
  items: TaskRow[]
  userId: string
  isAdmin: boolean
  canAssign: boolean
  assignees: { id: string; name: string }[]
  facilities: { id: string; name: string }[]
}) {
  const today = todayVN()
  const [tab, setTab] = useState<Tab>(canAssign && !items.some((t) => t.assigneeId === userId) ? 'assigned' : 'mine')
  const [status, setStatus] = useState('open')
  const [person, setPerson] = useState('')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<TaskRow | null>(null)
  const [deleting, setDeleting] = useState<TaskRow | null>(null)
  const router = useRouter()
  const remove = async (t: TaskRow) => {
    const r = await deleteTaskAction(t.id)
    setDeleting(null)
    if (!r.ok) toast.error(r.error)
    else {
      toast.success('Đã xoá công việc')
      router.refresh()
    }
  }

  const tabs: { value: Tab; label: string; count: number }[] = [
    {
      value: 'mine',
      label: 'Giao cho tôi',
      count: items.filter((t) => t.assigneeId === userId && t.status !== 'done').length,
    },
    ...(canAssign
      ? [
          {
            value: 'assigned' as Tab,
            label: 'Tôi đã giao',
            count: items.filter((t) => t.assignerId === userId && t.status !== 'done').length,
          },
        ]
      : []),
    ...(isAdmin ? [{ value: 'all' as Tab, label: 'Tất cả', count: items.length }] : []),
  ]

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .filter((t) => (tab === 'mine' ? t.assigneeId === userId : tab === 'assigned' ? t.assignerId === userId : true))
      .filter((t) => (status === 'open' ? t.status !== 'done' : status === 'all' ? true : t.status === status))
      .filter((t) => !person || t.assigneeId === person)
      .filter((t) => !q || t.title.toLowerCase().includes(q))
      .sort((a, b) => {
        const ao = isOverdue(a, today) ? 0 : 1
        const bo = isOverdue(b, today) ? 0 : 1
        return ao - bo || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999')
      })
  }, [items, tab, status, person, query, userId, today])

  const open = items.find((t) => t.id === openId) ?? null
  const people = [...new Map(items.map((t) => [t.assigneeId, t.assigneeName])).entries()]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 max-md:w-full" role="tablist" aria-label="Góc nhìn công việc">
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => {
                setTab(t.value)
                setStatus(t.value === 'all' ? 'all' : 'open')
              }}
              className={cn(
                'min-h-9 rounded-lg border px-3 text-sm max-md:min-h-11 max-md:flex-auto max-md:rounded-xl max-md:px-2 max-md:whitespace-nowrap font-medium focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
                tab === t.value ? 'border-primary bg-primary/10 text-primary' : 'border-border/80 hover:bg-muted/50',
              )}
            >
              {t.label}
              <span className="ml-1.5 text-xs text-muted-foreground">{t.count}</span>
            </button>
          ))}
        </div>
        {canAssign && (
          <Button data-fab className="ml-auto" onClick={() => setCreating(true)}>
            <Plus className="mr-1.5 size-4" /> Giao việc
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Tìm công việc"
          placeholder="Tìm theo tiêu đề…"
          value={query}
          className="w-56 max-md:w-full"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div data-filters className="contents">
          <OptionSelect
            ariaLabel="Lọc trạng thái"
            value={status}
            onValueChange={setStatus}
            className="w-40"
            options={[
              { value: 'open', label: 'Chưa xong' },
              { value: 'all', label: 'Mọi trạng thái' },
              ...TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] })),
            ]}
          />
          {tab !== 'mine' && people.length > 1 && (
            <OptionSelect
              ariaLabel="Lọc người thực hiện"
              value={person}
              onValueChange={setPerson}
              className="w-48"
              options={[
                { value: '', label: 'Mọi người thực hiện' },
                ...people.map(([id, name]) => ({ value: id, label: name })),
              ]}
            />
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          title={tab === 'mine' ? 'Bạn chưa có việc nào được giao.' : 'Không có công việc phù hợp.'}
          action={
            canAssign ? (
              <Button variant="outline" onClick={() => setCreating(true)}>
                Giao việc
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
          <div className="hidden min-w-[64rem] border-b border-border/70 text-[13px] text-muted-foreground lg:flex">
            <span className={ACTIONS_W} />
            <div className={cn(GRID, 'min-w-0 flex-1 py-2.5 pr-4')}>
              <span>Công việc</span>
              <span>Cơ sở</span>
              <span>Người giao</span>
              <span>Người thực hiện</span>
              <span>Hạn</span>
              <span>Ưu tiên</span>
              <span>Trạng thái</span>
            </div>
          </div>
          <ul className="divide-y lg:min-w-[64rem] divide-border/60">
            {shown.map((t) => {
              const overdue = isOverdue(t, today)
              const done = t.status === 'done'
              return (
                <li key={t.id} className="flex items-center hover:bg-muted/40 max-lg:flex-row-reverse">
                  <div className={cn(ACTIONS_W, 'flex justify-start')}>
                    {t.canEdit && (
                      <RowActions className="justify-start">
                        <RowEditButton label={`Sửa ${t.title}`} onClick={() => setEditing(t)} />
                        <RowDeleteButton label={`Xoá ${t.title}`} onClick={() => setDeleting(t)} />
                      </RowActions>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenId(t.id)}
                    className={cn(
                      GRID,
                      'min-w-0 flex-1 py-3 pr-4 text-left max-lg:pl-4 max-lg:pr-1 text-[13px] focus-visible:bg-muted/40 focus-visible:outline-none',
                    )}
                  >
                    <span className="min-w-0 max-lg:basis-full">
                      <span
                        className={cn(
                          'block truncate text-sm font-medium',
                          done && 'text-muted-foreground line-through',
                        )}
                      >
                        {t.title}
                      </span>
                      {t.description && (
                        <span className="block truncate text-xs text-muted-foreground">{t.description}</span>
                      )}
                    </span>
                    <span className="truncate text-muted-foreground">{t.facilityName ?? '—'}</span>
                    <span className="truncate max-lg:hidden">{t.assignerId === userId ? 'Bạn' : t.assignerName}</span>
                    <span className="truncate">{t.assigneeId === userId ? 'Bạn' : t.assigneeName}</span>
                    <span
                      className={cn(
                        'tabular-nums',
                        overdue && !done ? 'font-medium text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {t.dueOn ? formatDateVN(t.dueOn) : '—'}
                      {overdue && !done && <span className="block text-xs">Quá hạn</span>}
                    </span>
                    <span>
                      <Badge variant={t.priority === 'high' ? 'destructive' : 'outline'}>
                        {TASK_PRIORITY_LABELS[t.priority as TaskPriority]}
                      </Badge>
                    </span>
                    <span>
                      <Badge variant={STATUS_BADGE[t.status]}>{TASK_STATUS_LABELS[t.status]}</Badge>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá công việc ${deleting?.title ?? ''}?`}
        description="Công việc và các trao đổi của nó sẽ bị xoá, không thể hoàn tác."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => deleting && remove(deleting)}
      />
      {creating && <TaskFormDialog assignees={assignees} facilities={facilities} open onOpenChange={setCreating} />}
      {editing && (
        <TaskFormDialog
          task={editing}
          assignees={assignees}
          facilities={facilities}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}
      {open && !editing && <TaskDetailDialog key={open.id} task={open} onClose={() => setOpenId(null)} />}
    </div>
  )
}
