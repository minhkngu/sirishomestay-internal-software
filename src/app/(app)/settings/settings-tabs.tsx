'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'
import { BankAccountFields, emptyBankAccount } from '@/components/bank-account/bank-account-fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { CategorySettings, type AssetCategoryRow } from '@/modules/assets/ui'
import { AmenitySettings, FeeSettings, type AmenityRow } from '@/modules/facilities/ui'
import { MeterTypeSettings, type MeterTypeRow } from '@/modules/meters/ui'
import type { CashCategoryRow } from '@/modules/short-term'
import { CashCategorySettings } from '@/modules/short-term/ui'
import { Msg, useRun } from '@/components/use-run'
import { updateSettingsAction } from '@/modules/platform/actions'
import type {
  Settings,
  TelegramGroupRow,
  TelegramNotificationRuleRow,
  TelegramRecipient,
  TelegramShareSettings,
} from '@/modules/platform'
import { TelegramNotificationsSettings, TelegramShareSettingsCard } from '@/modules/platform/ui'
import type { CheckinSettings, Holiday } from '@/modules/hr-attendance'
import {
  CheckinSettingsForm,
  CorrectionApprovers,
  CorrectionNoticeEditor,
  type CorrectionApprover,
  type CorrectionNotice,
} from '@/modules/hr-attendance/ui'
import { AdvanceApprovers, type AdvanceApprover } from '@/modules/hr-payroll/ui'
import type { ApprovalSettingsPage } from '@/modules/payments'
import { ApprovalSettingsForm } from '@/modules/payments/ui'
import { HrSettings } from './hr-settings'
import { SettingsIndex } from './settings-index'
import { DueRulePreview } from '@/modules/leasing/ui'
import { ShiftTemplateSettings, type ShiftTemplateSetting } from '@/modules/hr-schedule/ui'

type Fac = { id: string; name: string }
type Unit = { id: string; name: string }
type FeeT = {
  id: string
  name: string
  unitId: string
  defaultPrice: number
  billing: string
  quantityFrom: string
  isActive: boolean
}

type Props = {
  defaults: Record<string, string[]>
  prices: Record<string, Record<string, number>>
  settings: Settings
  facilities: Fac[]
  units: Unit[]
  feeTypes: FeeT[]
  amenities: AmenityRow[]
  assetCategories: AssetCategoryRow[]
  meterTypes: MeterTypeRow[]
  cashCategories: CashCategoryRow[] | null
  holidays: Holiday[]
  violationRules: {
    id: string
    note: string
    name: string
    penaltyType: string
    amount: string
    unit: string
    active: boolean
  }[]
  canEditHrSettings: boolean
  checkinSettings: CheckinSettings
  correctionApprovers: CorrectionApprover[]
  advanceApprovers: AdvanceApprover[]
  correctionNotice: CorrectionNotice
  shiftTemplates: ShiftTemplateSetting[]
  telegramGroups: TelegramGroupRow[]
  telegramRules: TelegramNotificationRuleRow[]
  telegramRecipients: TelegramRecipient[]
  telegramShareSettings: TelegramShareSettings
  telegramBotUsername: string | null
  approval: ApprovalSettingsPage
  canViewUsers: boolean
}

