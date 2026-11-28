'use client'

import { useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AlertTriangle, CheckCircle2, Plus, XCircle } from 'lucide-react'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { formatDateVN, todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import { HOUSEKEEPING_STATUS_LABELS, type HousekeepingStatus } from '../../domain/constants'
import type { HousekeepingTaskItem } from '../../index'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const MAX_VISIBLE_PER_DAY = 4

const STATUS_STYLE: Record<HousekeepingStatus, string> = {
  pending: 'border-amber-200/90 bg-amber-50/80 text-amber-950',
  done: 'border-emerald-200/90 bg-emerald-50/80 text-emerald-950',
  declined: 'border-slate-200 bg-slate-100 text-slate-600',
}

const FACILITY_COLORS = [
  'bg-sky-100 text-sky-800 border-sky-200',
  'bg-violet-100 text-violet-800 border-violet-200',
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-orange-100 text-orange-800 border-orange-200',
  'bg-pink-100 text-pink-800 border-pink-200',
  'bg-indigo-100 text-indigo-800 border-indigo-200',
  'bg-cyan-100 text-cyan-800 border-cyan-200',
  'bg-lime-100 text-lime-800 border-lime-200',
]

function buildMonthGrid(month: string): { date: string; inMonth: boolean }[] {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const startDow = (first.getUTCDay() + 6) % 7 // T2 = 0 .. CN = 6
  const start = new Date(Date.UTC(y, m - 1, 1 - startDow))
  const cells: { date: string; inMonth: boolean }[] = []
  for (let i = 0; i < 42; i++) {
    const dt = new Date(start.getTime() + i * 86400000)
    const iso = dt.toISOString().slice(0, 10)
    cells.push({ date: iso, inMonth: iso.startsWith(month) })
  }
  return cells
}

function TaskCardBody({ task, facilityColor }: { task: HousekeepingTaskItem; facilityColor: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span
        className={cn('shrink-0 rounded border px-1 py-px text-[10px] leading-none font-semibold', facilityColor)}
        title={task.facilityName}
      >
        {task.facilityCode}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">
        P.{task.roomCode}
        {task.guestName ? <span className="font-normal opacity-80"> · {task.guestName}</span> : null}
      </span>
      {task.staleRoomChangeWarning && (
        <span
          title={`Khách đã đổi sang P.${task.staleRoomChangeWarning.newRoomCode}`}
          className="shrink-0 text-rose-600"
        >
          <AlertTriangle className="size-3.5" />
        </span>
      )}
      {task.status === 'done' && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />}
      {task.status === 'declined' && <XCircle className="size-3.5 shrink-0 text-slate-500" />}
    </div>
  )
}

function SortableTaskCard({
  task,
  facilityColor,
  canDrag,
  onClick,
}: {
  task: HousekeepingTaskItem
  facilityColor: string
  canDrag: boolean
  onClick: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !canDrag,
    data: { task },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(canDrag ? { ...attributes, ...listeners } : {})}
      onClick={onClick}
      className={cn(
        'cursor-pointer rounded-md border px-1.5 py-1 text-left text-[11px] transition hover:ring-1 hover:ring-primary/40',
        STATUS_STYLE[task.status],
        isDragging && 'opacity-30',
      )}
    >
      <TaskCardBody task={task} facilityColor={facilityColor} />
    </div>
  )
}

