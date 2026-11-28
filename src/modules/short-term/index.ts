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
  type ShortTermStayListItem,
} from './server/stays/service'

export {
  listHousekeepingMonth,
  listTomorrowHousekeeping,
  listHousekeepingStaff,
  listActiveStaysForHousekeeping,
  getTomorrowUnnotifiedCount,
  createManualHousekeepingTask,
  generateAutoHousekeepingTasks,
  moveHousekeepingTask,
  updateHousekeepingTask,
  deleteHousekeepingTask,
  type ActiveStayForHousekeeping,
  type HousekeepingTaskItem,
} from './server/housekeeping/service'
