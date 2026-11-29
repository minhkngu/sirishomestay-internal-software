'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CalendarPlus, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Msg, useRun } from '@/components/use-run'
import { addMonths, todayVN } from '@/domain/dates'
import { moveHousekeepingTaskAction } from '../../actions'
import { HOUSEKEEPING_STATUS_LABELS, HOUSEKEEPING_STATUSES, type HousekeepingStatus } from '../../domain/constants'
import type { ActiveStayForHousekeeping, HousekeepingTaskItem } from '../../index'
import { AutoScheduleDialog } from './auto-schedule-dialog'
import { ManualTaskDialog } from './manual-task-dialog'
import { MonthCalendar } from './month-calendar'
import { TaskDetailDialog } from './task-detail-dialog'
import { TomorrowTab } from './tomorrow-tab'

export function HousekeepingPage({
  month,
  initialTab,
  tasks,
  tomorrowDate,
  tomorrowTemplate,
  tomorrowItems,
  facilities,
  rooms,
  assignees,
  activeStays,
  canClean,
}: {
  month: string
  initialTab: 'calendar' | 'tomorrow'
  tasks: HousekeepingTaskItem[]
  tomorrowDate: string
  tomorrowTemplate: string
  tomorrowItems: HousekeepingTaskItem[]
  facilities: { id: string; code: string; name: string }[]
  rooms: { id: string; facilityId: string; code: string }[]
  assignees: { id: string; fullName: string }[]
  activeStays: ActiveStayForHousekeeping[]
  canClean: boolean
}) {
  const router = useRouter()
  const { error, run } = useRun()
  const [tab, setTab] = useState<'calendar' | 'tomorrow'>(initialTab)
  const [optimisticMove, setOptimisticMove] = useState<{
    tasksRef: HousekeepingTaskItem[]
    taskId: string
    scheduledDate: string
    sortOrder: number
  } | null>(null)
  const activeOptimistic = optimisticMove && optimisticMove.tasksRef === tasks ? optimisticMove : null
  const localTasks = useMemo(
    () =>
      activeOptimistic
        ? tasks.map((t) =>
            t.id === activeOptimistic.taskId
              ? { ...t, scheduledDate: activeOptimistic.scheduledDate, sortOrder: activeOptimistic.sortOrder }
              : t,
          )
        : tasks,
    [tasks, activeOptimistic],
  )

  const [facilityId, setFacilityId] = useState('all')
  const [status, setStatus] = useState<'all' | HousekeepingStatus>('all')
  const [assignedTo, setAssignedTo] = useState('all')
  const [selectedTask, setSelectedTask] = useState<HousekeepingTaskItem | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualDefaultDate, setManualDefaultDate] = useState<string | undefined>(undefined)
  const [autoOpen, setAutoOpen] = useState(false)

  const filteredTasks = useMemo(() => {
    return localTasks.filter((t) => {
      if (facilityId !== 'all' && t.facilityId !== facilityId) return false
      if (status !== 'all' && t.status !== status) return false
      if (assignedTo !== 'all' && t.assignedTo !== assignedTo) return false
      return true
    })
  }, [localTasks, facilityId, status, assignedTo])

  const filteredTomorrow = useMemo(() => {
    return tomorrowItems.filter((t) => facilityId === 'all' || t.facilityId === facilityId)
  }, [tomorrowItems, facilityId])

  const staleCount = useMemo(
    () => filteredTasks.filter((t) => Boolean(t.staleRoomChangeWarning)).length,
    [filteredTasks],
  )

  function navigateMonth(nextMonth: string) {
    router.push(`/housekeeping?month=${nextMonth}`)
  }

  function handleMoveTask(taskId: string, targetDate: string, sortOrder: number) {
    setOptimisticMove({ tasksRef: tasks, taskId, scheduledDate: targetDate, sortOrder })
    run(async () => {
      const res = await moveHousekeepingTaskAction({ taskId, scheduledDate: targetDate, sortOrder })
      if (!res.ok) setOptimisticMove(null)
      return res
    })
  }

  const [y, m] = month.split('-')
  const monthPending = filteredTasks.filter((t) => t.status === 'pending').length
  const monthDone = filteredTasks.filter((t) => t.status === 'done').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Lịch dọn phòng</h1>
          <p className="text-sm text-muted-foreground">
            Theo dõi lịch dọn định kỳ 4 ngày, kéo thả điều chỉnh ngày và nhắn báo khách trước 1 ngày.
          </p>
        </div>
        {canClean && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAutoOpen(true)}>
              <CalendarPlus className="mr-1.5 size-4" /> Tạo lịch tự động
            </Button>
            <Button
              onClick={() => {
                setManualDefaultDate(undefined)
                setManualOpen(true)
              }}
            >
              <Plus className="mr-1.5 size-4" /> Thêm lượt dọn
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 divide-y divide-border/60 rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Tổng lịch tháng {m}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{filteredTasks.length}</p>
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Cần dọn</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{monthPending}</p>
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Đã dọn</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{monthDone}</p>
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted-foreground">Lịch ngày mai</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{filteredTomorrow.length}</p>
        </div>
      </div>

      <Msg error={error} ok={null} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'calendar' | 'tomorrow')}>
        <TabsList>
          <TabsTrigger value="calendar">Lịch dọn (Theo tháng)</TabsTrigger>
          <TabsTrigger value="tomorrow">Lịch dọn ngày mai</TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={facilityId}
                items={[
                  { value: 'all', label: 'Tất cả cơ sở' },
                  ...facilities.map((f) => ({ value: f.id, label: f.name })),
                ]}
                onValueChange={(v) => setFacilityId(v ?? 'all')}
              >
                <SelectTrigger className="h-9 w-44">
                  <SelectValue placeholder="Tất cả cơ sở" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả cơ sở</SelectItem>
                  {facilities.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={status}
                items={[
                  { value: 'all', label: 'Tất cả trạng thái' },
                  ...HOUSEKEEPING_STATUSES.map((s) => ({ value: s, label: HOUSEKEEPING_STATUS_LABELS[s] })),
                ]}
                onValueChange={(v) => setStatus((v ?? 'all') as 'all' | HousekeepingStatus)}
              >
                <SelectTrigger className="h-9 w-36">
                  <SelectValue placeholder="Trạng thái" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả trạng thái</SelectItem>
                  {HOUSEKEEPING_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {HOUSEKEEPING_STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={assignedTo}
                items={[
                  { value: 'all', label: 'Tất cả nhân viên' },
                  ...assignees.map((u) => ({ value: u.id, label: u.fullName })),
                ]}
                onValueChange={(v) => setAssignedTo(v ?? 'all')}
              >
                <SelectTrigger className="h-9 w-44">
                  <SelectValue placeholder="Tất cả nhân viên" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả nhân viên</SelectItem>
                  {assignees.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                onClick={() => navigateMonth(addMonths(`${month}-01`, -1).slice(0, 7))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="min-w-28 text-center text-sm font-semibold tabular-nums">
                Tháng {m}/{y}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                onClick={() => navigateMonth(addMonths(`${month}-01`, 1).slice(0, 7))}
              >
                <ChevronRight className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => navigateMonth(todayVN().slice(0, 7))}
              >
                Hôm nay
              </Button>
            </div>
          </div>

          {staleCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="size-4 shrink-0 text-amber-600" />
              <span>
                Có <strong>{staleCount}</strong> lượt dọn cũ ở phòng khách đã chuyển đi. Bấm vào thẻ có nhãn đỏ để xoá
                nhanh lịch cũ.
              </span>
            </div>
          )}

          <MonthCalendar
            key={month}
            month={month}
            tasks={filteredTasks}
            facilities={facilities}
            canDrag={canClean}
            onSelectTask={setSelectedTask}
            onMoveTask={handleMoveTask}
            onQuickAdd={(date) => {
              setManualDefaultDate(date)
              setManualOpen(true)
            }}
          />
        </TabsContent>

        <TabsContent value="tomorrow" className="space-y-4 pt-2">
          <div className="flex items-center gap-2">
            <Select
              value={facilityId}
              items={[
                { value: 'all', label: 'Tất cả cơ sở' },
                ...facilities.map((f) => ({ value: f.id, label: f.name })),
              ]}
              onValueChange={(v) => setFacilityId(v ?? 'all')}
            >
              <SelectTrigger className="h-9 w-48">
                <SelectValue placeholder="Tất cả cơ sở" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả cơ sở</SelectItem>
                {facilities.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <TomorrowTab date={tomorrowDate} template={tomorrowTemplate} items={filteredTomorrow} canClean={canClean} />
        </TabsContent>
      </Tabs>

      <TaskDetailDialog
        key={selectedTask?.id ?? 'none'}
        task={selectedTask}
        open={Boolean(selectedTask)}
        onOpenChange={(o) => {
          if (!o) setSelectedTask(null)
        }}
        assignees={assignees}
        canClean={canClean}
      />

      <ManualTaskDialog
        key={manualOpen ? `manual-${manualDefaultDate ?? 'today'}` : 'manual-closed'}
        open={manualOpen}
        onOpenChange={setManualOpen}
        facilities={facilities}
        rooms={rooms}
        activeStays={activeStays}
        assignees={assignees}
        defaultDate={manualDefaultDate}
        defaultFacilityId={facilityId !== 'all' ? facilityId : undefined}
      />

      <AutoScheduleDialog
        key={autoOpen ? 'auto-open' : 'auto-closed'}
        open={autoOpen}
        onOpenChange={setAutoOpen}
        facilities={facilities}
        rooms={rooms}
        activeStays={activeStays}
        assignees={assignees}
      />
    </div>
  )
}
