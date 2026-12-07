// Cổng phía server của module platform: chỉ những gì nơi ngoài module đang dùng.
export { getAccessContext, loadAccessContext } from './server/session'
export { recordAudit, recordAuditBatch, listAuditLogs, listAuditUsers } from './server/audit'
export { fileAccessPermission, registerOwnerResolver, registerExportOwnerResolver } from './server/files/owners'
export {
  countPendingContractFiles,
  deleteFile,
  getDownloadInfo,
  getDownloadUrl,
  listFiles,
} from './server/files/service'
export {
  registerReminderProvider,
  collectExtraReminders,
  type ExtraReminder,
  type ExtraReminderItem,
} from './server/reminders'
export { getSettings, type Settings } from './server/settings/service'
export { bankAccountSchema } from './server/settings/schemas'
export { getStorage, type StorageAdapter } from './server/storage'
export { RequirePermission } from './server/require-permission'
export {
  findUserByTelegramId,
  getUserTelegramId,
  syncTelegramUsername,
  linkTelegramAccount,
  unlinkTelegramAccount,
  type TelegramProfileMatch,
  type LinkTelegramResult,
} from './server/telegram'
export {
  claimScheduledRule,
  deleteNotificationRule,
  deleteTelegramGroup,
  dispatchTelegramEvent,
  getTelegramBotUsername,
  listActiveScheduledRules,
  listEnabledEventTypes,
  listNotificationRules,
  listTelegramGroups,
  markScheduledRuleResult,
  saveNotificationRule,
  sendTelegramGroupMessage,
  sendTestGroupMessage,
  toggleNotificationRule,
  upsertTelegramGroup,
  upsertTelegramGroupFromWebhook,
  type TelegramGroupRow,
  type TelegramNotificationRuleRow,
} from './server/telegram-notifications'
