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
import {
  WarningIcon as AlertTriangle,
  CheckCircleIcon as CheckCircle2,
  PlusIcon as Plus,
  RepeatIcon as Repeat,
  NoteIcon as StickyNote,
  XCircleIcon as XCircle,
  CaretRightIcon as ChevronRight,
} from '@phosphor-icons/react/ssr'
import { formatDateVN, todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import {
  CONTACT_CHANNEL_LABELS,
  HOUSEKEEPING_SOURCE_LABELS,
  HOUSEKEEPING_STATUS_LABELS,
  WEEKDAY_SHORT_LABELS,
  type ContactChannel,
  type HousekeepingStatus,
} from '../../domain/constants'
import { movedFrom } from '../../domain/recurring-cleaning'
import type { HousekeepingTaskItem } from '../../index'
import { VisitTags } from './visit-tags'

const FACILITY_COLORS = [
  'bg-emerald-50/90 text-emerald-800 border-emerald-200/80',
  'bg-sky-50/90 text-sky-800 border-sky-200/80',
  'bg-amber-50/90 text-amber-800 border-amber-200/80',
  'bg-teal-50/90 text-teal-800 border-teal-200/80',
  'bg-slate-100 text-slate-700 border-slate-200/90',
  'bg-stone-100 text-stone-700 border-stone-200/90',
]

/** Màu chữ trạng thái trong danh sách trên điện thoại. */
const STATUS_TEXT: Record<HousekeepingStatus, string> = {
  pending: 'text-amber-700',
  done: 'text-emerald-700',
  declined: 'text-muted-foreground',
}

/** Thẻ lượt dọn: nền trắng sạch, phân biệt cơ sở bằng nhãn mã toà dịu mắt; đã dọn có vạch xanh bên trái, từ chối thì mờ xám. */
function cardStyle(status: HousekeepingStatus, source?: HousekeepingTaskItem['source']): string {
  if (status === 'declined') return 'border-border/60 bg-muted/60 text-muted-foreground'
  if (status === 'done') return 'border-emerald-200/80 bg-emerald-50/35 text-foreground border-l-[3px] border-l-primary'
  // Lịch định kỳ (khách dài hạn) nền tím nhạt; lượt ngắn hạn giữ nền trắng.
  if (source === 'recurring') return 'border-violet-200 bg-violet-50/70 text-foreground hover:border-violet-300'
  return 'border-border/80 bg-card text-foreground hover:border-border'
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

function TaskCardBody({ task, facilityColor }: { task: HousekeepingTaskItem; facilityColor: string }) {
  return (
    <>
      <div className="flex items-center gap-1.5">
        <span
          className={cn('shrink-0 rounded border px-1 py-px text-xs leading-none font-semibold', facilityColor)}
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
        {task.source === 'recurring' && (
          <Repeat
            weight="bold"
            className="size-3 shrink-0 text-violet-700"
            aria-label={HOUSEKEEPING_SOURCE_LABELS.recurring}
          />
        )}
        {task.note && <StickyNote className="size-3 shrink-0 opacity-70" aria-label="Có ghi chú" />}
        {task.status === 'done' && <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />}
        {task.status === 'declined' && <XCircle className="size-3.5 shrink-0 text-slate-500" />}
      </div>
      <VisitTags task={task} className="mt-1" compact />
    </>
  )
}

/** Mọi thông tin của lượt dọn hiện khi rê chuột vào thẻ, để khỏi mở chi tiết mới biết. */
function TaskHoverDetails({ task }: { task: HousekeepingTaskItem }) {
  const rows: [string, string][] = [
    ['Toà', task.facilityName],
    ['Phòng', `P.${task.roomCode}`],
    ['Ngày dọn', formatDateVN(task.scheduledDate)],
    ['Trạng thái', HOUSEKEEPING_STATUS_LABELS[task.status]],
    ['Nguồn', HOUSEKEEPING_SOURCE_LABELS[task.source]],
  ]
  const planned = movedFrom(task)
  if (planned) rows.push(['Ngày gốc', formatDateVN(planned)])
  if (task.guestName) rows.push(['Khách', task.guestName])
  if (task.contactChannel)
    rows.push([
      'Liên hệ',
      `${CONTACT_CHANNEL_LABELS[task.contactChannel as ContactChannel] ?? task.contactChannel}${task.contactHandle ? `: ${task.contactHandle}` : ''}`,
    ])
  if (task.assignedName) rows.push(['Người dọn', task.assignedName])
  rows.push(['Báo khách', task.guestNotifiedAt ? 'Đã báo' : 'Chưa báo'])
  return (
    <div
      role="tooltip"
      className="pointer-events-none invisible absolute bottom-full left-0 z-50 mb-2 w-max max-w-72 space-y-1.5 rounded-xl border border-border/80 bg-popover px-3 py-2.5 text-xs leading-snug text-popover-foreground opacity-0 shadow-md transition-opacity group-hover:visible group-hover:opacity-100"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-semibold break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {task.staleRoomChangeWarning && (
        <p className="font-medium text-rose-600">
          Khách đã đổi sang P.{task.staleRoomChangeWarning.newRoomCode}, lượt dọn này có thể thừa.
        </p>
      )}
      {task.note && (
        <div className="border-t border-border/70 pt-1">
          <p className="text-xs font-medium text-muted-foreground">Ghi chú</p>
          <p className="whitespace-pre-wrap">{task.note}</p>
        </div>
      )}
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
        'group relative cursor-pointer rounded-md border px-1.5 py-1 text-left text-xs transition hover:ring-1 hover:ring-primary/40',
        cardStyle(task.status, task.source),
        isDragging && 'opacity-30',
      )}
    >
      <TaskCardBody task={task} facilityColor={facilityColor} />
      {!isDragging && <TaskHoverDetails task={task} />}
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
}: {
  date: string
  inMonth: boolean
  isToday: boolean
  tasks: HousekeepingTaskItem[]
  facilityColors: Map<string, string>
  canDrag: boolean
  onSelectTask: (t: HousekeepingTaskItem) => void
  onQuickAdd?: (date: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}` })
  const dayNum = Number(date.slice(8))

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
        <div className="flex items-center gap-1">
          <span
            className={cn(
              'inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
              isToday && 'bg-primary text-primary-foreground',
            )}
          >
            {dayNum}
          </span>
          {tasks.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{tasks.length}</span>}
        </div>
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
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-1">
          {tasks.map((t) => (
            <SortableTaskCard
              key={t.id}
              task={t}
              facilityColor={facilityColors.get(t.facilityId) ?? FACILITY_COLORS[0]}
              canDrag={canDrag}
              onClick={() => onSelectTask(t)}
            />
          ))}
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
      // Mặc định nhóm theo toà; trong cùng toà theo thứ tự kéo thả (sortOrder) rồi mã phòng
      list.sort(
        (a, b) =>
          a.facilityName.localeCompare(b.facilityName, 'vi') ||
          a.sortOrder - b.sortOrder ||
          a.roomCode.localeCompare(b.roomCode, 'vi', { numeric: true }),
      )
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
  // Điện thoại bỏ các tuần cuối nằm hẳn ngoài tháng cho lịch ngắn lại.
  const mobileCells = cells.filter((_, i) => cells.slice(i - (i % 7), i - (i % 7) + 7).some((c) => c.inMonth))
  const selectedWeekday = WEEKDAY_SHORT_LABELS[cells.findIndex((c) => c.date === mobileSelectedDate) % 7]

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground max-lg:hidden">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-4 items-center justify-center rounded border border-violet-200 bg-violet-50">
            <Repeat weight="bold" className="size-2.5 text-violet-700" />
          </span>
          Lịch định kỳ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-4 rounded border border-border/80 bg-card" />
          Ngắn hạn
        </span>
      </div>
      {facilities.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground max-lg:hidden">
          <span>Cơ sở:</span>
          {facilities.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  'rounded border px-1.5 py-0.5 text-xs leading-none font-semibold',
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
          {WEEKDAY_SHORT_LABELS.map((d) => (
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
              />
            ))}
          </div>
          <DragOverlay>
            {activeTask ? (
              <div
                className={cn(
                  'w-40 rounded-md border px-1.5 py-1 text-left text-xs shadow-md',
                  cardStyle(activeTask.status, activeTask.source),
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
          <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted-foreground">
            {WEEKDAY_SHORT_LABELS.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {mobileCells.map((c) => {
              const count = tasksByDate.get(c.date)?.length ?? 0
              const selected = c.date === mobileSelectedDate
              return (
                <button
                  key={c.date}
                  type="button"
                  onClick={() => setMobileSelectedDate(c.date)}
                  className={cn(
                    'flex flex-col items-center rounded-lg py-1 text-xs',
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

        <div className="flex min-h-9 items-center justify-between gap-2">
          <h3 className="text-sm font-semibold tabular-nums">
            {selectedWeekday}, {formatDateVN(mobileSelectedDate).slice(0, 5)}
            <span className="ml-1.5 font-normal text-muted-foreground">{mobileTasks.length} lượt</span>
          </h3>
          {canDrag && onQuickAdd && (
            <button
              type="button"
              onClick={() => onQuickAdd(mobileSelectedDate)}
              className="inline-flex h-9 items-center gap-1 rounded-full bg-primary/10 px-3 text-[13px] font-semibold text-primary"
            >
              <Plus className="size-3.5" /> Thêm ngày này
            </button>
          )}
        </div>

        {mobileTasks.length === 0 ? (
          <div className="rounded-2xl border border-border/70 bg-card p-4 text-center text-sm text-muted-foreground">
            Không có lượt dọn trong ngày này.
          </div>
        ) : (
          <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {mobileTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTask(t)}
                className={cn(
                  'flex w-full items-center gap-2 px-4 py-2.5 text-left active:bg-muted/60',
                  t.status === 'declined' && 'text-muted-foreground',
                )}
              >
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    Phòng {t.roomCode}
                    <span
                      className={cn(
                        'rounded border px-1 py-px text-xs leading-tight font-semibold',
                        facilityColors.get(t.facilityId) ?? FACILITY_COLORS[0],
                      )}
                      title={t.facilityName}
                    >
                      {t.facilityCode}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <VisitTags task={t} />
                    {t.guestName}
                  </span>
                  {t.staleRoomChangeWarning && (
                    <span className="block text-xs font-medium text-rose-700">
                      Khách đã đổi sang P.{t.staleRoomChangeWarning.newRoomCode} — Bấm để xoá lịch cũ
                    </span>
                  )}
                </span>
                <span className={cn('shrink-0 text-xs font-semibold', STATUS_TEXT[t.status])}>
                  {HOUSEKEEPING_STATUS_LABELS[t.status]}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
