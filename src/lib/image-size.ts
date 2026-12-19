/** Kích thước sau khi thu nhỏ để cạnh dài không vượt `maxSide`; ảnh nhỏ hơn giữ nguyên, không phóng to. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (!(longest > 0) || longest <= maxSide)
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
  const scale = maxSide / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}
