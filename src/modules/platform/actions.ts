// Cổng server action của module platform (không có 'use server' ở file cổng).

export { deleteFileAction } from './server/files/actions'
export { updateSettingsAction } from './server/settings/actions'
export {
  deleteTelegramGroupAction,
  deleteTelegramRuleAction,
  saveTelegramGroupAction,
  saveTelegramRuleAction,
  testTelegramGroupAction,
  toggleTelegramRuleAction,
} from './server/telegram/actions'
