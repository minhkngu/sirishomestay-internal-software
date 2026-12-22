import { db } from '@/db/client'
import { inSandbox, runInRollback } from '@/db/sandbox-tx'
import { registerActionRunner, registerSandboxProbe } from '@/lib/action-runner'
import { getSandboxContext } from '../session'

// Đang xem thử thì mọi thao tác của server action chạy trong giao dịch luôn bị huỷ; không thì chạy bình thường.
registerActionRunner(async (fn) => ((await getSandboxContext()) ? runInRollback(db, fn) : fn()))
registerSandboxProbe(inSandbox)
