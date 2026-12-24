// Cổng phía server của module short-term.
export {
  listShortTermStays,
  getShortTermStayDetail,
  createShortTermStay,
  updateShortTermStayDates,
  changeShortTermStayRoom,
  checkoutShortTermStay,
  cancelShortTermStay,
  updateShortTermStayContact,
  upsertShortTermGuest,
  removeShortTermGuest,
  deleteShortTermStay,
  type ShortTermStayListItem,
} from './server/stays/service'

export {
  listHousekeepingMonth,
  listTodayHousekeeping,
  listTomorrowHousekeeping,
  listHousekeepingStaff,
  listActiveStaysForHousekeeping,
  listCustomerCleaningVisits,
  getTomorrowUnnotifiedCount,
  createManualHousekeepingTask,
  generateAutoHousekeepingTasks,
  moveHousekeepingTask,
  updateHousekeepingTask,
  deleteHousekeepingTask,
  type ActiveStayForHousekeeping,
  type HousekeepingTaskItem,
} from './server/housekeeping/service'
export {
  ensureRecurringTasks,
  createHousekeepingSchedule,
  addHousekeepingScheduleDates,
  removeHousekeepingSchedule,
  listHousekeepingSchedules,
  type HousekeepingScheduleItem,
} from './server/housekeeping/schedules'

export {
  listCashCategories,
  createCashCategory,
  updateCashCategory,
  listCashFundStaff,
  listPurchaseAdvancers,
  listCashLinkHistory,
  createCashTransaction,
  updateCashTransaction,
  reimburseStaffAdvance,
  reimburseStaffAdvances,
  undoReimburseStaffAdvance,
  collectBoxCash,
  returnCashChange,
  undoReturnCashChange,
  deleteCashTransaction,
  type CashCategoryRow,
  type CashFundStaffItem,
} from './server/cash-fund/service'
export { listCashFundOverview, type CashFundOverview, type CashTransactionItem } from './server/cash-fund/overview'
export {
  listGuestCredits,
  createGuestCredit,
  applyGuestCredit,
  deleteGuestCreditUsage,
  deleteGuestCredit,
  type GuestCreditItem,
  type GuestCreditUsageItem,
} from './server/cash-fund/guest-credits'

export {
  recordAssetPurchaseCash,
  updateAssetPurchaseCash,
  deleteAssetPurchaseCash,
  listAssetPurchaseCash,
  listPurchaseAdvances,
  type AssetPurchaseCashRow,
  type PurchaseAdvance,
} from './server/cash-fund/asset-purchase'

export {
  listPaidIncidentIds,
  listUnreimbursedAdvances,
  listAdvancesByIds,
  type UnreimbursedAdvance,
} from './server/cash-fund/unreimbursed'
export { HOUSEKEEPING_STATUS_LABELS } from './domain/constants'
