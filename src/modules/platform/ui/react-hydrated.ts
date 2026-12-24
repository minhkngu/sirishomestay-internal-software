/** Cờ `Placement | Hydrating` của React: fiber còn đang gắn hoặc đang hydrate, chưa commit. */
const NOT_COMMITTED = 0b10 | 0b1_0000_0000_0000

type Fiber = { flags: number; alternate: Fiber | null; return: Fiber | null }

/**
 * React đã hydrate xong và commit phần tử này chưa: chỉ khi đó mới được chèn thêm node, class vào nó, không thì
 * React thấy DOM khác HTML máy chủ và dựng lại cả cây.
 *
 * React không có API công khai cho việc này nên làm theo đúng cách nó tự kiểm (`getNearestMountedFiber` trong
 * react-dom). Nếu bản React mới đổi tên khoá `__reactFiber$`, hàm trả false: nút `⋯` biến mất, dễ thấy.
 */
export function isHydrated(node: object): boolean {
  const key = Object.keys(node).find((k) => k.startsWith('__reactFiber$'))
  if (!key) return false
  let fiber: Fiber | null = (node as Record<string, Fiber>)[key]
  for (; fiber && !fiber.alternate; fiber = fiber.return) {
    if (fiber.flags & NOT_COMMITTED) return false
  }
  return true
}
