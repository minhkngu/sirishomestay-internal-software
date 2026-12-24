'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  BellIcon as Bell,
  ClockIcon as Clock,
  NotePencilIcon as FileEdit,
  CursorClickIcon as MousePointerClick,
  PlusIcon as Plus,
  PaperPlaneTiltIcon as Send,
  UsersThreeIcon as UsersThree,
  LightningIcon as Zap,
} from '@phosphor-icons/react/ssr'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { RowActions, RowDeleteButton, RowEditButton, RowMoreMenu } from '@/components/row-actions'
import { TimeField } from '@/components/time-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { todayVN, VN_TIME_ZONE } from '@/domain/dates'
import { MEMBER_TEMPLATES, previewMemberTemplate, type MemberTemplate } from '@/lib/telegram/member-messages'
import {
  TELEGRAM_CUSTOM_BUTTON_EVENT,
  TELEGRAM_EVENT_META,
  TELEGRAM_EVENTS_WITH_OWN_SETTINGS,
  TELEGRAM_NOTIFICATION_EVENTS,
  formatScheduleSummary,
  isCustomMessageEvent,
  isScheduledEventType,
  renderSamplePreview,
  type TelegramNotificationEventType,
} from '@/lib/telegram/notifications'
import { destinationLabel, splitDestinationTitle, topicTitle } from '@/lib/telegram/destination'
import {
  deleteTelegramGroupAction,
  deleteTelegramRuleAction,
  saveTelegramGroupAction,
  saveMemberTemplateAction,
  saveTelegramRuleAction,
  testTelegramGroupAction,
  toggleTelegramRuleAction,
} from '../actions'
import type { TelegramGroupRow, TelegramNotificationRuleRow, TelegramRecipient } from '../index'
import { TelegramTemplateDialog } from './telegram-template-dialog'

type Fac = { id: string; name: string }

/** Giá trị chọn "không gửi vào nhóm" (quy tắc chỉ gửi cho người). */
const NO_GROUP = '__none'

type Props = {
  groups: TelegramGroupRow[]
  rules: TelegramNotificationRuleRow[]
  /** Người đã liên kết Telegram, chọn làm nơi nhận tin riêng. */
  people?: TelegramRecipient[]
  facilities: Fac[]
  botUsername?: string | null
  section?: 'all' | 'groups' | 'rules'
}

