// Cổng server action của module platform (không có 'use server' ở file cổng).

export { listRecordAuditHistoryAction } from './server/audit-actions'
export { deleteFileAction } from './server/files/actions'
export { updateSettingsAction } from './server/settings/actions'
export {
  deleteTelegramGroupAction,
  deleteTelegramRuleAction,
  listTelegramShareDestinationsAction,
  saveTelegramGroupAction,
  saveMemberTemplateAction,
  saveTelegramRuleAction,
  saveTelegramShareSettingsAction,
  shareRecordToTelegramAction,
  testTelegramGroupAction,
  toggleTelegramRuleAction,
} from './server/telegram/actions'
