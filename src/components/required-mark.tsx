/** Dấu * đỏ báo trường bắt buộc; trình đọc màn hình đọc là "(bắt buộc)". */
export function RequiredMark() {
  return (
    <>
      <span aria-hidden className="ml-0.5 text-destructive">
        *
      </span>
      <span className="sr-only"> (bắt buộc)</span>
    </>
  )
}