function DayCell({
  date,
  inMonth,
  isToday,
  tasks,
  facilityColors,
  canDrag,
  onSelectTask,
  onQuickAdd,
  onOpenDay,
}: {
  date: string
  inMonth: boolean
  isToday: boolean
  tasks: HousekeepingTaskItem[]
  facilityColors: Map<string, string>
  canDrag: boolean
  onSelectTask: (t: HousekeepingTaskItem) => void
  onQuickAdd?: (date: string) => void
  onOpenDay: (date: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}` })
  const dayNum = Number(date.slice(8))
  const visible = tasks.slice(0, MAX_VISIBLE_PER_DAY)
  const hiddenCount = tasks.length - visible.length

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'group/cell min-h-36 border-r border-b border-border/60 p-2 transition',
        !inMonth && 'bg-muted/25 text-muted-foreground',
        isOver && 'bg-primary/5 ring-1 ring-primary/40 ring-inset',
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => tasks.length > 0 && onOpenDay(date)}
          className={cn(
            'flex items-center gap-1',
            tasks.length > 0 ? 'cursor-pointer hover:opacity-80' : 'cursor-default',
          )}
        >
          <span
            className={cn(
              'inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
              isToday && 'bg-primary text-primary-foreground',
            )}
          >
            {dayNum}
          </span>
          {tasks.length > 0 && <span className="text-[11px] text-muted-foreground tabular-nums">{tasks.length}</span>}
        </button>
        {canDrag && onQuickAdd && (
          <button
            type="button"
            aria-label={`Thêm lượt dọn ngày ${date}`}
            onClick={() => onQuickAdd(date)}
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 transition group-hover/cell:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
          >
            <Plus className="size-3.5" />
          </button>
        )}
      </div>
      <SortableContext items={visible.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-1">
          {visible.map((t) => (
            <SortableTaskCard
              key={t.id}
              task={t}
              facilityColor={facilityColors.get(t.facilityId) ?? FACILITY_COLORS[0]}
              canDrag={canDrag}
              onClick={() => onSelectTask(t)}
            />
          ))}
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => onOpenDay(date)}
              className="w-full rounded-md px-1.5 py-0.5 text-left text-[11px] font-medium text-primary hover:bg-primary/10"
            >
              +{hiddenCount} lịch khác
            </button>
          )}
        </div>
      </SortableContext>
    </div>
  )
}

export function MonthCalendar({
  month,
  tasks,
  facilities,
  canDrag,
  onSelectTask,
  onMoveTask,
  onQuickAdd,
}: {
  month: string
  tasks: HousekeepingTaskItem[]
  facilities: { id: string; code: string; name: string }[]
  canDrag: boolean
  onSelectTask: (t: HousekeepingTaskItem) => void
  onMoveTask: (taskId: string, targetDate: string, sortOrder: number) => void
  onQuickAdd?: (date: string) => void
}) {
  const today = todayVN()
  const cells = buildMonthGrid(month)
  const [mobileSelectedDate, setMobileSelectedDate] = useState(today.startsWith(month) ? today : `${month}-01`)
  const [expandedDate, setExpandedDate] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)

  const facilityColors = useMemo(() => {
    const map = new Map<string, string>()
    facilities.forEach((f, idx) => {
      map.set(f.id, FACILITY_COLORS[idx % FACILITY_COLORS.length])
    })
    return map
  }, [facilities])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  )

  const tasksByDate = useMemo(() => {
    const map = new Map<string, HousekeepingTaskItem[]>()
    for (const t of tasks) {
      const list = map.get(t.scheduledDate) ?? []
      list.push(t)
      map.set(t.scheduledDate, list)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.roomCode.localeCompare(b.roomCode))
    }
    return map
  }, [tasks])

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id))
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null)
    const { active, over } = event
    if (!over) return
    const taskId = String(active.id)
    const overId = String(over.id)
    const currentTask = tasks.find((t) => t.id === taskId)
    if (!currentTask) return

    if (overId.startsWith('day:')) {
      const targetDate = overId.slice(4)
      if (currentTask.scheduledDate === targetDate) return
      const nextOrder = tasksByDate.get(targetDate)?.length ?? 0
      onMoveTask(taskId, targetDate, nextOrder)
      return
    }

    const overTask = tasks.find((t) => t.id === overId)
    if (!overTask || overTask.id === currentTask.id) return
    const targetList = tasksByDate.get(overTask.scheduledDate) ?? []
    const overIdx = targetList.findIndex((t) => t.id === overTask.id)
    const nextOrder = overIdx >= 0 ? overIdx : targetList.length
    if (currentTask.scheduledDate === overTask.scheduledDate && currentTask.sortOrder === nextOrder) return
    onMoveTask(taskId, overTask.scheduledDate, nextOrder)
  }

  const activeTask = activeId ? (tasks.find((t) => t.id === activeId) ?? null) : null
  const mobileTasks = tasksByDate.get(mobileSelectedDate) ?? []
  const expandedTasks = expandedDate ? (tasksByDate.get(expandedDate) ?? []) : []

  return (
    <div className="space-y-2.5">
      {facilities.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Cơ sở:</span>
          {facilities.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  'rounded border px-1.5 py-0.5 text-[10px] leading-none font-semibold',
                  facilityColors.get(f.id) ?? FACILITY_COLORS[0],
                )}
              >
                {f.code}
              </span>
              <span>{f.name}</span>
            </span>
          ))}
        </div>
      )}

      <div className="hidden rounded-2xl border border-border/70 bg-card lg:block">
        <div className="grid grid-cols-7 rounded-t-2xl border-b border-border/70 bg-muted/30">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="border-r border-border/60 px-2 py-2 text-center text-xs font-medium text-muted-foreground last:border-r-0"
            >
              {d}
            </div>
          ))}
        </div>
        <DndContext
          id="housekeeping-calendar"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div className="grid grid-cols-7">
            {cells.map((c) => (
              <DayCell
                key={c.date}
                date={c.date}
                inMonth={c.inMonth}
                isToday={c.date === today}
                tasks={tasksByDate.get(c.date) ?? []}
                facilityColors={facilityColors}
                canDrag={canDrag}
                onSelectTask={onSelectTask}
                onQuickAdd={onQuickAdd}
                onOpenDay={setExpandedDate}
              />
            ))}
          </div>
          <DragOverlay>
            {activeTask ? (
              <div
                className={cn(
                  'w-40 rounded-md border px-1.5 py-1 text-left text-[11px] shadow-lg',
                  STATUS_STYLE[activeTask.status],
                )}
              >
                <TaskCardBody
                  task={activeTask}
                  facilityColor={facilityColors.get(activeTask.facilityId) ?? FACILITY_COLORS[0]}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      <div className="space-y-3 lg:hidden">
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card p-2">
          <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-medium text-muted-foreground">
            {WEEKDAYS.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c) => {
              const count = tasksByDate.get(c.date)?.length ?? 0
              const selected = c.date === mobileSelectedDate
              return (
                <button
                  key={c.date}
                  type="button"
                  onClick={() => setMobileSelectedDate(c.date)}
                  className={cn(
                    'flex flex-col items-center rounded-lg py-1.5 text-xs',
                    !c.inMonth && 'opacity-40',
                    selected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                  )}
                >
                  <span className="tabular-nums">{Number(c.date.slice(8))}</span>
                  <span
                    className="mt-0.5 h-1.5 w-1.5 rounded-full bg-current opacity-60"
                    style={{ visibility: count > 0 ? 'visible' : 'hidden' }}
                  />
                </button>
              )
            })}
          </div>
        </div>

        {canDrag && onQuickAdd && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onQuickAdd(mobileSelectedDate)}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <Plus className="size-3.5" /> Thêm ngày này
            </button>
          </div>
        )}

        <div className="space-y-2">
          {mobileTasks.length === 0 ? (
            <div className="rounded-xl border border-border/70 bg-card p-4 text-center text-sm text-muted-foreground">
              Không có lượt dọn trong ngày này.
            </div>
          ) : (
            mobileTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTask(t)}
                className={cn('w-full rounded-xl border p-3 text-left text-sm', STATUS_STYLE[t.status])}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>
                    [{t.facilityCode}] Phòng {t.roomCode}
                  </span>
                  <span className="text-xs">{HOUSEKEEPING_STATUS_LABELS[t.status]}</span>
                </div>
                {t.guestName && <div className="mt-0.5 text-xs opacity-85">{t.guestName}</div>}
                {t.staleRoomChangeWarning && (
                  <div className="mt-1 text-xs font-medium text-rose-700">
                    Khách đã đổi sang P.{t.staleRoomChangeWarning.newRoomCode} — Bấm để xoá lịch cũ
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      </div>

      <FormDialog
        title={expandedDate ? `Lịch dọn ngày ${formatDateVN(expandedDate)} (${expandedTasks.length})` : ''}
        open={Boolean(expandedDate)}
        onOpenChange={(o) => {
          if (!o) setExpandedDate(null)
        }}
        size="md"
      >
        <div className="space-y-2">
          {expandedTasks.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setExpandedDate(null)
                onSelectTask(t)
              }}
              className={cn(
                'flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left text-sm transition hover:ring-1 hover:ring-primary/40',
                STATUS_STYLE[t.status],
              )}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 font-semibold">
                  <span
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-[10px] leading-none font-semibold',
                      facilityColors.get(t.facilityId) ?? FACILITY_COLORS[0],
                    )}
                  >
                    {t.facilityCode}
                  </span>
                  <span>Phòng {t.roomCode}</span>
                  {t.guestName && <span className="truncate font-normal opacity-85">· {t.guestName}</span>}
                </div>
                {(t.assignedName || t.note) && (
                  <div className="truncate text-xs opacity-75">
                    {[t.assignedName ? `NV: ${t.assignedName}` : null, t.note || null].filter(Boolean).join(' · ')}
                  </div>
                )}
                {t.staleRoomChangeWarning && (
                  <div className="flex items-center gap-1 text-xs font-medium text-rose-700">
                    <AlertTriangle className="size-3.5" />
                    Khách đã đổi sang P.{t.staleRoomChangeWarning.newRoomCode}
                  </div>
                )}
              </div>
              <span className="shrink-0 text-xs font-medium">{HOUSEKEEPING_STATUS_LABELS[t.status]}</span>
            </button>
          ))}

          {canDrag && onQuickAdd && expandedDate && (
            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const d = expandedDate
                  setExpandedDate(null)
                  onQuickAdd(d)
                }}
              >
                <Plus className="mr-1 size-4" /> Thêm lượt dọn ngày này
              </Button>
            </div>
          )}
        </div>
      </FormDialog>
    </div>
  )
}
