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
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import { HOUSEKEEPING_STATUS_LABELS, type HousekeepingStatus } from '../../domain/constants'
import type { HousekeepingTaskItem } from '../../index'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

const STATUS_STYLE: Record<HousekeepingStatus, string> = {
  pending: 'border-amber-200 bg-amber-50/70 text-amber-900',
  done: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  declined: 'border-slate-200 bg-slate-100 text-slate-600',
}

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

function TaskCardBody({ task }: { task: HousekeepingTaskItem }) {
  return (
    <>
      <div className="flex items-center justify-between gap-1 font-semibold">
        <span>P.{task.roomCode}</span>
        {task.status === 'done' && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />}
        {task.status === 'declined' && <XCircle className="size-3.5 shrink-0 text-slate-500" />}
      </div>
      {task.guestName && <div className="truncate text-[11px] opacity-85">{task.guestName}</div>}
      {task.assignedName && <div className="truncate text-[10px] opacity-70">NV: {task.assignedName}</div>}
      {task.staleRoomChangeWarning && (
        <div className="mt-1 flex items-center gap-1 rounded bg-rose-100 px-1 py-0.5 text-[10px] font-medium text-rose-800">
          <AlertTriangle className="size-3 shrink-0" />
          <span>Đổi P.{task.staleRoomChangeWarning.newRoomCode}</span>
        </div>
      )}
    </>
  )
}

function SortableTaskCard({
  task,
  canDrag,
  onClick,
}: {
  task: HousekeepingTaskItem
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
        'cursor-pointer rounded-lg border px-2 py-1.5 text-left text-xs transition hover:ring-1 hover:ring-primary/40',
        STATUS_STYLE[task.status],
        isDragging && 'opacity-30',
      )}
    >
      <TaskCardBody task={task} />
    </div>
  )
}

function DayCell({
  date,
  inMonth,
  isToday,
  tasks,
  canDrag,
  onSelectTask,
}: {
  date: string
  inMonth: boolean
  isToday: boolean
  tasks: HousekeepingTaskItem[]
  canDrag: boolean
  onSelectTask: (t: HousekeepingTaskItem) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}` })
  const dayNum = Number(date.slice(8))

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'min-h-28 border-b border-r border-border/60 p-1.5 transition',
        !inMonth && 'bg-muted/25 text-muted-foreground',
        isOver && 'bg-primary/5 ring-1 ring-inset ring-primary/40',
      )}
    >
      <div className="mb-1 flex items-center justify-between">
        <span
          className={cn(
            'inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
            isToday && 'bg-primary text-primary-foreground',
          )}
        >
          {dayNum}
        </span>
        {tasks.length > 0 && <span className="text-[11px] text-muted-foreground tabular-nums">{tasks.length}</span>}
      </div>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-1">
          {tasks.map((t) => (
            <SortableTaskCard key={t.id} task={t} canDrag={canDrag} onClick={() => onSelectTask(t)} />
          ))}
        </div>
      </SortableContext>
    </div>
  )
}

export function MonthCalendar({
  month,
  tasks,
  canDrag,
  onSelectTask,
  onMoveTask,
}: {
  month: string
  tasks: HousekeepingTaskItem[]
  canDrag: boolean
  onSelectTask: (t: HousekeepingTaskItem) => void
  onMoveTask: (taskId: string, targetDate: string, sortOrder: number) => void
}) {
  const today = todayVN()
  const cells = buildMonthGrid(month)
  const [mobileSelectedDate, setMobileSelectedDate] = useState(today.startsWith(month) ? today : `${month}-01`)
  const [activeId, setActiveId] = useState<string | null>(null)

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

  return (
    <>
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
                canDrag={canDrag}
                onSelectTask={onSelectTask}
              />
            ))}
          </div>
          <DragOverlay>
            {activeTask ? (
              <div
                className={cn(
                  'w-36 rounded-lg border px-2 py-1.5 text-left text-xs shadow-lg',
                  STATUS_STYLE[activeTask.status],
                )}
              >
                <TaskCardBody task={activeTask} />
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
                    Phòng {t.roomCode} · {t.facilityName}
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
    </>
  )
}
