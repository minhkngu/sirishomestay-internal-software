# Xem thử quyền (sandbox) — kế hoạch triển khai

> **Cho người thực hiện:** dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans`, làm lần lượt từng task. Mỗi bước có ô `- [ ]` để đánh dấu.

**Mục tiêu:** admin chọn một tài khoản trong Người dùng › Xem thử quyền, cả app chạy với quyền và cơ sở của tài khoản đó, mọi thao tác ghi chạy trọn rồi rollback, không để lại gì trong DB hay bên ngoài.

**Kiến trúc:** trạng thái xem thử nằm trong cookie httpOnly của admin; `getAccessContext()` trả ngữ cảnh giả lập khi người thật là admin. Mỗi server action đi qua `toActionResult` được bọc trong một giao dịch luôn rollback, dùng `AsyncLocalStorage` để mọi `db` tự chạy trong giao dịch đó. Tác dụng phụ ngoài DB (Telegram, tệp, tài khoản đăng nhập) bị chặn khi `inSandbox()`.

**Công nghệ:** Next.js 16 (App Router, server action, `cookies()` bất đồng bộ), Drizzle + postgres-js, zod, Vitest + PGlite, Playwright. Không đổi schema, không cần migration.

**Thiết kế:** [2026-12-21-xem-thu-quyen-design.md](../specs/2026-12-21-xem-thu-quyen-design.md) (đã duyệt 21/12/2026).

## Ràng buộc chung

- Chuỗi giao diện, comment, thông báo viết tiếng Việt; không thêm thư viện.
- Đọc `node_modules/next/dist/docs/` về `cookies()` và server action trước khi viết mã đụng tới cookie (xem `AGENTS.md`).
- Service nhận `(db, ctx, input)`, `input` là `unknown` và parse bằng zod trong service; kiểm quyền bằng `can()`/`assertCan`.
- Luật tầng import (`eslint.config.mjs`): `src/db` chỉ import `src/db`; `src/lib` chỉ import `src/lib` và `src/domain`; module `platform` là tầng 1, `users` là tầng 2. Cần vượt ranh giới thì hỏi người dùng trước.
- File có `register*(` cấp module phải được import trong `src/modules/registrations.ts`; file `'use server'` nằm ở `src/modules/*/server/**/actions.ts`, import `'@/modules/registrations'` ngay sau `'use server'`, và cổng `actions.ts` của module chỉ re-export.
- Cookie: tên `siris_sandbox`, httpOnly, `sameSite: 'lax'`, `path: '/'`, `secure` khi production, sống 8 giờ (`28800` giây).
- Theo CLAUDE.md: **không commit, không đẩy nhánh, không mở PR** khi người dùng chưa bảo; **viết test cùng task nhưng chưa chạy**, chỉ chạy ở Task 9 khi người dùng đồng ý. Dữ liệu mẫu hay dữ liệu test phải xoá sạch, không ghi vào DB chính.
- Không đụng thư mục `drizzle/`, không sửa `.env*`.

## Trọng tâm rà soát

Năm tình huống thiết kế gợi ra mà không task nào tự nhiên kiểm, theo thứ tự dễ gặp nhất:

1. **Cookie của người không còn là admin** (bị hạ quyền hoặc khoá giữa chừng), hoặc cookie hỏng: phải bỏ qua cookie, dùng quyền thật. Test ở Task 3 và 4.
2. **Tài khoản đích bị khoá hoặc bị xoá khi đang xem thử:** trang vẫn mở bình thường bằng quyền thật, không lỗi. Test ở Task 4.
3. **Một đường ghi nằm ngoài `toActionResult`** (ghi trực tiếp trong action trước hoặc sau nó, hoặc trong `after()`): sẽ ghi thật. Phải rà và sửa ở Task 8.
4. **Lỗi nghiệp vụ hoặc lỗi lạ ném giữa giao dịch xem thử:** phải trả đúng thông báo cũ, giao dịch được đóng, không treo kết nối (pool chỉ `max: 3`). Test ở Task 1 và 2.
5. **Hai action chạy song song trong cùng chế độ xem thử:** mỗi cái giao dịch riêng, `AsyncLocalStorage` không lẫn. Test ở Task 1.

## Cấu trúc file

| File | Việc | Task |
|---|---|---|
| `src/db/sandbox-tx.ts` (mới) | `AsyncLocalStorage` giữ giao dịch, `runInRollback`, `inSandbox`, `scopedDb` | 1 |
| `src/db/client.ts` | `db` đi qua `scopedDb` | 1 |
| `src/lib/action-runner.ts` (mới) | điểm đăng ký bọc action, không biết gì về sandbox | 2 |
| `src/lib/action-result.ts` | `toActionResult` gọi điểm đăng ký | 2 |
| `src/domain/access.ts` | thêm `sandbox?` vào `AccessContext` | 3 |
| `src/modules/platform/server/sandbox/state.ts` (mới) | cookie, `buildSandboxContext` (thuần, không DB) | 3 |
| `src/modules/platform/server/sandbox/resolve.ts` (mới) | `resolveSandbox`, đọc cookie, cache theo request | 4 |
| `src/modules/platform/server/sandbox/runner.ts` (mới) | đăng ký bọc rollback | 4 |
| `src/modules/platform/server/sandbox/guards.ts` (mới) | `assertNotSandbox` | 5 |
| `src/modules/platform/server/session.ts` | `getRealAccessContext`, `getAccessContext` mới | 4 |
| `telegram-notifications.ts`, `storage/index.ts`, `storage/sandbox.ts` (mới), `src/app/api/sandbox/sink/route.ts` (mới), `users/server/users/actions.ts` | chặn tác dụng phụ | 5 |
| `src/modules/users/server/sandbox/{schemas,service,actions}.ts` (mới) | vào, đổi, thoát | 6 |
| `src/modules/users/ui/sandbox-banner.tsx`, `ui/sandbox-enter-button.tsx` (mới), `users/page.tsx`, `(app)/layout.tsx` | giao diện: thanh xem thử có dropdown | 7 |

---

### Task 1: Giao dịch luôn rollback và `db` tự đi theo

**Files:**
- Create: `src/db/sandbox-tx.ts`
- Modify: `src/db/client.ts`
- Test: `tests/integration/sandbox-rollback.test.ts`

**Interfaces:**
- Produces:
  - `inSandbox(): boolean`: đúng khi đang chạy trong `runInRollback`.
  - `currentSandboxTx(): object | undefined`.
  - `runInRollback<T>(base: { transaction: (fn: (tx: any) => Promise<unknown>) => Promise<unknown> }, fn: () => Promise<T>): Promise<T>`: mở giao dịch trên `base`, chạy `fn` với giao dịch đó làm "kết nối hiện hành", trả kết quả của `fn`, **luôn rollback**; `fn` ném lỗi thì lỗi được ném tiếp (giao dịch cũng rollback); gọi lồng thì dùng lại giao dịch ngoài.
  - `scopedDb<T extends object>(getBase: () => T): T`: proxy; có giao dịch hiện hành thì mọi truy cập đi vào giao dịch, không thì đi vào `getBase()`.

- [ ] **Bước 1: Viết test** `tests/integration/sandbox-rollback.test.ts` (dựng DB bằng `createTestDb()`, ghi dòng mẫu theo cách `tests/integration/audit.test.ts` dùng `recordAudit`/`auditLogs`). Các ca, đặt tên tiếng Việt:
  - `ghi qua scopedDb trong runInRollback rồi rollback`: `scoped = scopedDb(() => db)`; `runInRollback(db, async () => { await recordAudit(scoped, ctx, …); return 'ok' })` trả `'ok'`, và sau đó bảng `auditLogs` không có dòng nào.
  - `ngoài runInRollback thì scopedDb ghi thật` (đối chứng): sau khi ghi qua `scoped`, bảng có 1 dòng.
  - `inSandbox` là `true` trong `fn`, `false` ngoài.
  - `fn ném lỗi: lỗi được ném tiếp và không còn dòng`: `rejects.toThrow('boom')`.
  - `runInRollback lồng dùng lại cùng giao dịch`: `currentSandboxTx()` ở trong và ở trong-lồng là cùng một đối tượng.
  - `hai runInRollback song song có giao dịch riêng`: `Promise.all` hai lần, mỗi lần ghi lại `currentSandboxTx()`; hai đối tượng khác nhau; bảng vẫn rỗng.
  - `giao dịch lồng bên trong fn (savepoint) vẫn rollback hết`: `scoped.transaction(...)` ghi một dòng; bảng rỗng sau cùng.

- [ ] **Bước 2: Cài đặt `src/db/sandbox-tx.ts`** với đúng các chữ ký trên. Dùng `AsyncLocalStorage<{ tx: object }>`; rollback bằng cách ném một lớp lỗi nội bộ cuối giao dịch rồi bắt lại ngoài `transaction`. `scopedDb` trả `new Proxy({} as T, { get })` với `Reflect.get(store?.tx ?? getBase(), prop, receiver)`, cùng kiểu với proxy hiện có ở `client.ts`. File này chỉ import `node:async_hooks`.

- [ ] **Bước 3: Sửa `src/db/client.ts`:** thay `export const db = new Proxy(...)` bằng `export const db = scopedDb(getBase)`, trong đó `getBase` giữ nguyên logic khởi tạo lười hiện có (`_db`, `connect()`, `devGlobal`). Giữ nguyên kiểu xuất `PostgresJsDatabase<typeof schema>`.

---

### Task 2: Điểm bọc action trong `toActionResult`

**Files:**
- Create: `src/lib/action-runner.ts`
- Modify: `src/lib/action-result.ts`
- Test: `tests/unit/action-runner.test.ts`

**Interfaces:**
- Consumes: không có (lớp `lib` không biết gì về sandbox).
- Produces:
  - `type ActionRunner = <T>(fn: () => Promise<T>) => Promise<T>`
  - `registerActionRunner(runner: ActionRunner | null): void` (truyền `null` để gỡ, dùng trong test)
  - `runThroughActionRunner<T>(fn: () => Promise<T>): Promise<T>`: có runner đã đăng ký thì gọi runner, không thì gọi thẳng `fn`.
  - `toActionResult<T>(fn: () => Promise<T>, opts?: { rollback?: boolean }): Promise<ActionResult<T>>`: `rollback` mặc định `true`; chỉ khi `true` mới bọc `fn` bằng `runThroughActionRunner`. Phần bắt lỗi giữ nguyên, nằm **ngoài** runner.

- [ ] **Bước 1: Viết test** `tests/unit/action-runner.test.ts`:
  - `không đăng ký runner thì hành vi như cũ`: `toActionResult(async () => 5)` ra `{ ok: true, data: 5 }`.
  - `có runner thì fn chạy bên trong runner`: runner ghi lại mảng sự kiện `['vào', 'ra']` quanh lệnh gọi `fn`; thứ tự là `vào`, `fn`, `ra`.
  - `rollback:false thì bỏ qua runner`: runner không được gọi.
  - `ForbiddenError ném trong runner vẫn thành ActionResult lỗi`: `{ ok: false, error: <message> }`.
  - `lỗi lạ trong runner vẫn ném tiếp`: `rejects.toThrow('boom')`.
  - `afterEach` gọi `registerActionRunner(null)`.

- [ ] **Bước 2: Cài đặt** `src/lib/action-runner.ts` và sửa `toActionResult` như trên. Các test cũ trong `tests/unit/run-action.test.ts` phải vẫn đúng (không có runner thì không đổi gì).

---

### Task 3: Cookie xem thử và ngữ cảnh giả lập (phần thuần)

**Files:**
- Modify: `src/domain/access.ts`
- Create: `src/modules/platform/server/sandbox/state.ts`
- Test: `tests/unit/sandbox-state.test.ts`

**Interfaces:**
- Produces:
  - Trong `AccessContext` thêm `sandbox?: { realUserId: string; realName: string }`.
  - `SANDBOX_COOKIE = 'siris_sandbox'`, `SANDBOX_MAX_AGE_SEC = 28800`.
  - `type SandboxCookie = { v: 1; targetUserId: string; permissions?: Permission[]; facilityIds?: string[] }`
  - `encodeSandboxCookie(c: SandboxCookie): string` (JSON rồi `encodeURIComponent`).
  - `parseSandboxCookie(raw: string | undefined): SandboxCookie | null`: `null` với giá trị thiếu, không phải JSON, `v` khác 1, `targetUserId` không phải uuid, quyền không nằm trong `PERMISSIONS`, `facilityIds` có phần tử không phải uuid. Dùng zod.
  - `buildSandboxContext(real: AccessContext, target: AccessContext, cookie: SandboxCookie): AccessContext`: lấy `userId`, `email`, `fullName`, `isAdmin` của `target`; `permissions`, `facilityIds` lấy từ `cookie` nếu có, không thì của `target`; nếu `target.isAdmin` thì bỏ qua chỉnh tạm; gắn `sandbox: { realUserId: real.userId, realName: real.fullName }`. Không sửa `real` hay `target`.

- [ ] **Bước 1: Viết test** `tests/unit/sandbox-state.test.ts`:
  - `encode rồi parse trả lại đúng giá trị` (có cả `permissions` và `facilityIds`).
  - `parse trả null`: với `undefined`, `'khong-phai-json'`, `v: 2`, `targetUserId: 'abc'`, `permissions: ['khong_co']`, `facilityIds: ['x']`.
  - `buildSandboxContext lấy danh tính và quyền của tài khoản đích`: `ctx.userId === target.userId`, `ctx.permissions` bằng của `target`, `ctx.sandbox` bằng `{ realUserId, realName }`, `ctx.isAdmin` theo `target`.
  - `chỉnh tạm thay quyền và cơ sở`: có `permissions`, `facilityIds` trong cookie thì ngữ cảnh dùng chúng; `target.permissions` không đổi.
  - `đích là admin thì bỏ qua chỉnh tạm`.
  - `không sửa real và target`.

- [ ] **Bước 2: Cài đặt** như trên. `state.ts` không import DB hay `next/*` nên chạy được trong unit test.

---

### Task 4: Đọc phiên xem thử và gắn vào `getAccessContext`

**Files:**
- Create: `src/modules/platform/server/sandbox/resolve.ts`, `src/modules/platform/server/sandbox/runner.ts`
- Modify: `src/modules/platform/server/session.ts`, `src/modules/platform/index.ts`, `src/modules/registrations.ts`
- Test: `tests/integration/sandbox-resolve.test.ts`

**Interfaces:**
- Consumes: `parseSandboxCookie`, `buildSandboxContext`, `SANDBOX_COOKIE` (Task 3); `loadAccessContext(db, userId)` (đã có); `runInRollback` (Task 1); `registerActionRunner` (Task 2).
- Produces:
  - `resolveSandbox(db: DB, real: AccessContext, raw: string | undefined): Promise<AccessContext | null>`: `null` khi `real.isAdmin` sai; cookie không hợp lệ; tài khoản đích không tồn tại hoặc bị khoá (`loadAccessContext` trả `null`); đích chính là `real.userId`. Còn lại trả `buildSandboxContext(real, target, cookie)`.
  - `getRealAccessContext(): Promise<AccessContext>`: đúng hành vi của `getAccessContext` hiện tại (chuyển `/login` khi chưa đăng nhập hoặc bị khoá), có `cache`.
  - `getSandboxContext(): Promise<AccessContext | null>`: có `cache` theo request; đọc cookie bằng `cookies()` của `next/headers` (bắt lỗi khi chạy ngoài request, trả `null`); **không có cookie thì trả `null` mà không đụng DB**; có cookie thì lấy phiên thật **không chuyển hướng** (đọc `readUserId` rồi `loadAccessContext`; không có thì `null`) rồi gọi `resolveSandbox`.
  - `getAccessContext(): Promise<AccessContext>`: `(await getSandboxContext()) ?? (await getRealAccessContext())`.
  - Xuất `getRealAccessContext`, `getSandboxContext`, `resolveSandbox` ở cổng `src/modules/platform/index.ts`.
  - `runner.ts` gọi `registerActionRunner` khi được import: runner là `(fn) => (await getSandboxContext()) ? runInRollback(db, fn) : fn()` với `db` là `db` của `@/db/client`.

- [ ] **Bước 1: Viết test** `tests/integration/sandbox-resolve.test.ts` (tạo hồ sơ, quyền, cơ sở bằng cách các test users hiện có làm: `grep -l userProfiles tests/integration`). Các ca:
  - `admin thật với cookie hợp lệ ra ngữ cảnh của tài khoản đích`: `ctx.userId`, `ctx.permissions`, `ctx.facilityIds` đúng của đích; `ctx.sandbox.realUserId` là của admin.
  - `chỉnh tạm trong cookie được áp dụng`.
  - `người thật không phải admin thì trả null dù cookie hợp lệ`.
  - `đích bị khoá trả null`, `đích không tồn tại trả null`, `đích là chính admin trả null`.
  - `cookie hỏng trả null`, `không cookie trả null`.

- [ ] **Bước 2: Cài đặt** như trên. Trong `session.ts`, giữ nguyên `loadAccessContext`; đổi tên phần chuyển hướng cũ thành `getRealAccessContext`.

- [ ] **Bước 3: Thêm vào `src/modules/registrations.ts`** dòng `import '@/modules/platform/server/sandbox/runner'`.

---

### Task 5: Chặn tác dụng phụ ngoài DB

**Files:**
- Create: `src/modules/platform/server/sandbox/guards.ts`, `src/modules/platform/server/storage/sandbox.ts`, `src/app/api/sandbox/sink/route.ts`
- Modify: `src/modules/platform/server/telegram-notifications.ts`, `src/modules/platform/server/storage/index.ts`, `src/modules/platform/index.ts`, `src/modules/users/server/users/actions.ts`
- Test: `tests/integration/sandbox-side-effects.test.ts`

**Interfaces:**
- Consumes: `inSandbox()` (Task 1); `AccessContext.sandbox` (Task 3); `StorageAdapter` (`createUploadUrl`, `createDownloadUrl`, `delete`, `read`, `write`).
- Produces:
  - `assertNotSandbox(ctx: AccessContext): void`: ném `ForbiddenError('Không dùng được khi đang xem thử')` khi `ctx.sandbox` có giá trị. Xuất ở cổng `platform`.
  - `class SandboxStorage implements StorageAdapter` bọc một adapter thật: `write`, `delete` không làm gì; `read`, `createDownloadUrl` chuyển cho adapter thật; `createUploadUrl` trả `'/api/sandbox/sink'` (ghép thêm `?key=` đã mã hoá).
  - `PUT /api/sandbox/sink`: chỉ chấp nhận khi phiên thật là admin (nếu không: 403); đọc hết thân yêu cầu rồi bỏ đi; trả `204`.

- [ ] **Bước 1: Viết test** `tests/integration/sandbox-side-effects.test.ts`:
  - `assertNotSandbox`: ném `ForbiddenError` với `ctx.sandbox` có giá trị; không ném khi không có.
  - `SandboxStorage`: bọc `MemoryStorage`; sau `write` và `delete` thì `MemoryStorage` không thay đổi (`deleted` rỗng, `read` ném); `read` của khoá đã có sẵn trong adapter thật vẫn đọc được; `createUploadUrl` bắt đầu bằng `/api/sandbox/sink`.
  - `getStorage()` trong `runInRollback` trả `SandboxStorage`, ngoài thì không (đặt `STORAGE_DRIVER=memory`).
  - `Telegram`: `vi.stubGlobal('fetch', spy)` và `TELEGRAM_BOT_TOKEN` giả; với từng hàm gửi có `fetch` trong `telegram-notifications.ts` (gửi tin, gửi ảnh, sửa tin): trong `runInRollback` thì `spy` không được gọi và hàm trả kết quả "thành công" cùng kiểu như bình thường; ngoài `runInRollback` thì `spy` được gọi. Tên hàm xuất lấy bằng `grep -n "export async function" telegram-notifications.ts`.

- [ ] **Bước 2: Telegram.** Ở ba chỗ gọi `fetch(... api.telegram.org ...)` (`callSendMessage`, hàm gửi ảnh `post`, `editTelegramMessage`), thêm kiểm `inSandbox()` ngay trước lệnh `fetch`: gửi tin trả `{ ok: true, chatId }`, gửi ảnh trả `true`, sửa tin trả sớm; không `console.error`.

- [ ] **Bước 3: Lưu trữ.** `getStorage()` giữ cache `instance` như cũ nhưng trả `new SandboxStorage(instance)` khi `inSandbox()`. Mở `src/modules/platform/server/files/service.ts` và chỗ client tải tệp lên (`grep -rn createUploadUrl src`) để chắc luồng: lấy URL, tải thẳng lên, rồi xác nhận. Nếu bước xác nhận kiểm sự tồn tại của tệp trên kho thì ghi vào cuối task là cần xử lý riêng và dừng hỏi người dùng.

- [ ] **Bước 4: Tài khoản đăng nhập.** Trong `src/modules/users/server/users/actions.ts`, ngay sau khi lấy `ctx` ở `createUser`, đặt mật khẩu và xoá người dùng (3 chỗ gọi `auth.admin`), thêm `assertNotSandbox(ctx)` trước mọi lời gọi `supabaseAdmin()`.

---

### Task 6: Vào, đổi và thoát xem thử (service và action)

**Files:**
- Create: `src/modules/users/server/sandbox/schemas.ts`, `service.ts`, `actions.ts`
- Modify: `src/modules/users/actions.ts`, `src/modules/users/index.ts`
- Test: `tests/integration/sandbox-service.test.ts`

**Interfaces:**
- Consumes: `encodeSandboxCookie`, `SANDBOX_COOKIE`, `SANDBOX_MAX_AGE_SEC`, `loadAccessContext`, `getRealAccessContext`, `recordAudit`, `toActionResult(fn, { rollback: false })`.
- Produces:
  - `sandboxInput` (zod): `{ targetUserId: uuid, permissions?: enum(PERMISSIONS)[], facilityIds?: uuid[] }`.
  - `beginSandbox(db: DB, realCtx: AccessContext, input: unknown): Promise<{ cookie: string }>`: ném `ForbiddenError` nếu `realCtx` không phải admin; `ValidationError` nếu input sai; `NotFoundError` nếu đích không tồn tại hoặc bị khoá; `ValidationError` nếu đích là chính admin. Ghi **một** dòng `recordAudit(db, realCtx, { action: 'update', entity: 'sandbox', entityId: targetUserId, summary: '<tên admin> xem thử như <tên đích>' })` (chọn `action: 'update'` vì kiểu `AuditEvent` chỉ có 4 giá trị). Trả cookie đã mã hoá.
  - Server action `startSandbox(input: unknown): Promise<ActionResult<void>>` và `exitSandbox(): Promise<ActionResult<void>>`: lấy `getRealAccessContext()` (không dùng `getAccessContext()`), bọc bằng `toActionResult(…, { rollback: false })`, đặt hoặc xoá cookie bằng `cookies()` với các thuộc tính ở Ràng buộc chung, rồi `revalidatePath('/', 'layout')`.

- [ ] **Bước 1: Viết test** `tests/integration/sandbox-service.test.ts`:
  - `admin bắt đầu xem thử: nhận cookie parse được và có một dòng nhật ký entity 'sandbox'`.
  - `không phải admin: ForbiddenError và không có dòng nhật ký`.
  - `đích bị khoá: NotFoundError`; `đích là chính mình: ValidationError`.
  - `quyền không tồn tại trong input: ValidationError`.
  - `chỉnh tạm đi vào cookie`: `parseSandboxCookie(cookie).permissions` bằng input.

- [ ] **Bước 2: Cài đặt** như trên; `'use server'` và `import '@/modules/registrations'` đầu `actions.ts`; thêm re-export ở cổng `src/modules/users/actions.ts` theo cùng kiểu các action hiện có.

---

### Task 7: Giao diện: nút vào xem thử, thanh có dropdown, menu

**Cập nhật 22/12/2026:** người dùng chốt lại giao diện: bấm nút là vào thẳng xem thử; đổi tài khoản và chỉnh quyền bằng dropdown ngay trên thanh xem thử. Bỏ trang `/users/sandbox` và bảng tài khoản.

**Files:**
- Create: `src/modules/users/ui/sandbox-banner.tsx`, `src/modules/users/ui/sandbox-enter-button.tsx`
- Modify: `src/app/(app)/users/page.tsx`, `src/app/(app)/layout.tsx`, `src/modules/users/ui.ts`

**Interfaces:**
- Consumes: `getRealAccessContext`, `listUsers(db, realCtx)`, `listRoles`, `listFacilities`, `startSandbox`, `exitSandbox`.
- Produces:
  - `SandboxBanner({ current, users, roles, facilities })` (client): thanh cố định trên cùng, gồm dropdown tài khoản (đổi bằng `startSandbox({ targetUserId })` rồi `router.refresh()`, ở nguyên trang), ô **Quyền** mở dropdown (vai trò mẫu, bật tắt cơ sở, `PermissionGrid` mặc định tick Xem, Sửa, Xoá; đổi là gọi `startSandbox` kèm `permissions`, `facilityIds`), nút **Về quyền gốc**, và nút **Thoát** (`exitSandbox` rồi `router.refresh()`).
  - `SandboxEnterButton({ targetUserId })` (client): nút **Xem thử quyền** cạnh **Thêm người dùng**, gọi `startSandbox` rồi `router.refresh()`.
  - Layout `(app)`: khi `ctx.sandbox` có giá trị thì đọc danh sách người dùng, vai trò, cơ sở bằng **quyền thật** và hiện `SandboxBanner`; phần lọc menu giữ nguyên (dùng quyền giả lập).
  - Trang `/users`: nút **Xem thử quyền** cạnh **Thêm người dùng**, chỉ khi `ctx.isAdmin` và chưa xem thử.

- [ ] **Bước 1: Cài đặt** theo các chữ ký trên, theo `docs/front-end-design.md`.
- [ ] **Bước 2: Kiểm tay bằng trình duyệt** (chỉ xem, không bấm thao tác ghi nếu chưa chắc DB là bản demo): thấy thanh, mở dropdown Quyền, menu thu gọn theo tài khoản đang xem. Chụp màn hình báo lại.

### Task 8: Rà đường ghi ngoài khung, tài liệu, ca e2e

**Files:**
- Modify: các `actions.ts` rà ra có ghi ngoài `toActionResult`; `docs/architecture.md`
- Create: `tests/e2e/sandbox.spec.ts`

- [ ] **Bước 1: Rà ghi ngoài khung.** Chạy và đọc từng kết quả:
  - `grep -rnE "db\.(insert|update|delete|transaction)" src/modules/*/server/**/actions.ts src/app` : mỗi dòng phải nằm trong lời gọi `toActionResult(...)`; dòng nào nằm ngoài thì chuyển vào trong.
  - `grep -rnE "after\(|waitUntil" src` : mỗi chỗ chạy sau khi giao dịch đã đóng; nếu có ghi hoặc gửi ngoài thì chặn bằng `inSandbox()` đọc **trước** khi vào `after` (giá trị lấy lúc còn trong khung).
  - Các page, layout, route tìm ghi khi render: lần rà trước (thiết kế) chỉ thấy `src/app/api/auth/telegram/route.ts` (đăng nhập bằng Telegram, ngoài phạm vi). Chạy lại lệnh `grep` đó và ghi kết quả vào phần báo cáo cuối.
  - Kết quả (danh sách chỗ đã sửa hoặc "không có") đưa vào báo cáo cuối task.

- [ ] **Bước 2: `docs/architecture.md`:** thêm vào hàng `platform` ở bảng module: "xem thử quyền (sandbox)"; thêm một đoạn ngắn ở mục 2 mô tả luồng: cookie, ngữ cảnh giả lập, `toActionResult` rollback, điểm chặn tác dụng phụ. Cập nhật dòng "Cập nhật lần cuối".

- [ ] **Bước 3: Viết `tests/e2e/sandbox.spec.ts`** theo kiểu `tests/e2e/row-actions.spec.ts`:
  - `admin vào xem thử từ nút, đổi người bằng dropdown trên thanh, menu thu gọn, thoát`: đăng nhập admin, mở `/users`, bấm nút **Xem thử quyền**; thấy thanh xem thử; chọn Vy ở dropdown tài khoản; menu Người dùng biến mất; mở dropdown **Quyền** thấy bảng quyền có ô tick; bấm **Thoát** thì thanh biến mất.
  - `thao tác ghi không để lại gì` (chỉ chạy khi `E2E_ISOLATED=1`, vì cần DB cục bộ riêng): xem như tài khoản có quyền Phòng, tạo một phòng, thấy báo thành công; tải lại danh sách phòng thì phòng không có. **Không chạy ca này trên DB chính.**

- [ ] **Bước 3: An toàn khi kiểm tay.** Trước khi tự bấm bất kỳ thao tác ghi nào ở chế độ xem thử, kiểm `DATABASE_URL` (đọc tên máy chủ, không in mật khẩu): nếu không phải DB cục bộ demo thì **dừng và hỏi người dùng**, vì một lỗi rollback sẽ ghi vào dữ liệu thật.

---

### Task 9: Chạy kiểm tra (khi người dùng đồng ý)

- [ ] **Bước 1: Hỏi người dùng** có muốn chạy kiểm tra ngay không (CLAUDE.md: chỉ chạy khi chuẩn bị PR hoặc khi được yêu cầu).
- [ ] **Bước 2: Chạy ca hẹp trước:** `npx vitest run tests/unit/sandbox-state.test.ts tests/unit/action-runner.test.ts tests/unit/run-action.test.ts tests/integration/sandbox-rollback.test.ts tests/integration/sandbox-resolve.test.ts tests/integration/sandbox-service.test.ts tests/integration/sandbox-side-effects.test.ts`. Kỳ vọng: tất cả xanh. Lỗi thì dùng `ai-rules-handling-failures` trước khi chạy lại.
- [ ] **Bước 3: Chạy** `npm run typecheck`, `npm run lint` (kiểm luật tầng import), `npm run format:check`, rồi `npm test` một lần. Kỳ vọng: không lỗi.
- [ ] **Bước 4: E2E** (`node scripts/e2e-preflight.mjs` trước), chỉ `tests/e2e/sandbox.spec.ts`; ca cô lập cần `E2E_ISOLATED=1` và `E2E_DATABASE_URL`.
- [ ] **Bước 5: Báo cáo cuối** gồm: đã đổi gì; đã chạy lệnh nào và kết quả; chưa kiểm gì; kết quả rà ở Task 8.
