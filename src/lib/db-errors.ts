/** Lỗi khoá ngoại (23503) có thể nằm ở `cause` của lỗi do driver bọc. */
export function isForeignKeyViolation(e: unknown): boolean {
  for (
    let cur = e as { code?: string; cause?: unknown } | undefined, i = 0;
    cur && i < 4;
    cur = cur.cause as typeof cur, i++
  )
    if (cur.code === '23503') return true
  return false
}