function GeneralTab({ s }: { s: Settings }) {
  const { pending, error, ok, run } = useRun()
  const [visa, setVisa] = useState(String(s.visaWarningDays))
  const [contract, setContract] = useState(String(s.contractWarningDays))
  const [proration, setProration] = useState(s.proration)
  const [ruleKind, setRuleKind] = useState(s.dueRule.kind)
  const [day, setDay] = useState(String(s.dueRule.kind === 'day_of_next_month' ? s.dueRule.day : 5))
  const [invoiceDay, setInvoiceDay] = useState(String(s.dueRule.kind === 'day_of_invoice_month' ? s.dueRule.day : 5))
  const [after, setAfter] = useState(String(s.dueRule.kind === 'days_after_approval' ? s.dueRule.days : 5))
  const [retention, setRetention] = useState(String(s.photoRetentionDays))
  const dueRule: Settings['dueRule'] =
    ruleKind === 'day_of_invoice_month'
      ? { kind: 'day_of_invoice_month', day: Number(invoiceDay) }
      : ruleKind === 'day_of_next_month'
        ? { kind: 'day_of_next_month', day: Number(day) }
        : { kind: 'days_after_approval', days: Number(after) }
  return (
    <div className="max-w-md space-y-4">
      <div className="space-y-1">
        <Label htmlFor="visa">Cảnh báo visa trước (ngày)</Label>
        <Input id="visa" inputMode="numeric" value={visa} onChange={(e) => setVisa(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="contract">Cảnh báo hợp đồng sắp hết hạn trước (ngày)</Label>
        <Input id="contract" inputMode="numeric" value={contract} onChange={(e) => setContract(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="proration">Cách tính lẻ ngày</Label>
        <Select
          value={proration}
          onValueChange={(v) => v && setProration(v as Settings['proration'])}
          items={[
            { value: 'actual_days', label: 'Chia số ngày thực của tháng' },
            { value: 'days_30', label: 'Chia 30' },
          ]}
        >
          <SelectTrigger id="proration" aria-label="Cách tính lẻ ngày" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="actual_days">Chia số ngày thực của tháng</SelectItem>
            <SelectItem value="days_30">Chia 30</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Hạn thanh toán mặc định</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            checked={ruleKind === 'day_of_invoice_month'}
            onChange={() => setRuleKind('day_of_invoice_month')}
          />{' '}
          Ngày{' '}
          <Input
            aria-label="Ngày của tháng hoá đơn"
            className="w-16"
            inputMode="numeric"
            value={invoiceDay}
            onChange={(e) => {
              setInvoiceDay(e.target.value)
              setRuleKind('day_of_invoice_month')
            }}
          />{' '}
          của chính tháng hoá đơn
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            checked={ruleKind === 'day_of_next_month'}
            onChange={() => setRuleKind('day_of_next_month')}
          />{' '}
          Ngày{' '}
          <Input
            aria-label="Ngày của tháng sau"
            className="w-16"
            inputMode="numeric"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />{' '}
          của tháng sau
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            checked={ruleKind === 'days_after_approval'}
            onChange={() => setRuleKind('days_after_approval')}
          />{' '}
          <Input
            aria-label="Số ngày sau khi duyệt"
            className="w-16"
            inputMode="numeric"
            value={after}
            onChange={(e) => setAfter(e.target.value)}
          />{' '}
          ngày sau khi duyệt
        </label>
        <DueRulePreview rule={dueRule} />
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor="retention">Giữ ảnh bàn giao sau thanh lý (ngày)</Label>
        <Input id="retention" inputMode="numeric" value={retention} onChange={(e) => setRetention(e.target.value)} />
      </div>
      <Msg error={error} ok={ok} />
      <Button
        disabled={pending}
        onClick={() =>
          run(() =>
            updateSettingsAction({
              visaWarningDays: Number(visa),
              contractWarningDays: Number(contract),
              proration,
              photoRetentionDays: Number(retention),
              dueRule,
            }),
          )
        }
      >
        Lưu
      </Button>
    </div>
  )
}

function BankAccountTab({ settings }: { settings: Settings }) {
  const { pending, error, ok, run } = useRun()
  const [account, setAccount] = useState(settings.bankAccount ?? emptyBankAccount)
  return (
    <div className="max-w-md space-y-4">
      <BankAccountFields value={account} onChange={setAccount} prefix="shared-bank" />
      <Msg error={error} ok={ok} />
      <Button disabled={pending} onClick={() => run(() => updateSettingsAction({ bankAccount: account }))}>
        Lưu tài khoản
      </Button>
    </div>
  )
}

const WIDE = '(min-width: 1024px)'
/** Màn rộng: mục cài đặt xếp dọc bên trái; màn hẹp: hàng tab ngang cuộn được. */
function useWideScreen() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  )
}

/** Các mục con của Telegram & Duyệt: hiện dọc ngay dưới mục này ở menu bên trái. */
const TELEGRAM_SUB_TABS = [
  ['groups', 'Nhóm nhận tin'],
  ['rules', 'Thông báo tự động'],
  ['share', 'Nút chia sẻ nhanh'],
  ['approval', 'Duyệt đề nghị chi'],
  ['attendance-approval', 'Duyệt sửa chấm công'],
  ['advance-approval', 'Duyệt ứng lương'],
] as const

export function SettingsTabs({
  settings,
  facilities,
  units,
  feeTypes,
  prices,
  defaults,
  amenities,
  assetCategories,
  meterTypes,
  cashCategories,
  holidays,
  violationRules,
  canEditHrSettings,
  checkinSettings,
  correctionApprovers,
  advanceApprovers,
  correctionNotice,
  shiftTemplates,
  telegramGroups,
  telegramRules,
  telegramRecipients,
  telegramShareSettings,
  telegramBotUsername,
  approval,
  canViewUsers,
}: Props) {
  const wide = useWideScreen()
  const tab = cn(
    wide && 'h-9 flex-none justify-start px-3 text-sm data-active:border-transparent data-active:bg-primary/10',
  )
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const validTabs = new Set([
    'index',
    'general',
    'fees',
    'meter-types',
    'amenities',
    'asset-categories',
    ...(cashCategories ? ['short-term-cash'] : []),
    'bank',
    'hr',
    'telegram',
  ])
  const rawTab = searchParams.get('tab')
  const tabParam = rawTab === 'approval' ? 'telegram' : rawTab
  const [activeTab, setActiveTab] = useState(tabParam && validTabs.has(tabParam) ? tabParam : 'index')

  const subParam = searchParams.get('sub')
  const [telegramTab, setTelegramTab] = useState<string>(
    rawTab === 'approval' ? 'approval' : (tabParam === 'telegram' && subParam) || 'groups',
  )
  const [hrTab, setHrTab] = useState<string>((tabParam === 'hr' && subParam) || 'shifts')

  const handleTabChange = (nextTab: string, sub?: string) => {
    setActiveTab(nextTab)
    if (sub && nextTab === 'telegram') setTelegramTab(sub)
    if (sub && nextTab === 'hr') setHrTab(sub)
    const params = new URLSearchParams(window.location.search)
    if (nextTab === 'index') params.delete('tab')
    else params.set('tab', nextTab)
    if (typeof sub === 'string') params.set('sub', sub)
    else params.delete('sub')
    const qs = params.toString()
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname)
  }

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => handleTabChange(value)}
      orientation={wide ? 'vertical' : 'horizontal'}
      className={cn(wide && 'gap-8')}
    >
      <div className={cn('max-w-full overflow-x-auto', wide && 'w-52 shrink-0 self-start overflow-visible')}>
        <TabsList className={cn(wide && 'w-full items-stretch gap-0.5 border-0 bg-transparent p-0')}>
          <TabsTrigger value="index" className={tab}>
            Mục lục
          </TabsTrigger>
          <TabsTrigger value="general" className={tab}>
            Chung
          </TabsTrigger>
          <TabsTrigger value="fees" className={tab}>
            Phí dịch vụ
          </TabsTrigger>
          <TabsTrigger value="meter-types" className={tab}>
            Loại đồng hồ
          </TabsTrigger>
          <TabsTrigger value="amenities" className={tab}>
            Tiện ích
          </TabsTrigger>
          <TabsTrigger value="asset-categories" className={tab}>
            Loại tài sản
          </TabsTrigger>
          {cashCategories && (
            <TabsTrigger value="short-term-cash" className={tab}>
              Quỹ ngắn hạn
            </TabsTrigger>
          )}
          <TabsTrigger value="bank" className={tab}>
            Tài khoản nhận tiền
          </TabsTrigger>
          <TabsTrigger value="hr" className={tab}>
            Nhân sự
          </TabsTrigger>
          <TabsTrigger value="telegram" className={tab}>
            Telegram &amp; Duyệt
          </TabsTrigger>
        </TabsList>
        {wide && activeTab === 'telegram' && (
          <nav
            aria-label="Telegram & Duyệt"
            className="mt-1 mb-2 ml-5 flex flex-col gap-0.5 border-l border-border/70 pl-2"
          >
            {TELEGRAM_SUB_TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-current={telegramTab === value ? 'page' : undefined}
                onClick={() => setTelegramTab(value)}
                className={cn(
                  'min-h-8 cursor-pointer rounded-md px-3 py-1.5 text-left text-[13px] leading-snug font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground',
                  telegramTab === value && 'bg-primary/10 font-semibold text-primary hover:bg-primary/10',
                )}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <TabsContent value="telegram">
          <Tabs value={telegramTab} onValueChange={setTelegramTab} className="max-w-4xl space-y-4">
            {/* Màn hình rộng: mục con nằm ở menu bên trái. Hẹp thì tab xuống hàng, không dùng thanh cuộn ngang. */}
            {!wide && (
              <TabsList className="w-full flex-wrap justify-start gap-1 data-[orientation=horizontal]:h-auto data-[orientation=horizontal]:overflow-x-visible sm:w-fit">
                {TELEGRAM_SUB_TABS.map(([value, label]) => (
                  <TabsTrigger key={value} value={value} className="h-8 flex-none">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            )}
            <TabsContent value="groups">
              <TelegramNotificationsSettings
                section="groups"
                groups={telegramGroups}
                rules={telegramRules}
                people={telegramRecipients}
                facilities={facilities}
                botUsername={telegramBotUsername}
              />
            </TabsContent>
            <TabsContent value="rules">
              <TelegramNotificationsSettings
                section="rules"
                groups={telegramGroups}
                rules={telegramRules}
                people={telegramRecipients}
                facilities={facilities}
                botUsername={telegramBotUsername}
              />
            </TabsContent>
            <TabsContent value="share">
              <TelegramShareSettingsCard initial={telegramShareSettings} groups={telegramGroups} />
            </TabsContent>
            <TabsContent value="approval">
              <ApprovalSettingsForm data={approval} />
            </TabsContent>
            <TabsContent value="attendance-approval" className="space-y-4">
              <CorrectionApprovers approvers={correctionApprovers} />
              <CorrectionNoticeEditor initial={correctionNotice} canEdit={canEditHrSettings} />
            </TabsContent>
            <TabsContent value="advance-approval" className="space-y-4">
              <AdvanceApprovers approvers={advanceApprovers} />
            </TabsContent>
          </Tabs>
        </TabsContent>
        <TabsContent value="hr">
          <Tabs value={hrTab} onValueChange={setHrTab} className="max-w-4xl space-y-4">
            <div className="overflow-x-auto">
              <TabsList className="w-full sm:w-fit">
                <TabsTrigger value="shifts">Ca làm việc</TabsTrigger>
                <TabsTrigger value="checkin">Chấm công</TabsTrigger>
                <TabsTrigger value="holidays">Ngày lễ</TabsTrigger>
                <TabsTrigger value="rules">Quy chuẩn vi phạm</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="shifts">
              <ShiftTemplateSettings templates={shiftTemplates} canEdit={canEditHrSettings} />
            </TabsContent>
            <TabsContent value="checkin">
              <CheckinSettingsForm settings={checkinSettings} canEdit={canEditHrSettings} />
            </TabsContent>
            <TabsContent value="holidays">
              <HrSettings section="holidays" holidays={holidays} rules={violationRules} canEdit={canEditHrSettings} />
            </TabsContent>
            <TabsContent value="rules">
              <HrSettings section="rules" holidays={holidays} rules={violationRules} canEdit={canEditHrSettings} />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="index">
          <SettingsIndex tabs={validTabs} onOpen={handleTabChange} canViewUsers={canViewUsers} />
        </TabsContent>
        <TabsContent value="general">
          <GeneralTab s={settings} />
        </TabsContent>
        <TabsContent value="meter-types">
          <MeterTypeSettings types={meterTypes} />
        </TabsContent>
        <TabsContent value="amenities">
          <AmenitySettings amenities={amenities} />
        </TabsContent>
        <TabsContent value="asset-categories">
          <CategorySettings categories={assetCategories} />
        </TabsContent>
        {cashCategories && (
          <TabsContent value="short-term-cash">
            <CashCategorySettings categories={cashCategories} />
          </TabsContent>
        )}
        <TabsContent value="bank">
          <BankAccountTab settings={settings} />
        </TabsContent>
        <TabsContent value="fees">
          <FeeSettings defaults={defaults} units={units} feeTypes={feeTypes} facilities={facilities} prices={prices} />
        </TabsContent>
      </div>
    </Tabs>
  )
}
