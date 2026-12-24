import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { getCheckinSettings, getCorrectionNotice, listCorrectionApprovers, listHolidays } from '@/modules/hr-attendance'
import { listAdvanceApprovers, listViolationRules } from '@/modules/hr-payroll'
import { listShiftTemplatesForSettings } from '@/modules/hr-schedule'
import {
  RequirePermission,
  getAccessContext,
  getSettings,
  getTelegramBotUsername,
  getTelegramShareSettings,
  listNotificationRules,
  listTelegramRecipients,
  listTelegramGroups,
} from '@/modules/platform'
import {
  listFacilities,
  listAmenities,
  listFeeDefaults,
  listFeeTypes,
  listFeeUnits,
  listFeeTypePrices,
} from '@/modules/facilities'
import { listAssetCategories } from '@/modules/assets'
import { listMeterTypes } from '@/modules/meters'
import { getApprovalSettingsPage } from '@/modules/payments'
import { listCashCategories } from '@/modules/short-term'
import { SettingsTabs } from './settings-tabs'

export default async function SettingsPage() {
  const ctx = await getAccessContext()
  return (
    <RequirePermission perm="settings">
      <Settings ctx={ctx} />
    </RequirePermission>
  )
}

async function Settings({ ctx }: { ctx: Awaited<ReturnType<typeof getAccessContext>> }) {
  const [
    settings,
    facilities,
    units,
    feeTypes,
    prices,
    defaults,
    amenities,
    meterTypes,
    assetCategories,
    cashCategories,
    holidays,
    violationRules,
    shiftTemplates,
    telegramGroups,
    telegramRules,
    telegramRecipients,
    telegramShareSettings,
    approval,
    checkinSettings,
  ] = await Promise.all([
    getSettings(db),
    listFacilities(db, ctx),
    listFeeUnits(db),
    listFeeTypes(db, ctx, { includeArchived: true }),
    listFeeTypePrices(db, ctx),
    listFeeDefaults(db, ctx),
    listAmenities(db, ctx, { includeArchived: true }),
    listMeterTypes(db),
    listAssetCategories(db, ctx, { includeInactive: true }),
    ctx.isAdmin ? listCashCategories(db, ctx, { includeInactive: true }) : null,
    listHolidays(db, ctx),
    listViolationRules(db, ctx),
    listShiftTemplatesForSettings(db, ctx),
    listTelegramGroups(db, ctx),
    listNotificationRules(db, ctx),
    listTelegramRecipients(db, ctx),
    getTelegramShareSettings(db),
    getApprovalSettingsPage(db, ctx),
    getCheckinSettings(db),
  ])
  const correctionNotice = await getCorrectionNotice(db)
  const correctionApprovers = (await listCorrectionApprovers(db)).map(({ telegramId, ...a }) => ({
    ...a,
    telegramLinked: !!telegramId,
  }))
  const advanceApprovers = (await listAdvanceApprovers(db)).map(({ telegramId, ...a }) => ({
    ...a,
    telegramLinked: !!telegramId,
  }))
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Cài đặt</h1>
      <SettingsTabs
        correctionApprovers={correctionApprovers}
        advanceApprovers={advanceApprovers}
        correctionNotice={correctionNotice}
        meterTypes={meterTypes.map((t) => ({ id: t.id, name: t.name, unit: t.unit, isSystem: t.isSystem }))}
        amenities={amenities.map((a) => ({ id: a.id, name: a.name, isActive: a.isActive }))}
        assetCategories={assetCategories.map((c) => ({
          id: c.id,
          name: c.name,
          group: c.group,
          codePrefix: c.codePrefix,
          sortOrder: c.sortOrder,
          isActive: c.isActive,
        }))}
        defaults={defaults}
        settings={settings}
        units={units}
        feeTypes={feeTypes}
        prices={prices}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        cashCategories={cashCategories}
        holidays={holidays}
        violationRules={violationRules}
        shiftTemplates={shiftTemplates.map(({ id, name, startTime, endTime, active }) => ({
          id,
          name,
          startTime,
          endTime,
          active,
        }))}
        canEditHrSettings={can(ctx, 'settings')}
        checkinSettings={checkinSettings}
        telegramGroups={telegramGroups}
        telegramRules={telegramRules}
        telegramRecipients={telegramRecipients}
        telegramShareSettings={telegramShareSettings}
        approval={approval}
        canViewUsers={canView(ctx, 'users')}
        telegramBotUsername={getTelegramBotUsername()}
      />
    </div>
  )
}
