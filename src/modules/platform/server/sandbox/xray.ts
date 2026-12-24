import type { AccessContext, AccessTraceEntry } from '@/domain/access'

/** Một dòng Soi quyền: lần kiểm quyền đã gom trùng, kèm số lần và lần đánh giá gần nhất. */
export type XrayEntry = AccessTraceEntry & { count: number; runId: string; at: number }

export const XRAY_MAX_SESSIONS = 20
export const XRAY_TTL_MS = 10 * 60 * 1000

/**
 * Kho trong bộ nhớ của riêng máy chủ đang chạy, không ghi DB: chạy nhiều instance thì mỗi nơi chỉ thấy phần của mình,
 * nên thiếu dòng không có nghĩa là được phép. Giữ tối đa `XRAY_MAX_SESSIONS` phiên, mỗi phiên sống 10 phút.
 */
export function createXrayStore() {
  // Map giữ thứ tự chèn: ghi vào phiên nào thì đẩy phiên đó xuống cuối, phiên đầu là phiên lâu không dùng nhất.
  const sessions = new Map<string, { at: number; entries: Map<string, XrayEntry> }>()
  return {
    record(key: string, runId: string, entry: AccessTraceEntry, now = Date.now()) {
      let session = sessions.get(key)
      if (!session || now - session.at > XRAY_TTL_MS) session = { at: now, entries: new Map() }
      sessions.delete(key)
      session.at = now
      sessions.set(key, session)
      const id = [entry.permission, entry.kind, entry.facilityId ?? String(entry.facilityId), entry.reason].join('|')
      const count = (session.entries.get(id)?.count ?? 0) + 1
      session.entries.set(id, { ...entry, count, runId, at: now })
      while (sessions.size > XRAY_MAX_SESSIONS) sessions.delete(sessions.keys().next().value!)
    },
    /** Bị chặn đứng đầu, trong mỗi nhóm lần kiểm mới nhất trước. */
    list(key: string, now = Date.now()): XrayEntry[] {
      const session = sessions.get(key)
      if (!session) return []
      if (now - session.at > XRAY_TTL_MS) {
        sessions.delete(key)
        return []
      }
      return [...session.entries.values()].sort((a, b) => Number(a.allowed) - Number(b.allowed) || b.at - a.at)
    },
  }
}

const globalStore = globalThis as typeof globalThis & { __sirisXray?: ReturnType<typeof createXrayStore> }
/** Giữ trên globalThis để route đọc và trang ghi dùng chung một kho khi máy chủ phát triển nạp lại module. */
export const xrayStore = (globalStore.__sirisXray ??= createXrayStore())

export const xrayKey = (realUserId: string, targetUserId: string) => `${realUserId}:${targetUserId}`

/** Gắn Soi quyền vào ngữ cảnh đang xem thử; ngữ cảnh thật giữ nguyên, không thu gì. `runId` phân biệt từng lần dựng trang. */
export function withXray(ctx: AccessContext, store: ReturnType<typeof createXrayStore>, runId: string): AccessContext {
  if (!ctx.sandbox) return ctx
  const key = xrayKey(ctx.sandbox.realUserId, ctx.userId)
  return { ...ctx, trace: (entry) => store.record(key, runId, entry) }
}
