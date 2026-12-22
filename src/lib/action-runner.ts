/**
 * Điểm bọc mọi thao tác của server action. Lớp `lib` không biết gì về chế độ xem thử:
 * module `platform` đăng ký runner, `toActionResult` gọi qua đây.
 */
export type ActionRunner = <T>(fn: () => Promise<T>) => Promise<T>

let runner: ActionRunner | null = null

/** Đăng ký runner (truyền `null` để gỡ, dùng trong test). */
export function registerActionRunner(next: ActionRunner | null): void {
  runner = next
}

/** Có runner đã đăng ký thì chạy `fn` bên trong runner, không thì chạy thẳng. */
export function runThroughActionRunner<T>(fn: () => Promise<T>): Promise<T> {
  return runner ? runner(fn) : fn()
}

let sandboxProbe: (() => boolean) | null = null

/** Đăng ký hàm cho biết đang xem thử (module `platform` đăng ký); truyền `null` để gỡ, dùng trong test. */
export function registerSandboxProbe(probe: (() => boolean) | null): void {
  sandboxProbe = probe
}

/**
 * Đang chạy trong chế độ xem thử. Việc nền (`after`, thông báo, đồng bộ tệp) phải kiểm cái này **lúc đặt lịch**
 * (còn đang ở trong thao tác) và bỏ qua: chạy sau khi giao dịch đã huỷ thì sẽ ghi thật.
 */
export function inSandboxRuntime(): boolean {
  return sandboxProbe?.() ?? false
}
