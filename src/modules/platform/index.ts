// Cổng phía server của module platform: chỉ những gì nơi ngoài module đang dùng.
export { getAccessContext, getRealAccessContext, getSandboxContext, loadAccessContext } from './server/session'
export { resolveSandbox } from './server/sandbox/resolve'
export { assertNotSandbox } from './server/sandbox/guards'
export { xrayKey, xrayStore, type XrayEntry } from './server/sandbox/xray'
export {
  SANDBOX_COOKIE,
  SANDBOX_MAX_AGE_SEC,
  encodeSandboxCookie,
  parseSandboxCookie,
  type SandboxCookie,
} from './server/sandbox/state'
export {
  recordAudit,
  recordAuditBatch,
  listAuditLogs,
  listAuditUsers,
  listEntityAuditLogs,
  listTelegramDeliveries,
  type RecordAuditHistoryItem,
} from './server/audit'
export { fileAccessPermission, registerOwnerResolver, registerExportOwnerResolver } from './server/files/owners'
export {
  countPendingContractFiles,
  deleteFile,
  getDownloadInfo,
  getDownloadUrl,
  listFiles,
  purgeOwnerFiles,
} from './server/files/service'
export {
  registerReminderProvider,
  collectExtraReminders,
  type ExtraReminder,
  type ExtraReminderItem,
} from './server/reminders'
export { getSettings, readAppSetting, writeAppSetting, type Settings } from './server/settings/service'
export { bankAccountSchema } from './server/settings/schemas'
export { getStorage, type StorageAdapter } from './server/storage'
export { readTelegramPhotos, telegramPhotoCaption, TELEGRAM_MAX_PHOTOS } from './server/telegram-photos'
export { sendPrivateTelegram } from './server/telegram-private'
export { registerDeactivationHandler, runDeactivationHandlers, type AfterDeactivate } from './server/deactivation'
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
  getTelegramShareSettings,
  listShareDestinations,
  saveTelegramShareSettings,
  shareRecordToTelegram,
  type TelegramShareSettings,
} from './server/telegram/share'
export {
  claimScheduledRule,
  deleteNotificationRule,
  deleteTelegramGroup,
  dispatchTelegramEvent,
  editTelegramMessage,
  sendTelegramPhotos,
  type TelegramPhoto,
  findTelegramGroup,
  getTelegramBotUsername,
  listActiveScheduledRules,
  getMemberTemplate,
  listEnabledEventTypes,
  listNotificationRules,
  listTelegramGroups,
  listTelegramRecipients,
  markScheduledRuleResult,
  migrateTelegramChat,
  renameTelegramDestinations,
  saveMemberTemplate,
  saveNotificationRule,
  sendTelegramGroupMessage,
  sendTestGroupMessage,
  sendToRuleTargets,
  toggleNotificationRule,
  upsertTelegramGroup,
  upsertTelegramGroupFromWebhook,
  type TelegramGroupRow,
  type TelegramNotificationRuleRow,
  type TelegramRecipient,
} from './server/telegram-notifications'