function formatSentTime(value: Date | string | null | undefined): string {
  if (!value) return 'Chưa gửi lần nào'
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return 'Chưa rõ'
  return d.toLocaleString('vi-VN', {
    timeZone: VN_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={checked ? 'Đang bật — bấm để tắt' : 'Đang tắt — bấm để bật'}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      }`}
    >
      <span
        className={`inline-block size-4 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}

export function TelegramNotificationsSettings({
  groups,
  rules,
  people = [],
  facilities,
  botUsername,
  section = 'all',
}: Props) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [pending, start] = useTransition()
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null)
  const refreshRules = () => {
    void queryClient.invalidateQueries({ queryKey: ['telegram-enabled-events'] })
    router.refresh()
  }

  // Group modal state
  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<TelegramGroupRow | null>(null)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupChatId, setGroupChatId] = useState('')
  const [groupThreadId, setGroupThreadId] = useState('')
  const [groupAllowForward, setGroupAllowForward] = useState(false)
  const [groupTopicName, setGroupTopicName] = useState('')
  const [groupIsTopic, setGroupIsTopic] = useState(false)
  const [deletingGroup, setDeletingGroup] = useState<TelegramGroupRow | null>(null)

  // Rule modal state
  const [ruleModalOpen, setRuleModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<TelegramNotificationRuleRow | null>(null)
  const [ruleName, setRuleName] = useState('')
  const [ruleEventType, setRuleEventType] = useState<TelegramNotificationEventType>('invoice_payment')
  const [ruleGroupId, setRuleGroupId] = useState('')
  const [ruleUserIds, setRuleUserIds] = useState<string[]>([])
  const [ruleScheduleTime, setRuleScheduleTime] = useState('07:30')
  const [ruleScheduleMode, setRuleScheduleMode] = useState<'daily' | 'weekly' | 'once'>('daily')
  const [ruleScheduleDate, setRuleScheduleDate] = useState(() => todayVN())
  const [ruleScheduleDays, setRuleScheduleDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [ruleMessageTemplate, setRuleMessageTemplate] = useState('')
  const [ruleFacilityIds, setRuleFacilityIds] = useState<string[]>([])
  const [deletingRule, setDeletingRule] = useState<TelegramNotificationRuleRow | null>(null)
  /** Nút gửi tay đang chờ xác nhận gửi (gửi là nhắn thật vào Telegram). */
  const [sendingButton, setSendingButton] = useState<TelegramNotificationRuleRow | null>(null)

  // Template modal state
  const [tplTarget, setTplTarget] = useState<{
    initial: string
    eventType: TelegramNotificationEventType
    rule?: TelegramNotificationRuleRow
    groupId: string | null
    title: string
  } | null>(null)
  const [memberTarget, setMemberTarget] = useState<MemberTemplate | null>(null)

  const facilityMap = new Map(facilities.map((f) => [f.id, f.name]))
  const peopleMap = new Map(people.map((p) => [p.id, p]))
  // Gom theo nhóm Telegram: mục "cả nhóm" đứng trước, các topic của nhóm đó theo sau.
  const chats = useMemo(() => {
    const byChat = new Map<string, TelegramGroupRow[]>()
    for (const g of groups) byChat.set(g.chatId, [...(byChat.get(g.chatId) ?? []), g])
    return [...byChat.values()].map((rows) => {
      rows.sort((a, b) => (a.messageThreadId ?? 0) - (b.messageThreadId ?? 0))
      return { chatId: rows[0].chatId, name: splitDestinationTitle(rows[0]).chat, rows }
    })
  }, [groups])
  const destinations = useMemo(() => chats.flatMap((chat) => chat.rows), [chats])
  const groupLabelMap = useMemo(() => {
    const labels = destinations.map((g) => destinationLabel(g))
    // Hai nhóm trùng tên (vd. nhóm cũ trước khi nâng cấp) thì thêm 4 số cuối Chat ID để chọn đúng.
    return new Map(
      destinations.map((g, i) => [
        g.id,
        labels.indexOf(labels[i]) === labels.lastIndexOf(labels[i])
          ? labels[i]
          : `${labels[i]} (…${g.chatId.slice(-4)})`,
      ]),
    )
  }, [destinations])

  function openNewGroup() {
    setEditingGroup(null)
    setGroupTitle('')
    setGroupChatId('')
    setGroupThreadId('')
    setGroupTopicName('')
    setGroupIsTopic(false)
    setGroupAllowForward(false)
    setGroupModalOpen(true)
  }

  function openEditGroup(g: TelegramGroupRow) {
    setEditingGroup(g)
    setGroupTitle(splitDestinationTitle(g).chat)
    setGroupTopicName(splitDestinationTitle(g).topic)
    setGroupIsTopic(Boolean(g.messageThreadId))
    setGroupChatId(g.chatId)
    setGroupThreadId(g.messageThreadId ? String(g.messageThreadId) : '')
    setGroupAllowForward(g.allowForward)
    setGroupModalOpen(true)
  }

  function saveGroup() {
    const threadNum = groupIsTopic ? Number(groupThreadId.trim()) : null
    if (groupIsTopic && !(Number.isInteger(threadNum) && Number(threadNum) > 0)) {
      toast.error('Nhập Topic ID là số, hoặc chọn "Cả nhóm"')
      return
    }
    start(async () => {
      const res = await saveTelegramGroupAction({
        id: editingGroup?.id,
        title: groupIsTopic && groupTitle.trim() ? topicTitle(groupTitle.trim(), groupTopicName.trim()) : groupTitle,
        chatId: groupChatId,
        messageThreadId: threadNum,
        allowForward: groupAllowForward,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(editingGroup ? 'Đã cập nhật nơi nhận' : 'Đã thêm nơi nhận')
      setGroupModalOpen(false)
      router.refresh()
    })
  }

  function testGroup(g: TelegramGroupRow) {
    start(async () => {
      const res = await testTelegramGroupAction(g.id)
      if (!res.ok) toast.error(res.error)
      else toast.success(`Đã gửi tin thử tới ${destinationLabel(g)}`)
      // Nhóm vừa được nâng cấp thì Chat ID đã đổi khi gửi.
      router.refresh()
    })
  }

  function openNewRule(presetEventType?: TelegramNotificationEventType) {
    const firstEvent =
      (presetEventType ? TELEGRAM_EVENT_META[presetEventType] : undefined) ?? TELEGRAM_NOTIFICATION_EVENTS[0]
    setEditingRule(null)
    setRuleName(isCustomMessageEvent(firstEvent.code) ? '' : firstEvent.label)
    setRuleEventType(firstEvent.code)
    setRuleGroupId(destinations[0]?.id ?? '')
    setRuleUserIds([])
    setRuleScheduleTime(firstEvent.defaultScheduleTime ?? '08:00')
    setRuleScheduleMode('daily')
    setRuleScheduleDate(todayVN())
    setRuleScheduleDays([1, 2, 3, 4, 5])
    setRuleMessageTemplate('')
    setRuleFacilityIds([])
    setRuleModalOpen(true)
  }

  function openEditRule(r: TelegramNotificationRuleRow) {
    setEditingRule(r)
    setRuleName(r.name)
    setRuleEventType(r.eventType as TelegramNotificationEventType)
    setRuleGroupId(r.groupId ?? '')
    // Người đã gỡ liên kết hoặc nghỉ việc không còn trong danh sách, bỏ khỏi lựa chọn khi sửa.
    setRuleUserIds((r.userIds ?? []).filter((id) => peopleMap.has(id)))
    setRuleScheduleTime(
      r.scheduleTime ??
        TELEGRAM_EVENT_META[r.eventType as TelegramNotificationEventType]?.defaultScheduleTime ??
        '08:00',
    )
    if (r.scheduleDate) {
      setRuleScheduleMode('once')
      setRuleScheduleDate(r.scheduleDate)
      setRuleScheduleDays([1, 2, 3, 4, 5])
    } else if (r.scheduleDays && r.scheduleDays.length > 0 && r.scheduleDays.length < 7) {
      setRuleScheduleMode('weekly')
      setRuleScheduleDate(todayVN())
      setRuleScheduleDays(r.scheduleDays)
    } else {
      setRuleScheduleMode('daily')
      setRuleScheduleDate(todayVN())
      setRuleScheduleDays([1, 2, 3, 4, 5])
    }
    setRuleMessageTemplate(r.messageTemplate ?? '')
    setRuleFacilityIds(r.facilityIds ?? [])
    setRuleModalOpen(true)
  }

  function handleSelectEventType(nextType: TelegramNotificationEventType) {
    const prevMeta = TELEGRAM_EVENT_META[ruleEventType]
    const nextMeta = TELEGRAM_EVENT_META[nextType]
    setRuleEventType(nextType)
    if (!ruleName.trim() || ruleName === prevMeta?.label) {
      setRuleName(nextType === 'custom_scheduled' ? '' : nextMeta.label)
    }
    if (nextMeta.defaultScheduleTime) {
      setRuleScheduleTime(nextMeta.defaultScheduleTime)
    }
  }

  function toggleScheduleDay(day: number) {
    setRuleScheduleDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]))
  }

  function toggleFacility(facId: string) {
    setRuleFacilityIds((prev) => (prev.includes(facId) ? prev.filter((id) => id !== facId) : [...prev, facId]))
  }

  /** Người thuộc phạm vi cơ sở đang chọn của quy tắc; quản trị viên thuộc mọi cơ sở. Tin hẹn giờ tuỳ chọn không theo cơ sở. */
  function scopedPeople() {
    const facilityScope = isCustomMessageEvent(ruleEventType) ? [] : ruleFacilityIds
    return people.filter(
      (p) => !facilityScope.length || p.isAdmin || p.facilityIds.some((id) => facilityScope.includes(id)),
    )
  }

  function toggleUser(userId: string) {
    setRuleUserIds((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]))
  }

  /** Nơi nhận của một quy tắc để hiện cho người dùng: nhóm và tên những người đã chọn. */
  function targetsLabel(r: TelegramNotificationRuleRow) {
    const parts: string[] = []
    if (r.groupId) parts.push(groupLabelMap.get(r.groupId) ?? r.groupTitle ?? 'Nhóm')
    const names = (r.userIds ?? []).map((id) => peopleMap.get(id)?.name).filter((n): n is string => !!n)
    const others = (r.userIds ?? []).length - names.length
    if (names.length) parts.push(names.join(', '))
    if (others > 0) parts.push(`${others} người chưa liên kết`)
    return parts.join(' · ') || 'Chưa có nơi nhận'
  }

  function saveRule() {
    // Đổi phạm vi cơ sở có thể làm một người đã chọn không còn thuộc phạm vi: bỏ họ trước khi lưu.
    const scopedIds = new Set(scopedPeople().map((p) => p.id))
    const chosenUserIds = ruleUserIds.filter((id) => scopedIds.has(id))
    if (!ruleGroupId && chosenUserIds.length === 0) {
      toast.error('Chọn nhóm hoặc ít nhất một người nhận thông báo')
      return
    }
    const isCustom = isCustomMessageEvent(ruleEventType)
    const isCustomTimed = ruleEventType === 'custom_scheduled'
    if (ruleEventType === TELEGRAM_CUSTOM_BUTTON_EVENT && !ruleName.trim()) {
      toast.error('Đặt tên cho nút để nhận ra khi cần bấm')
      return
    }
    if (isCustom && !ruleMessageTemplate.trim()) {
      toast.error('Vui lòng nhập nội dung thông báo cần gửi')
      return
    }
    if (isCustomTimed && ruleScheduleMode === 'weekly' && ruleScheduleDays.length === 0) {
      toast.error('Chọn ít nhất một thứ trong tuần')
      return
    }
    start(async () => {
      const res = await saveTelegramRuleAction({
        id: editingRule?.id,
        name: ruleName,
        eventType: ruleEventType,
        groupId: ruleGroupId || null,
        userIds: chosenUserIds,
        facilityIds: isCustom ? [] : ruleFacilityIds,
        enabled: editingRule?.enabled ?? true,
        scheduleTime: isScheduledEventType(ruleEventType) ? ruleScheduleTime : null,
        scheduleDate: isCustomTimed && ruleScheduleMode === 'once' ? ruleScheduleDate : null,
        scheduleDays: isCustomTimed && ruleScheduleMode === 'weekly' ? ruleScheduleDays : null,
        ...(isCustom ? { messageTemplate: ruleMessageTemplate } : {}),
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(
        ruleEventType === TELEGRAM_CUSTOM_BUTTON_EVENT
          ? editingRule
            ? 'Đã cập nhật nút'
            : 'Đã tạo nút gửi tay'
          : editingRule
            ? 'Đã cập nhật quy tắc'
            : 'Đã tạo quy tắc thông báo',
      )
      setRuleModalOpen(false)
      refreshRules()
    })
  }

  async function runRuleNow(rule: TelegramNotificationRuleRow) {
    setRunningRuleId(rule.id)
    try {
      const res = await fetch('/api/telegram/notifications/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ruleId: rule.id }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        toast.error(data.error || 'Gửi thất bại')
      } else {
        toast.success(`Đã gửi thông báo tới ${targetsLabel(rule)}`)
      }
      router.refresh()
    } finally {
      setRunningRuleId(null)
    }
  }

  const botMention = botUsername ? `@${botUsername.replace(/^@/, '')}` : '@sirispms_bot'
  // Nút tuỳ chỉnh có khu riêng vì tạo được nhiều nút; các nút còn lại gắn với một tab, mỗi loại một quy tắc.
  const manualEvents = TELEGRAM_NOTIFICATION_EVENTS.filter(
    (e) => e.mode === 'manual' && e.code !== TELEGRAM_CUSTOM_BUTTON_EVENT,
  )
  const customButtons = rules.filter((r) => r.eventType === TELEGRAM_CUSTOM_BUTTON_EVENT)
  const autoEvents = TELEGRAM_NOTIFICATION_EVENTS.filter(
    (e) => e.mode !== 'manual' && !TELEGRAM_EVENTS_WITH_OWN_SETTINGS.includes(e.code),
  )
  // Không hiện quy tắc của loại đã bỏ, và loại có trang cấu hình riêng (Duyệt đề nghị chi, Duyệt sửa chấm công).
  const autoRules = rules.filter((r) => {
    const meta = TELEGRAM_EVENT_META[r.eventType as TelegramNotificationEventType]
    return !!meta && meta.mode !== 'manual' && !TELEGRAM_EVENTS_WITH_OWN_SETTINGS.includes(meta.code)
  })

  function saveManualButtonRule(
    ev: (typeof manualEvents)[number],
    existing: TelegramNotificationRuleRow | undefined,
    nextGroupId: string,
    nextEnabled: boolean,
  ) {
    if (!nextGroupId && !existing?.userIds?.length) {
      toast.error('Hãy kết nối ít nhất 1 nhóm Telegram trước')
      return
    }
    start(async () => {
      const res = await saveTelegramRuleAction({
        id: existing?.id,
        name: existing?.name || ev.label,
        eventType: ev.code,
        groupId: nextGroupId || null,
        userIds: existing?.userIds ?? [],
        facilityIds: existing?.facilityIds ?? [],
        enabled: nextEnabled,
        scheduleTime: null,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(nextEnabled ? `Đã bật "${ev.label}"` : `Đã tắt "${ev.label}"`)
      refreshRules()
    })
  }

  function openTemplateEditor(eventType: TelegramNotificationEventType, rule?: TelegramNotificationRuleRow) {
    const meta = TELEGRAM_EVENT_META[eventType]
    // Quy tắc đã có giữ nguyên nơi nhận (kể cả khi chỉ gửi cho người); quy tắc mới gửi vào nhóm đầu tiên.
    const groupId = rule ? rule.groupId : (destinations[0]?.id ?? null)
    if (!rule && !groupId) {
      toast.error('Hãy kết nối ít nhất 1 nhóm Telegram trước')
      return
    }
    setTplTarget({
      eventType,
      rule,
      groupId,
      title: rule?.name || meta.label,
      initial: rule?.messageTemplate?.trim() ? rule.messageTemplate : meta.defaultTemplate,
    })
  }

  function saveMemberMessage(meta: MemberTemplate, text: string) {
    start(async () => {
      const res = await saveMemberTemplateAction({ code: meta.code, template: text })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success('Đã lưu mẫu tin nhắn Telegram')
      setMemberTarget(null)
      refreshRules()
    })
  }

  function saveTemplate(text: string) {
    if (!tplTarget) return
    const meta = TELEGRAM_EVENT_META[tplTarget.eventType]
    const isDefault = text.trim() === meta.defaultTemplate.trim()
    start(async () => {
      const res = await saveTelegramRuleAction({
        id: tplTarget.rule?.id,
        name: tplTarget.rule?.name || meta.label,
        eventType: tplTarget.eventType,
        groupId: tplTarget.groupId,
        userIds: tplTarget.rule?.userIds ?? [],
        facilityIds: tplTarget.rule?.facilityIds ?? [],
        enabled: tplTarget.rule?.enabled ?? true,
        scheduleTime: tplTarget.rule?.scheduleTime ?? null,
        messageTemplate: isDefault ? null : text.trim(),
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success('Đã lưu mẫu tin nhắn Telegram')
      setTplTarget(null)
      refreshRules()
    })
  }

  const showGroups = section === 'all' || section === 'groups'
  const showRules = section === 'all' || section === 'rules'

  return (
    <div className="max-w-4xl space-y-4">
      {/* Khối 1: Nhóm Telegram và topic đã kết nối */}
      {showGroups && (
        <>
          <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-base font-semibold text-foreground">Nhóm và topic nhận thông báo</h2>
                <p className="text-xs text-muted-foreground">
                  Thêm <strong>{botMention}</strong> vào nhóm rồi gõ{' '}
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">/connect</code>. Gõ ở mục chung
                  thì tin gửi cho <strong>cả nhóm</strong>; mở một <strong>topic</strong> rồi gõ thì tin vào riêng topic
                  đó.
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={openNewGroup}>
                <Plus className="mr-1.5 size-4" />
                Thêm thủ công
              </Button>
            </div>

            {chats.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-6 text-center text-xs text-muted-foreground">
                Chưa có nhóm Telegram nào. Hãy thêm bot vào nhóm rồi gõ <code>/connect</code> hoặc bấm &ldquo;Thêm thủ
                công&rdquo;.
              </div>
            ) : (
              <div className="space-y-2">
                {chats.map((chat) => (
                  <div key={chat.chatId} className="overflow-hidden rounded-xl border border-border/70">
                    <div className="flex items-start gap-2 bg-muted/50 px-3 py-2">
                      <UsersThree className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">{chat.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {chat.rows[0].chatType === 'group' ? 'Nhóm thường (không có topic)' : 'Siêu nhóm'} · Chat ID{' '}
                          {chat.chatId}
                        </p>
                      </div>
                    </div>
                    <div className="divide-y divide-border/60">
                      {chat.rows.map((g) => {
                        const label = destinationLabel(g)
                        const topic = splitDestinationTitle(g).topic
                        return (
                          <div
                            key={g.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${g.messageThreadId ? 'pl-9' : ''}`}
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center whitespace-nowrap rounded-full border border-transparent h-5.5 px-2 text-xs leading-none font-medium ${
                                  g.messageThreadId ? 'bg-sky-500/15 text-sky-700' : 'bg-primary/10 text-primary'
                                }`}
                              >
                                {g.messageThreadId ? 'Topic' : 'Cả nhóm'}
                              </span>
                              <span className="min-w-0 truncate text-foreground">
                                {g.messageThreadId ? topic || `#${g.messageThreadId}` : 'Mục chung'}
                              </span>
                              {g.allowForward && (
                                <span
                                  className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-amber-500/15 h-5.5 px-2 text-xs leading-none font-medium text-amber-700"
                                  title="Tin bot gửi vào đây có thể chuyển tiếp, sao chép và lưu"
                                >
                                  Cho chuyển tiếp
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={pending}
                                onClick={() => testGroup(g)}
                              >
                                <Send className="mr-1 size-3.5" />
                                Gửi thử
                              </Button>
                              <RowActions>
                                <RowEditButton label={`Sửa ${label}`} onClick={() => openEditGroup(g)} />
                                <RowDeleteButton label={`Xoá ${label}`} onClick={() => setDeletingGroup(g)} />
                              </RowActions>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Khối 2: Nút gửi tin nhắn trên các tab */}
          <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">Nút gửi tin nhắn trên các tab</h2>
              <p className="text-xs text-muted-foreground">
                Bật/tắt và chọn nơi nhận (cả nhóm hoặc một topic) cho các nút gửi tay trên từng tab. Tắt ở đây thì nút
                trên tab đó sẽ tự ẩn đi.
              </p>
            </div>
            <div className="divide-y divide-border/60 rounded-xl border border-border/70">
              {manualEvents.map((ev) => {
                const rule = rules.find((r) => r.eventType === ev.code)
                const selectedGroupId = rule ? (rule.groupId ?? '') : (destinations[0]?.id ?? '')
                return (
                  <div
                    key={ev.code}
                    className="flex flex-col gap-3 p-4 text-sm lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <MousePointerClick className="size-4 shrink-0 text-sky-600" />
                        <span className="font-semibold text-foreground">{ev.label}</span>
                        {rule?.messageTemplate?.trim() && (
                          <span className="shrink-0 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-primary/10 h-5.5 px-2 text-xs leading-none font-medium text-primary">
                            Mẫu riêng
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">{ev.description}</p>
                      {rule?.lastError && <p className="text-xs text-destructive">Lỗi gần nhất: {rule.lastError}</p>}
                    </div>
                    <div className="flex items-center gap-2 lg:shrink-0">
                      <Select
                        value={selectedGroupId}
                        disabled={pending || groups.length === 0}
                        onValueChange={(nextGroupId) => {
                          if (!nextGroupId) return
                          saveManualButtonRule(ev, rule, nextGroupId, rule?.enabled ?? true)
                        }}
                      >
                        <SelectTrigger className="w-full sm:w-64">
                          <SelectValue placeholder={groups.length === 0 ? 'Chưa có nhóm' : 'Chọn nơi nhận...'}>
                            {selectedGroupId ? (groupLabelMap.get(selectedGroupId) ?? 'Chọn nơi nhận...') : undefined}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {destinations.map((g) => (
                            <SelectItem key={g.id} value={g.id}>
                              {groupLabelMap.get(g.id)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <ToggleSwitch
                        checked={Boolean(rule?.enabled)}
                        disabled={pending || groups.length === 0}
                        label={`Bật hoặc tắt ${ev.label}`}
                        onChange={() => {
                          if (rule) {
                            start(async () => {
                              const res = await toggleTelegramRuleAction(rule.id, !rule.enabled)
                              if (!res.ok) toast.error(res.error)
                              else {
                                toast.success(!rule.enabled ? `Đã bật "${ev.label}"` : `Đã tắt "${ev.label}"`)
                                refreshRules()
                              }
                            })
                          } else {
                            saveManualButtonRule(ev, undefined, selectedGroupId, true)
                          }
                        }}
                      />
                      <RowMoreMenu
                        label={`Thao tác ${ev.label}`}
                        items={[
                          {
                            key: 'template',
                            label: 'Sửa mẫu tin nhắn',
                            icon: <FileEdit className="size-4" />,
                            disabled: pending || groups.length === 0,
                            onSelect: () => openTemplateEditor(ev.code, rule),
                          },
                          ...(rule
                            ? [
                                {
                                  key: 'test',
                                  label: 'Gửi thử vào nhóm',
                                  icon: <Send className="size-4" />,
                                  disabled: pending || runningRuleId === rule.id,
                                  onSelect: () => runRuleNow(rule),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Khối 2b: Nút gửi tay do người dùng tự tạo */}
          <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-base font-semibold text-foreground">Nút gửi tay do bạn tạo</h2>
                <p className="text-xs text-muted-foreground">
                  Soạn sẵn nội dung và nơi nhận cho một tin hay gửi, khi cần thì bấm Gửi. Tin chỉ đi khi bạn bấm và xác
                  nhận.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={groups.length === 0}
                onClick={() => openNewRule(TELEGRAM_CUSTOM_BUTTON_EVENT)}
              >
                <Plus className="mr-1.5 size-4" />
                Tạo nút
              </Button>
            </div>
            {customButtons.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
                Chưa có nút nào. Bấm &quot;Tạo nút&quot; để soạn nút đầu tiên.
              </p>
            ) : (
              <div className="divide-y divide-border/60 rounded-xl border border-border/70">
                {customButtons.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col gap-3 p-4 text-sm lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <MousePointerClick className="size-4 shrink-0 text-sky-600" />
                        <span className="font-semibold text-foreground">{r.name}</span>
                      </div>
                      <p className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">
                        {r.messageTemplate}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          Gửi đến: <strong className="text-foreground">{targetsLabel(r)}</strong>
                        </span>
                        <span>· Gửi gần nhất: {formatSentTime(r.lastSentAt)}</span>
                      </div>
                      {r.lastError && <p className="text-xs text-destructive">Lỗi gần nhất: {r.lastError}</p>}
                    </div>
                    <div className="flex items-center gap-2 lg:shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        disabled={pending || runningRuleId === r.id}
                        onClick={() => setSendingButton(r)}
                      >
                        <Send className="mr-1.5 size-4" />
                        Gửi
                      </Button>
                      <RowActions>
                        <RowEditButton label={`Sửa nút ${r.name}`} onClick={() => openEditRule(r)} />
                        <RowDeleteButton label={`Xoá nút ${r.name}`} onClick={() => setDeletingRule(r)} />
                      </RowActions>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {showRules && (
        <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">Tin riêng cho người được giao và theo dõi</h2>
            <p className="text-xs text-muted-foreground">
              Sự cố và công việc luôn báo riêng cho người có tên, không gửi vào nhóm. Ở đây chỉ sửa nội dung tin.
            </p>
          </div>
          <div className="divide-y divide-border/60 rounded-xl border border-border/70">
            {MEMBER_TEMPLATES.map((t) => (
              <div key={t.code} className="flex items-center justify-between gap-3 p-4 text-sm">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {t.subject === 'sự cố' ? 'Sự cố' : 'Công việc'}: {t.label}
                    </span>
                    {rules.some((r) => r.eventType === t.code) && (
                      <span className="inline-flex h-5.5 items-center whitespace-nowrap rounded-full border border-transparent bg-primary/10 px-2 text-xs leading-none font-medium text-primary">
                        Mẫu riêng
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{t.description}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => setMemberTarget(t)}
                >
                  <FileEdit className="mr-1.5 size-4" />
                  Sửa mẫu
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Khối 3: Thông báo tự động & hẹn giờ */}
      {showRules && (
        <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-semibold text-foreground">Thông báo tự động &amp; hẹn giờ</h2>
              <p className="text-xs text-muted-foreground">
                Chọn loại thông báo báo ngay (Tài chính, Chung) hoặc gửi định kỳ theo giờ (Lịch dọn phòng, Tổng kết cuối
                ngày). Tin hẹn giờ được kiểm tra mỗi 30 phút nên có thể đến muộn tối đa khoảng 30 phút so với giờ hẹn.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openNewRule('custom_scheduled')}
                disabled={groups.length === 0}
              >
                <Clock className="mr-1.5 size-4" />
                Hẹn giờ gửi tin
              </Button>
              <Button type="button" size="sm" onClick={() => openNewRule()} disabled={groups.length === 0}>
                <Plus className="mr-1.5 size-4" />
                Thêm quy tắc
              </Button>
            </div>
          </div>

          {autoRules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-6 text-center text-xs text-muted-foreground">
              Chưa có quy tắc tự động nào.{' '}
              {groups.length === 0 ? 'Hãy kết nối ít nhất 1 nhóm Telegram trước.' : 'Bấm "Thêm quy tắc" để bắt đầu.'}
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-xl border border-border/70">
              {autoRules.map((r) => {
                const meta = TELEGRAM_EVENT_META[r.eventType as TelegramNotificationEventType]
                const scheduled = isScheduledEventType(r.eventType)
                const scopeLabel =
                  r.facilityIds?.length > 0
                    ? r.facilityIds.map((id) => facilityMap.get(id) ?? id).join(', ')
                    : 'Tất cả cơ sở'
                return (
                  <div
                    key={r.id}
                    className="flex flex-col gap-3 p-4 text-sm lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Bell className="size-3.5 shrink-0 text-primary" />
                        <span className="font-semibold text-foreground">{r.name}</span>
                        {r.messageTemplate?.trim() && (
                          <span className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-primary/10 h-5.5 px-2 text-xs leading-none font-medium text-primary">
                            Mẫu riêng
                          </span>
                        )}
                        {scheduled ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-transparent bg-amber-500/10 h-5.5 px-2 text-xs leading-none font-medium text-amber-700">
                            <Clock className="size-3" />
                            {formatScheduleSummary({
                              scheduleTime: r.scheduleTime || meta?.defaultScheduleTime,
                              scheduleDate: r.scheduleDate,
                              scheduleDays: r.scheduleDays,
                            })}
                          </span>
                        ) : meta?.mode === 'manual' ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-transparent bg-sky-500/10 h-5.5 px-2 text-xs leading-none font-medium text-sky-700">
                            <MousePointerClick className="size-3" />
                            Nút trên tab
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-transparent bg-emerald-500/10 h-5.5 px-2 text-xs leading-none font-medium text-emerald-700">
                            <Zap className="size-3" />
                            Báo ngay
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          Gửi đến: <strong className="text-foreground">{targetsLabel(r)}</strong>
                        </span>
                        <span>· Phạm vi: {scopeLabel}</span>
                        <span>· Gửi gần nhất: {formatSentTime(r.lastSentAt)}</span>
                      </div>
                      {r.lastError && <p className="text-xs text-destructive">Lỗi gần nhất: {r.lastError}</p>}
                    </div>

                    <div className="flex items-center gap-2 lg:shrink-0">
                      <ToggleSwitch
                        checked={r.enabled}
                        disabled={pending}
                        label={`Bật hoặc tắt ${r.name}`}
                        onChange={() =>
                          start(async () => {
                            const res = await toggleTelegramRuleAction(r.id, !r.enabled)
                            if (!res.ok) toast.error(res.error)
                            else refreshRules()
                          })
                        }
                      />
                      <RowActions>
                        <RowMoreMenu
                          label={`Thao tác ${r.name}`}
                          items={[
                            {
                              key: 'template',
                              label: 'Sửa mẫu tin nhắn',
                              icon: <FileEdit className="size-4" />,
                              disabled: pending,
                              onSelect: () => openTemplateEditor(r.eventType as TelegramNotificationEventType, r),
                            },
                            {
                              key: 'run',
                              label: scheduled ? 'Gửi ngay' : 'Gửi thử',
                              icon: <Send className="size-4" />,
                              disabled: pending || runningRuleId === r.id,
                              onSelect: () => runRuleNow(r),
                            },
                          ]}
                        />
                        <RowEditButton label={`Sửa quy tắc ${r.name}`} onClick={() => openEditRule(r)} />
                        <RowDeleteButton label={`Xoá quy tắc ${r.name}`} onClick={() => setDeletingRule(r)} />
                      </RowActions>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Dialog thêm/sửa nơi nhận */}
      <FormDialog
        open={groupModalOpen}
        onOpenChange={setGroupModalOpen}
        title={editingGroup ? 'Sửa nơi nhận' : 'Thêm nơi nhận thủ công'}
        description="Cách nhanh hơn: thêm bot vào nhóm rồi gõ /connect ở mục chung hoặc trong topic cần nhận."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Gửi đến</Label>
            <div role="radiogroup" aria-label="Gửi đến" className="grid grid-cols-2 gap-2">
              {[false, true].map((isTopic) => (
                <Button
                  key={String(isTopic)}
                  type="button"
                  role="radio"
                  aria-checked={groupIsTopic === isTopic}
                  variant={groupIsTopic === isTopic ? 'default' : 'outline'}
                  onClick={() => setGroupIsTopic(isTopic)}
                >
                  {isTopic ? 'Một topic' : 'Cả nhóm'}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-group-title">Tên nhóm</Label>
            <Input
              id="tg-group-title"
              placeholder="Ví dụ: Siris vận hành"
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-group-chatid">Chat ID của nhóm</Label>
            <Input
              id="tg-group-chatid"
              placeholder="-1001234567890"
              value={groupChatId}
              onChange={(e) => setGroupChatId(e.target.value)}
            />
          </div>
          {groupIsTopic && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="tg-group-topicname">Tên topic</Label>
                <Input
                  id="tg-group-topicname"
                  placeholder="Ví dụ: Kỹ thuật"
                  value={groupTopicName}
                  onChange={(e) => setGroupTopicName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tg-group-threadid">Topic ID</Label>
                <Input
                  id="tg-group-threadid"
                  inputMode="numeric"
                  placeholder="12"
                  value={groupThreadId}
                  onChange={(e) => setGroupThreadId(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Sao chép link một tin trong topic: t.me/c/…/<strong>12</strong>/345, số ở giữa là Topic ID.
                </p>
              </div>
            </>
          )}
          <div className="flex items-start justify-between gap-3 rounded-lg border border-border/70 p-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Cho phép chuyển tiếp tin</p>
              <p className="text-xs text-muted-foreground">
                Tắt (mặc định): thành viên không chuyển tiếp, sao chép hay lưu được tin bot gửi vào đây. Bật thì tin gửi
                sau đó mới chuyển tiếp được; tin đã gửi vẫn bị chặn.
              </p>
            </div>
            <ToggleSwitch
              checked={groupAllowForward}
              label="Cho phép chuyển tiếp tin"
              onChange={() => setGroupAllowForward((v) => !v)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGroupModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="button" disabled={pending} onClick={saveGroup}>
              Lưu
            </Button>
          </div>
        </div>
      </FormDialog>

      {/* Dialog thêm/sửa quy tắc */}
      <FormDialog
        open={ruleModalOpen}
        onOpenChange={setRuleModalOpen}
        title={
          ruleEventType === TELEGRAM_CUSTOM_BUTTON_EVENT
            ? editingRule
              ? 'Sửa nút gửi tay'
              : 'Tạo nút gửi tay'
            : editingRule
              ? 'Chỉnh sửa quy tắc thông báo'
              : 'Thêm quy tắc thông báo'
        }
      >
        <div className="space-y-4">
          {ruleEventType !== TELEGRAM_CUSTOM_BUTTON_EVENT && (
            <div className="space-y-1.5">
              <Label htmlFor="tg-rule-event">Loại thông báo</Label>
              <Select
                value={ruleEventType}
                onValueChange={(v) => v && handleSelectEventType(v as TelegramNotificationEventType)}
              >
                <SelectTrigger id="tg-rule-event" className="w-full">
                  <SelectValue>
                    {TELEGRAM_EVENT_META[ruleEventType]
                      ? `${TELEGRAM_EVENT_META[ruleEventType].mode === 'realtime' ? '⚡ ' : '⏰ '}${TELEGRAM_EVENT_META[ruleEventType].label}`
                      : ruleEventType}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {autoEvents.map((ev) => (
                    <SelectItem key={ev.code} value={ev.code}>
                      {ev.mode === 'realtime' ? '⚡ ' : '⏰ '}
                      {ev.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{TELEGRAM_EVENT_META[ruleEventType]?.description}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="tg-rule-name">
              {ruleEventType === TELEGRAM_CUSTOM_BUTTON_EVENT ? 'Tên nút' : 'Tên quy tắc'}
            </Label>
            <Input id="tg-rule-name" value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tg-rule-group">Gửi vào nhóm (cả nhóm hoặc topic)</Label>
            <Select value={ruleGroupId || NO_GROUP} onValueChange={(v) => v && setRuleGroupId(v === NO_GROUP ? '' : v)}>
              <SelectTrigger id="tg-rule-group" className="w-full">
                <SelectValue placeholder="Chọn nơi nhận...">
                  {ruleGroupId ? (groupLabelMap.get(ruleGroupId) ?? 'Chọn nơi nhận...') : 'Không gửi vào nhóm'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_GROUP}>Không gửi vào nhóm</SelectItem>
                {destinations.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {groupLabelMap.get(g.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isScheduledEventType(ruleEventType) && (
            <div className="space-y-3">
              {ruleEventType === 'custom_scheduled' && (
                <div className="space-y-2">
                  <Label>Tần suất gửi</Label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['daily', 'Hàng ngày'],
                        ['weekly', 'Theo thứ trong tuần'],
                        ['once', 'Một lần theo ngày'],
                      ] as const
                    ).map(([mode, label]) => (
                      <Button
                        key={mode}
                        type="button"
                        size="sm"
                        variant={ruleScheduleMode === mode ? 'default' : 'outline'}
                        onClick={() => setRuleScheduleMode(mode)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  {ruleScheduleMode === 'weekly' && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(
                        [
                          [1, 'T2'],
                          [2, 'T3'],
                          [3, 'T4'],
                          [4, 'T5'],
                          [5, 'T6'],
                          [6, 'T7'],
                          [0, 'CN'],
                        ] as const
                      ).map(([day, label]) => {
                        const active = ruleScheduleDays.includes(day)
                        return (
                          <Button
                            key={day}
                            type="button"
                            size="sm"
                            variant={active ? 'default' : 'outline'}
                            className="h-8 px-2.5"
                            onClick={() => toggleScheduleDay(day)}
                          >
                            {label}
                          </Button>
                        )
                      })}
                    </div>
                  )}
                  {ruleScheduleMode === 'once' && (
                    <div className="space-y-1.5 pt-1">
                      <Label htmlFor="tg-rule-date">Ngày gửi</Label>
                      <DateField
                        id="tg-rule-date"
                        ariaLabel="Ngày gửi"
                        className="w-44"
                        value={ruleScheduleDate}
                        onValueChange={(next) => setRuleScheduleDate(next)}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="tg-rule-time">Giờ gửi (giờ VN)</Label>
                <TimeField
                  id="tg-rule-time"
                  ariaLabel="Giờ gửi"
                  className="w-44"
                  value={ruleScheduleTime}
                  onValueChange={(next) =>
                    setRuleScheduleTime(next || TELEGRAM_EVENT_META[ruleEventType]?.defaultScheduleTime || '08:00')
                  }
                />
                {ruleEventType === 'housekeeping_tomorrow' && (
                  <p className="text-xs text-muted-foreground">
                    Giờ này cũng được dùng làm mốc hiện nhắc Lịch dọn ngày mai trên Dashboard.
                  </p>
                )}
              </div>
            </div>
          )}

          {isCustomMessageEvent(ruleEventType) ? (
            <div className="space-y-2">
              <Label htmlFor="tg-rule-message">Nội dung thông báo</Label>
              <div className="flex flex-wrap gap-1.5">
                {TELEGRAM_EVENT_META[ruleEventType].variables.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() =>
                      setRuleMessageTemplate((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}{{${v.key}}}`)
                    }
                    className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs hover:bg-muted"
                    title={v.label}
                  >
                    + {`{{${v.key}}}`}
                  </button>
                ))}
              </div>
              <Textarea
                id="tg-rule-message"
                rows={5}
                value={ruleMessageTemplate}
                onChange={(e) => setRuleMessageTemplate(e.target.value)}
                placeholder={
                  ruleEventType === TELEGRAM_CUSTOM_BUTTON_EVENT
                    ? 'Ví dụ: 📢 Cả nhà chú ý, ngày {{ngay}} họp giao ban lúc 9h'
                    : 'Ví dụ: 📢 Nhắc lịch họp giao ban lúc {{gio}} ngày {{ngay}}'
                }
              />
              <p className="text-xs text-muted-foreground">
                Hỗ trợ thẻ Telegram HTML cơ bản: &lt;b&gt;đậm&lt;/b&gt;, &lt;i&gt;nghiêng&lt;/i&gt;.
              </p>
            </div>
          ) : (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Phạm vi cơ sở</legend>
              <p className="text-xs text-muted-foreground">Không chọn cơ sở nào = áp dụng cho tất cả cơ sở.</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {facilities.map((f) => (
                  <label key={f.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={ruleFacilityIds.includes(f.id)}
                      onChange={() => toggleFacility(f.id)}
                    />
                    {f.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              Gửi riêng cho người
              {ruleUserIds.length > 0 && (
                <span className="font-normal text-muted-foreground"> · đã chọn {ruleUserIds.length}</span>
              )}
            </legend>
            <p className="text-xs text-muted-foreground">
              Chọn được nhiều người, gửi thêm vào tin của nhóm hoặc thay cho nhóm. Chỉ hiện người đã liên kết Telegram
              {!isCustomMessageEvent(ruleEventType) && ruleFacilityIds.length > 0 ? ' thuộc các cơ sở đã chọn' : ''}.
            </p>
            {scopedPeople().length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có ai phù hợp đã liên kết Telegram.</p>
            ) : (
              <div className="grid max-h-48 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {scopedPeople().map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={ruleUserIds.includes(p.id)} onChange={() => toggleUser(p.id)} />
                    <span className="min-w-0 truncate">{p.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{p.telegram}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRuleModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="button" disabled={pending} onClick={saveRule}>
              {editingRule
                ? 'Lưu thay đổi'
                : ruleEventType === TELEGRAM_CUSTOM_BUTTON_EVENT
                  ? 'Tạo nút'
                  : 'Tạo quy tắc'}
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={!!deletingGroup}
        onOpenChange={(o) => !o && setDeletingGroup(null)}
        title={`Xoá nơi nhận "${deletingGroup ? destinationLabel(deletingGroup) : ''}"?`}
        description="Các quy tắc đang gửi đến đây cũng sẽ bị xoá."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => {
          if (!deletingGroup) return
          const id = deletingGroup.id
          setDeletingGroup(null)
          start(async () => {
            const res = await deleteTelegramGroupAction(id)
            if (!res.ok) toast.error(res.error)
            else {
              toast.success('Đã xoá nơi nhận')
              router.refresh()
            }
          })
        }}
      />

      <ConfirmDialog
        open={!!deletingRule}
        onOpenChange={(o) => !o && setDeletingRule(null)}
        title={`${deletingRule?.eventType === TELEGRAM_CUSTOM_BUTTON_EVENT ? 'Xoá nút' : 'Xoá quy tắc'} "${deletingRule?.name ?? ''}"?`}
        description={
          deletingRule?.eventType === TELEGRAM_CUSTOM_BUTTON_EVENT
            ? 'Nút sẽ bị xoá, không gửi được nữa.'
            : 'Bot sẽ ngừng gửi thông báo cho quy tắc này.'
        }
        confirmLabel={deletingRule?.eventType === TELEGRAM_CUSTOM_BUTTON_EVENT ? 'Xoá nút' : 'Xoá quy tắc'}
        destructive
        onConfirm={() => {
          if (!deletingRule) return
          const id = deletingRule.id
          setDeletingRule(null)
          start(async () => {
            const res = await deleteTelegramRuleAction(id)
            if (!res.ok) toast.error(res.error)
            else {
              toast.success('Đã xoá quy tắc')
              refreshRules()
            }
          })
        }}
      />

      <ConfirmDialog
        open={!!sendingButton}
        onOpenChange={(o) => !o && setSendingButton(null)}
        title={`Gửi "${sendingButton?.name ?? ''}"?`}
        description={sendingButton ? `Tin sẽ được gửi ngay tới ${targetsLabel(sendingButton)}.` : ''}
        confirmLabel="Gửi ngay"
        onConfirm={() => {
          if (!sendingButton) return
          const rule = sendingButton
          setSendingButton(null)
          void runRuleNow(rule)
        }}
      />

      {tplTarget && (
        <TelegramTemplateDialog
          key={tplTarget.eventType + (tplTarget.rule?.id ?? '')}
          draft={{
            title: tplTarget.title,
            variables: TELEGRAM_EVENT_META[tplTarget.eventType].variables,
            defaultTemplate: TELEGRAM_EVENT_META[tplTarget.eventType].defaultTemplate,
            initial: tplTarget.initial,
            preview: (text) => renderSamplePreview(tplTarget.eventType, text),
            save: saveTemplate,
          }}
          pending={pending}
          onClose={() => setTplTarget(null)}
        />
      )}

      {memberTarget && (
        <TelegramTemplateDialog
          key={memberTarget.code}
          draft={{
            title: `${memberTarget.label} (${memberTarget.subject})`,
            variables: memberTarget.variables,
            defaultTemplate: memberTarget.defaultTemplate,
            initial:
              rules.find((r) => r.eventType === memberTarget.code)?.messageTemplate || memberTarget.defaultTemplate,
            preview: (text) => previewMemberTemplate(memberTarget, text),
            save: (text) => saveMemberMessage(memberTarget, text),
          }}
          pending={pending}
          onClose={() => setMemberTarget(null)}
        />
      )}
    </div>
  )
}
