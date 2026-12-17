/**
 * Gợi ý người xử lý sự cố mới dựa trên các sự cố đã xử lý xong có nội dung giống.
 * Thuần tính toán: so khớp từ khoá (bỏ dấu tiếng Việt), cộng điểm cho từng người/liên hệ đã xử lý sự cố giống.
 */

export type HandlerCandidateRef = { kind: 'staff' | 'contact'; id: string; name: string }

export type PastHandledIncident = {
  id: string
  title: string
  description: string
  /** Người xử lý (nhân viên) và các liên hệ (thợ, nhà cung cấp) đã gắn vào sự cố đó. */
  handlers: HandlerCandidateRef[]
}

export type HandlerSuggestion = HandlerCandidateRef & {
  score: number
  /** Số sự cố giống mà người này đã xử lý. */
  count: number
  /** Tiêu đề vài sự cố giống nhất, để người dùng hiểu vì sao được gợi ý. */
  examples: string[]
}

const STOP = new Set([
  'bi',
  'o',
  'la',
  'va',
  'cua',
  'cho',
  'co',
  'khong',
  'rat',
  'hay',
  'nay',
  'do',
  'mot',
  'cac',
  'nhung',
  'phong',
  'toa',
  'khach',
  'can',
  'bao',
  'nho',
  'sua',
  'xu',
  'ly',
])

/** Bỏ dấu, chữ thường, chỉ giữ chữ và số. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Tập từ khoá có nghĩa; thêm cặp từ liền nhau để "máy lạnh" khớp mạnh hơn "máy" hoặc "lạnh" rời. */
export function keywords(s: string): Set<string> {
  const words = normalizeText(s)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w))
  const out = new Set(words)
  for (let i = 0; i + 1 < words.length; i++) out.add(`${words[i]} ${words[i + 1]}`)
  return out
}

/** Độ giống 0..1 (Jaccard) giữa hai tập từ khoá. */
export function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let hit = 0
  for (const k of a) if (b.has(k)) hit++
  return hit / (a.size + b.size - hit)
}

/**
 * Xếp hạng người nên xử lý: mỗi sự cố cũ có độ giống >= `minSimilarity` cộng điểm bằng độ giống cho mọi người đã xử lý nó.
 * Tiêu đề tính nặng hơn mô tả. Trả tối đa `limit` người, điểm cao trước.
 */
export function suggestHandlers(
  query: { title: string; description?: string },
  history: PastHandledIncident[],
  opts: { minSimilarity?: number; limit?: number } = {},
): HandlerSuggestion[] {
  const minSimilarity = opts.minSimilarity ?? 0.15
  const limit = opts.limit ?? 4
  const q = keywords(`${query.title} ${query.title} ${query.description ?? ''}`)
  if (!q.size) return []
  const byKey = new Map<string, HandlerSuggestion & { _ex: { sim: number; title: string }[] }>()
  for (const h of history) {
    if (!h.handlers.length) continue
    const sim = similarity(q, keywords(`${h.title} ${h.title} ${h.description}`))
    if (sim < minSimilarity) continue
    for (const p of h.handlers) {
      const key = `${p.kind}:${p.id}`
      const cur = byKey.get(key) ?? { ...p, score: 0, count: 0, examples: [], _ex: [] }
      cur.score += sim
      cur.count += 1
      cur._ex.push({ sim, title: h.title })
      byKey.set(key, cur)
    }
  }
  return [...byKey.values()]
    .map(({ _ex, ...s }) => ({
      ...s,
      examples: _ex
        .sort((a, b) => b.sim - a.sim)
        .slice(0, 2)
        .map((e) => e.title),
    }))
    .sort((a, b) => b.score - a.score || b.count - a.count || a.name.localeCompare(b.name, 'vi'))
    .slice(0, limit)
}
