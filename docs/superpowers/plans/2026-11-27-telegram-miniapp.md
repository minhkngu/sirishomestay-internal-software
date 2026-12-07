# Kế hoạch triển khai Telegram Mini App (Giai đoạn 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đưa toàn bộ web nội bộ Siris lên Telegram Mini App cho nhân viên thao tác, tra cứu trên điện thoại với cơ chế liên kết 1 lần, tự động đăng nhập qua `initData`, quản trị gỡ liên kết trong `/users`, trải nghiệm WebView (`BackButton`, `safe-area`, tải tệp) và `start_param` deep-link sẵn cho Giai đoạn 2.

**Architecture:** Tái sử dụng toàn bộ route `src/app/(app)/` và tầng phiên/phân quyền Supabase hiện tại. Khi mở trong Telegram, `POST /api/auth/telegram` xác thực `initData` bằng `TELEGRAM_BOT_TOKEN`, kiểm tra `user_profiles.telegram_user_id` và `isActive`, rồi dùng Supabase Admin `generateLink` + `verifyOtp` để cấp cookie phiên chuẩn; phía client dùng `TelegramProvider` bọc trong `Providers` để điều phối `ready()`/`expand()`, `safe-area`, `BackButton`, deep-link và helper `openAppFile`.

**Tech Stack:** Next.js 16 App Router (`src/proxy.ts`), React 19, TypeScript, Drizzle ORM + Supabase Postgres, `@supabase/ssr`, `@supabase/supabase-js`, Telegram WebApp JS SDK, Vitest + PGlite.

**Spec:** [docs/superpowers/specs/2026-11-27-telegram-miniapp-design.md](file:///Users/minhkhoa/.gemini/antigravity/worktrees/siris-internal-software/telegram_miniapp_design/docs/superpowers/specs/2026-11-27-telegram-miniapp-design.md)

## Global Constraints

- Next.js 16 App Router (`src/proxy.ts`): đọc hướng dẫn liên quan trong `node_modules/next/dist/docs/` trước khi viết code.
- Luật ranh giới import (`eslint.config.mjs`): `src/proxy.ts` chỉ import `src/lib`, `src/domain`; `src/app` không import `@/db`, `@/db/schema`, `drizzle-orm`; `src/modules/<m>/ui` không import giá trị từ code server; `platform` tầng 1, `users` tầng 2.
- `TELEGRAM_BOT_TOKEN` là biến server-only, khai báo optional trong `src/lib/env.ts` để local dev, CI build và test vẫn chạy bình thường khi chưa cấu hình.
- Giữ nguyên 100% logic phân quyền (`can()`, `assertCan()`), `isActive = false` chặn ngay lập tức, và web trình duyệt ngoài Telegram hoạt động không thay đổi.
- Chuỗi giao diện, comment, tài liệu viết bằng tiếng Việt; sinh migration bằng `npm run db:generate` (không sửa tay file trong `drizzle/`).
- Theo `CLAUDE.md`: không tự `git commit` hay `git push` trừ khi người dùng yêu cầu; khi chạy test unit/integration dùng `npx vitest run <file>` cho từng task và kiểm tra toàn bộ (`npm run lint && npm run typecheck && npm test`) khi hoàn tất.

## Review Focus

- `initData` có `hash` sai độ dài hoặc không phải hex hợp lệ (tránh `crypto.timingSafeEqual` ném `RangeError` thay vì trả `invalid_signature`) — khóa bằng unit test trong Task 1.
- `initData` có `auth_date` quá 24 giờ (`86400s`), vượt quá tương lai `> 60s`, hoặc thiếu `user.id` — khóa bằng unit test trong Task 1.
- `start_param` chứa đường dẫn độc hại (`//evil.com`, `../admin`, `inc_not-a-uuid`) phải luôn rơi về `/` — khóa bằng unit test trong Task 1.
- Xung đột liên kết (Telegram ID đã gắn tài khoản khác, hoặc tài khoản Siris đã gắn Telegram ID khác) không được ghi đè DB và vẫn giữ phiên đăng nhập email vừa tạo — khóa bằng integration test trong Task 2.
- Tài khoản bị khoá (`isActive = false`) hoặc đã bị Admin gỡ liên kết gửi lại `initData` cũ tới `POST /api/auth/telegram` phải trả `403 disabled` / `200 unlinked`, tuyệt đối không cấp cookie — khóa bằng test trong Task 3 và Task 5.

---

### Task 1: Xác thực `initData`, giải mã `start_param` và biến môi trường

**Files:**
- Create: `src/lib/telegram/types.ts`
- Create: `src/lib/telegram/init-data.ts`
- Create: `src/lib/telegram/deep-link.ts`
- Modify: `src/lib/env.ts:24-66`
- Test: `tests/unit/telegram/init-data.test.ts`
- Test: `tests/unit/telegram/deep-link.test.ts`

**Interfaces:**
- Consumes: `node:crypto`, `zod` (`src/lib/env.ts`).
- Produces:
  - `TelegramUserInfo = { id: string; username: string | null; firstName: string; lastName: string | null }` (`src/lib/telegram/types.ts`)
  - `VerifyInitDataResult = { ok: true; user: TelegramUserInfo; authDate: number; startParam?: string } | { ok: false; reason: 'missing_token' | 'malformed' | 'invalid_signature' | 'expired' }` (`src/lib/telegram/types.ts`)
  - `verifyTelegramInitData(rawInitData: string, botToken: string | undefined, options?: { nowSec?: number; maxAgeSec?: number }): VerifyInitDataResult` (`src/lib/telegram/init-data.ts`)
  - `resolveTelegramStartParam(startParam?: string | null): string` (`src/lib/telegram/deep-link.ts`)
  - `ServerEnv.telegramBotToken?: string` (`src/lib/env.ts`)

- [ ] **Step 1: Viết failing unit test cho `verifyTelegramInitData` và `resolveTelegramStartParam`**

```ts
// tests/unit/telegram/init-data.test.ts
// Ký thử bằng HMAC_SHA256("WebAppData", botToken) theo chuẩn Telegram:
// - Trả ok: true với user, startParam khi chữ ký hợp lệ và auth_date trong 86400s
// - Trả reason: 'missing_token' khi botToken undefined hoặc rỗng
// - Trả reason: 'invalid_signature' khi sai hash, thiếu hash, hoặc hash có độ dài lẻ / sai độ dài (không ném RangeError)
// - Trả reason: 'expired' khi nowSec - auth_date > 86400 hoặc auth_date - nowSec > 60
// - Trả reason: 'malformed' khi thiếu user.id hoặc JSON user lỗi

// tests/unit/telegram/deep-link.test.ts
// - inc_<uuid> -> /incidents/<uuid>, inv_<uuid> -> /invoices/<uuid>, con_<uuid> -> /contracts/<uuid>, room_<uuid> -> /rooms/<uuid>
// - meters -> /meters, home -> /
// - '//evil.com', '../users', 'inc_123', null, '' -> '/'
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/telegram/init-data.test.ts tests/unit/telegram/deep-link.test.ts`
Expected: FAIL với lỗi không tìm thấy module `@/lib/telegram/init-data` và `@/lib/telegram/deep-link`.

- [ ] **Step 3: Cài đặt `src/lib/telegram/types.ts`, `init-data.ts`, `deep-link.ts` và thêm `TELEGRAM_BOT_TOKEN` vào `src/lib/env.ts`**

- `src/lib/telegram/init-data.ts`: parse `URLSearchParams(rawInitData)`, kiểm tra `hash` hex (`^[0-9a-f]{64}$`), tạo `data_check_string` từ các cặp còn lại sắp xếp tăng dần theo key nối `\n`, tính `HMAC_SHA256('WebAppData', botToken)` rồi `HMAC_SHA256(secretKey, dataCheckString)`, so sánh bằng `timingSafeEqual`, kiểm `auth_date` (`maxAgeSec = 86400`, future skew `<= 60`), parse `user` và chuyển `user.id` sang string.
- `src/lib/telegram/deep-link.ts`: whitelist prefix `inc_`, `inv_`, `con_`, `room_` kèm regex UUID v4 (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` case-insensitive) và các từ khoá cố định `meters`, `home`; mặc định `/`.
- `src/lib/env.ts`: thêm `TELEGRAM_BOT_TOKEN: optional` vào `serverSchema` và `telegramBotToken?: string` vào `ServerEnv` / `getServerEnv()`.

- [ ] **Step 4: Chạy lại unit test và kiểm tra typecheck**

Run: `npx vitest run tests/unit/telegram/init-data.test.ts tests/unit/telegram/deep-link.test.ts && npm run typecheck`
Expected: PASS toàn bộ test mới và không lỗi TypeScript.

---

### Task 2: Lược đồ DB & service liên kết Telegram trong `platform`

**Files:**
- Modify: `src/db/schema/users.ts:5-13`
- Create: `src/modules/platform/server/telegram.ts`
- Modify: `src/modules/platform/index.ts:1-9`
- Generate: `drizzle/*` (qua `npm run db:generate`)
- Test: `tests/integration/telegram-link.test.ts`

**Interfaces:**
- Consumes: `userProfiles` (`src/db`), `recordAudit` (`src/modules/platform/server/audit.ts`), `assertCan` (`src/domain/access.ts`), `ValidationError` (`src/domain/errors.ts`).
- Produces:
  - `TelegramProfileMatch = { id: string; email: string; fullName: string; isActive: boolean; telegramUsername: string | null }`
  - `LinkTelegramResult = { status: 'linked' | 'conflict_telegram_taken' | 'conflict_user_already_linked' }`
  - `findUserByTelegramId(db: Pick<DB, 'select'>, telegramUserId: string): Promise<TelegramProfileMatch | null>`
  - `syncTelegramUsername(db: Pick<DB, 'update'>, userId: string, telegramUsername: string | null): Promise<void>`
  - `linkTelegramAccount(db: DB, ctx: AccessContext, input: { telegramUserId: string; telegramUsername: string | null }): Promise<LinkTelegramResult>`
  - `unlinkTelegramAccount(db: DB, ctx: AccessContext, targetUserId: string): Promise<void>`

- [ ] **Step 1: Cập nhật schema `userProfiles` và sinh migration**

Thêm vào `userProfiles` (`src/db/schema/users.ts`):
- `telegramUserId: text('telegram_user_id').unique()`
- `telegramUsername: text('telegram_username')`
- `telegramLinkedAt: timestamp('telegram_linked_at', { withTimezone: true })`

Run: `npm run db:generate`
Expected: Tạo 1 file migration mới trong `drizzle/` thêm 3 cột và unique constraint trên `user_profiles.telegram_user_id`.

- [ ] **Step 2: Viết failing integration test cho service Telegram trong `platform`**

```ts
// tests/integration/telegram-link.test.ts (dùng createTestDb() từ tests/helpers/db.ts)
// - linkTelegramAccount: liên kết thành công lần đầu, lưu telegramUserId/telegramUsername/telegramLinkedAt và ghi audit action 'telegram.link'
// - linkTelegramAccount: gọi lại với cùng cặp (userId, telegramUserId) chỉ cập nhật username và trả 'linked'
// - linkTelegramAccount: trả 'conflict_telegram_taken' và giữ nguyên DB nếu telegramUserId đã thuộc user khác
// - linkTelegramAccount: trả 'conflict_user_already_linked' và giữ nguyên DB nếu user hiện tại đã gắn telegramUserId khác
// - unlinkTelegramAccount: user không có quyền 'settings' bị từ chối (ForbiddenError); Admin ('settings') gỡ thành công -> 3 cột về null và ghi audit 'telegram.unlink'
```

- [ ] **Step 3: Chạy test để xác nhận fail**

Run: `npx vitest run tests/integration/telegram-link.test.ts`
Expected: FAIL vì chưa có `src/modules/platform/server/telegram.ts`.

- [ ] **Step 4: Cài đặt `src/modules/platform/server/telegram.ts` và export ở `src/modules/platform/index.ts`**

- `linkTelegramAccount`: chạy trong `db.transaction`, kiểm tra đồng thời hồ sơ của `ctx.userId` và hồ sơ đang giữ `telegramUserId`; nếu có xung đột trả về trạng thái tương ứng không ghi đè; nếu hợp lệ cập nhật và gọi `recordAudit(tx, ctx, { action: 'telegram.link', entity: 'user', entityId: ctx.userId, summary: 'Liên kết tài khoản Telegram', after: { telegramUserId, telegramUsername } })`.
- `unlinkTelegramAccount`: `assertCan(ctx, 'settings')`, kiểm tra user tồn tại (ném `ValidationError('Không tìm thấy người dùng')` nếu không có), cập nhật 3 cột về `null` và gọi `recordAudit` với `action: 'telegram.unlink'`.
- Export `findUserByTelegramId`, `syncTelegramUsername`, `linkTelegramAccount`, `unlinkTelegramAccount` và các kiểu từ `src/modules/platform/index.ts`.

- [ ] **Step 5: Chạy integration test**

Run: `npx vitest run tests/integration/telegram-link.test.ts`
Expected: PASS toàn bộ.

---

### Task 3: Endpoint `POST /api/auth/telegram` & ngoại lệ `src/proxy.ts`

**Files:**
- Modify: `src/proxy.ts:25-35`
- Create: `src/app/api/auth/telegram/route.ts`
- Test: `tests/unit/telegram/auth-route.test.ts`

**Interfaces:**
- Consumes: `verifyTelegramInitData`, `resolveTelegramStartParam` (Task 1), `findUserByTelegramId`, `syncTelegramUsername` (`@/modules/platform`, Task 2), `getServerEnv` (`@/lib/env`), `supabaseAdmin` (`@/lib/supabase/admin`), `createSupabaseServerClient` (`@/lib/supabase/server`).
- Produces:
  - `POST /api/auth/telegram` với response:
    - `401 { status: 'invalid', error: string }`
    - `200 { status: 'unlinked', telegramUser: { id: string; username: string | null; firstName: string } }`
    - `403 { status: 'disabled', error: 'Tài khoản đã bị khoá' }`
    - `200 { status: 'authenticated', redirectTo: string }`

- [ ] **Step 1: Viết failing unit test cho `POST /api/auth/telegram`**

```ts
// tests/unit/telegram/auth-route.test.ts (mock @/lib/supabase/admin, @/lib/supabase/server, @/modules/platform, @/lib/env)
// - Trả 401 khi body thiếu initData hoặc verifyTelegramInitData trả ok: false
// - Trả 200 { status: 'unlinked', telegramUser } khi findUserByTelegramId trả null
// - Trả 403 { status: 'disabled' } khi user.isActive === false (không gọi generateLink)
// - Trả 500 khi thiếu SUPABASE_SERVICE_ROLE_KEY
// - Trả 200 { status: 'authenticated', redirectTo: '/incidents/<uuid>' } khi hợp lệ, gọi generateLink({ type: 'magiclink', email }) rồi verifyOtp({ token_hash, type: 'magiclink' })
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/telegram/auth-route.test.ts`
Expected: FAIL vì chưa có `src/app/api/auth/telegram/route.ts`.

- [ ] **Step 3: Sửa `src/proxy.ts` và tạo `src/app/api/auth/telegram/route.ts`**

- `src/proxy.ts`: thêm `const isPublicAuth = isLogin || request.nextUrl.pathname === '/api/auth/telegram'` và thay điều kiện `!userId && !isLogin` thành `!userId && !isPublicAuth`.
- `src/app/api/auth/telegram/route.ts`: ở đầu file import `'@/modules/registrations'`; đọc `{ initData }`, gọi `verifyTelegramInitData(initData, getServerEnv().telegramBotToken)`; kiểm tra `findUserByTelegramId(db, user.id)`; đồng bộ username nếu khác; gọi `supabaseAdmin().auth.admin.generateLink({ type: 'magiclink', email: profile.email })` lấy `data.properties?.hashed_token`, rồi `await (await createSupabaseServerClient()).auth.verifyOtp({ token_hash, type: 'magiclink' })`; trả JSON kèm `redirectTo = resolveTelegramStartParam(startParam)`.

- [ ] **Step 4: Chạy test và `npm run lint`**

Run: `npx vitest run tests/unit/telegram/auth-route.test.ts && npm run lint`
Expected: PASS test và `lint` không cảnh báo ranh giới import.

---

### Task 4: Liên kết lần đầu ở `/login` và xử lý đăng xuất trong Mini App

**Files:**
- Create: `src/app/login/telegram-auto-login.tsx`
- Modify: `src/app/login/login-form.tsx:11-66`
- Modify: `src/app/login/page.tsx:11-44`
- Modify: `src/app/login/actions.ts:14-39`
- Modify: `src/components/app-shell/app-shell.tsx:15-35`

**Interfaces:**
- Consumes: `POST /api/auth/telegram` (Task 3), `verifyTelegramInitData`, `resolveTelegramStartParam` (Task 1), `linkTelegramAccount`, `loadAccessContext` (`@/modules/platform`, Task 2), `useTelegram` (`@/components/telegram/telegram-provider.tsx` hoặc đọc trực tiếp `window.Telegram?.WebApp` ở bước này — giữ `telegram-auto-login.tsx` đọc an toàn `window.Telegram?.WebApp?.initData` để không phụ thuộc vòng với Task 6).
- Produces:
  - `TelegramAutoLogin({ children }: { children: ReactNode })` hoặc render prop truyền `telegramInitData` vào `LoginForm`.
  - `LoginForm({ telegramInitData }: { telegramInitData?: string })`.
  - `logout(formData?: FormData)` hỗ trợ `fromTelegram=1` → `redirect('/login?logged_out=1')`.

- [ ] **Step 1: Tạo `src/app/login/telegram-auto-login.tsx` và cập nhật `LoginForm` + `LoginPage`**

- `TelegramAutoLogin` (`'use client'`):
  - Đọc `useSearchParams()` (`logged_out === '1'`) và `window.Telegram?.WebApp?.initData`.
  - Nếu có `initData` và không phải `logged_out=1`: hiện trạng thái đang đăng nhập Telegram, gọi `POST /api/auth/telegram`:
    - `authenticated` → `router.replace(data.redirectTo || '/')`.
    - `disabled` → hiện hộp thông báo tài khoản đã bị khoá (không hiện form).
    - `unlinked` → hiện banner thông tin tài khoản Telegram đang mở + render `LoginForm` với `telegramInitData={initData}`.
  - Nếu mở ngoài Telegram hoặc `logged_out=1`: render `LoginForm` bình thường (nếu có `initData` vẫn truyền `telegramInitData` để đăng nhập lại sẽ liên kết/đồng bộ).
- Lưu ý Next.js 16: bọc `TelegramAutoLogin` trong `<Suspense>` ở `src/app/login/page.tsx` vì dùng `useSearchParams()`.
- `LoginForm`: nhận `telegramInitData?: string`, thêm `<input type="hidden" name="telegramInitData" value={telegramInitData ?? ''} />`.

- [ ] **Step 2: Cập nhật `login()` và `logout()` trong `src/app/login/actions.ts` và nút đăng xuất ở `AppShell`**

- Trong `login()`: sau khi `signInWithPassword` thành công:
  - Đọc `rawInitData = String(formData.get('telegramInitData') ?? '').trim()`.
  - Nếu có `rawInitData`: xác thực bằng `verifyTelegramInitData(rawInitData, getServerEnv().telegramBotToken)`. Nếu hợp lệ, lấy `user.id` từ `supabase.auth.getUser()` và `loadAccessContext(db, userId)`, rồi gọi `linkTelegramAccount(db, ctx, { telegramUserId, telegramUsername })`.
  - Nếu kết quả là `conflict_telegram_taken` hoặc `conflict_user_already_linked`: giữ nguyên phiên email và `redirect('/?tg_link_error=conflict')`.
  - Ngược lại: `redirect(resolveTelegramStartParam(verified.startParam))` (nếu có `startParam`) hoặc `redirect('/')`.
- Trong `logout(formData?: FormData)`: nếu `formData?.get('fromTelegram') === '1'` thì `redirect('/login?logged_out=1')`, ngược lại `redirect('/login')`.
- Trong `src/components/app-shell/app-shell.tsx`: thêm `<input type="hidden" name="fromTelegram" value={isTelegram ? '1' : '0'} />` trong form `logoutAction` (kiểm tra `Boolean(typeof window !== 'undefined' && window.Telegram?.WebApp?.initData)` qua state `useEffect` để tránh hydration mismatch).

- [ ] **Step 3: Kiểm tra typecheck và lint**

Run: `npm run typecheck && npm run lint`
Expected: PASS không lỗi.

---

### Task 5: Hiển thị & gỡ liên kết Telegram cho Admin trong module `users`

**Files:**
- Modify: `src/modules/users/server/users/queries.ts:6-37`
- Modify: `src/modules/users/server/users/actions.ts:1-100`
- Modify: `src/modules/users/actions.ts:1-3`
- Modify: `src/modules/users/ui/user-table.tsx:5-46`
- Modify: `src/modules/users/ui/user-form.tsx:11-152`
- Test: `tests/integration/users-telegram-unlink.test.ts`

**Interfaces:**
- Consumes: `unlinkTelegramAccount` (`@/modules/platform`, Task 2), `assertCan` (`@/domain/access`).
- Produces:
  - `UserRow` bổ sung `telegramUserId: string | null`, `telegramUsername: string | null`, `telegramLinkedAt: Date | null`.
  - `unlinkUserTelegram(id: string): Promise<ActionResult>` (export ở `src/modules/users/actions.ts`).

- [ ] **Step 1: Viết failing integration test cho `listUsers` và `unlinkUserTelegram`**

```ts
// tests/integration/users-telegram-unlink.test.ts (dùng createTestDb())
// - listUsers trả về telegramUserId, telegramUsername, telegramLinkedAt của nhân viên đã liên kết
// - Admin gọi unlinkTelegramAccount xoá liên kết thành công, listUsers sau đó trả về null cho 3 trường
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/integration/users-telegram-unlink.test.ts`
Expected: FAIL vì `UserRow` chưa có các trường Telegram.

- [ ] **Step 3: Cập nhật `queries.ts`, `actions.ts`, `user-table.tsx` và `user-form.tsx`**

- `src/modules/users/server/users/queries.ts`: thêm 3 trường Telegram vào `UserRow` và map từ `userProfiles`.
- `src/modules/users/server/users/actions.ts`: thêm `unlinkUserTelegram(id: string): Promise<ActionResult>` gọi `unlinkTelegramAccount(db, ctx, id)`, rồi `revalidatePath('/users')` và `revalidatePath(\`/users/\${id}\`)`; re-export qua `src/modules/users/actions.ts`.
- `src/modules/users/ui/user-table.tsx`: thêm cột `Telegram` hiển thị `@username` (hoặc `ID: <telegramUserId>` nếu không có username, hoặc `—`).
- `src/modules/users/ui/user-form.tsx`: khi sửa user đang có `telegramUserId`, hiển thị khung trạng thái Telegram và nút **"Gỡ liên kết Telegram"** gọi `unlinkUserTelegram(user.id)` + `router.refresh()`.

- [ ] **Step 4: Chạy test và `npm run lint && npm run typecheck`**

Run: `npx vitest run tests/integration/users-telegram-unlink.test.ts && npm run lint && npm run typecheck`
Expected: PASS toàn bộ.

---

### Task 6: Telegram WebApp SDK, `TelegramProvider`, `BackButton`, `safe-area` & CSP headers

**Files:**
- Modify: `src/app/layout.tsx:1-48`
- Create: `src/components/telegram/telegram-provider.tsx`
- Modify: `src/components/providers.tsx:1-17`
- Modify: `src/components/route-modal.tsx:1-39`
- Modify: `src/components/app-shell/topbar.tsx:6-31`
- Modify: `src/app/globals.css`
- Modify: `next.config.ts:1-33`

**Interfaces:**
- Consumes: `resolveTelegramStartParam` (`@/lib/telegram/deep-link`), `toast` (`sonner`), `usePathname`, `useRouter`, `useSearchParams` (`next/navigation`).
- Produces:
  - `TelegramProvider` (`src/components/telegram/telegram-provider.tsx`)
  - `useTelegram(): { isTelegram: boolean; initData: string; registerModalOpen: () => () => void }`

- [ ] **Step 1: Nạp Telegram WebApp SDK trong `src/app/layout.tsx` và tạo `TelegramProvider`**

- `src/app/layout.tsx`: thêm `<Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />` từ `next/script`.
- `src/components/telegram/telegram-provider.tsx` (`'use client'`):
  - Khai báo type tối thiểu cho `window.Telegram?.WebApp` (gồm `initData`, `initDataUnsafe`, `ready`, `expand`, `setHeaderColor`, `setBackgroundColor`, `BackButton`, `openLink`, `downloadFile`, `safeAreaInset`, `contentSafeAreaInset`, `onEvent`/`offEvent`).
  - Khi `initData` có giá trị: gọi `ready()`, `expand()`, đồng bộ màu sáng (`#ffffff` / màu nền app), tính `--tg-safe-top` (`safeAreaInset.top + contentSafeAreaInset.top`) và `--tg-safe-bottom` gắn lên `document.documentElement.style`, lắng nghe `safeAreaChanged` / `contentSafeAreaChanged`.
  - Đồng bộ `BackButton`: hiện khi `pathname !== '/' || modalCount > 0`, bấm thì gọi `router.back()`.
  - Xử lý `start_param` khi đã có cookie hợp lệ: nếu `pathname === '/'` và `initDataUnsafe?.start_param` chưa được đánh dấu trong `sessionStorage` (`tg_start_param_handled`), lưu vào `sessionStorage` rồi `router.replace(resolveTelegramStartParam(startParam))`.
  - Nếu URL có `?tg_link_error=conflict`: hiển thị `toast.warning('Đăng nhập thành công, nhưng chưa thể tự liên kết Telegram do tài khoản đã gắn liên kết khác. Liên hệ Admin gỡ liên kết cũ.')` và xoá query param khỏi URL.

- [ ] **Step 2: Bọc `TelegramProvider`, cập nhật `RouteModal`, `Topbar`, `globals.css` và `next.config.ts`**

- `src/components/providers.tsx`: bọc `{children}` bằng `<TelegramProvider>` bên trong `<QueryClientProvider>` (bên trong `<Suspense>` cho hook searchParams nếu cần).
- `src/components/route-modal.tsx`: gọi `const { registerModalOpen } = useTelegram()` trong `useEffect(() => registerModalOpen(), [registerModalOpen])`.
- `src/components/app-shell/topbar.tsx` & `src/app/globals.css`: thêm class/padding dùng `var(--tg-safe-top, 0px)` cho `Topbar` và `var(--tg-safe-bottom, 0px)` cho phần đáy trang (ngoài Telegram giá trị mặc định `0px` nên giao diện web không đổi).
- `next.config.ts`: thêm `async headers()` trả `Content-Security-Policy: frame-ancestors 'self' https://web.telegram.org https://*.telegram.org;` cho `'/(.*)'`.

- [ ] **Step 3: Kiểm tra typecheck, lint và build**

Run: `npm run typecheck && npm run lint && npm run build`
Expected: Build thành công, không lỗi TypeScript hay ESLint boundaries.

---

### Task 7: Tải/mở tệp tương thích WebView & cập nhật tài liệu kiến trúc

**Files:**
- Modify: `src/modules/platform/server/files/service.ts:126-143`
- Modify: `src/modules/platform/index.ts:1-9`
- Modify: `src/app/api/files/[id]/route.ts:8-31`
- Create: `src/lib/open-file.ts`
- Modify: `src/modules/leasing/ui/invoices/invoice-list.tsx`
- Modify: `src/modules/leasing/ui/handovers/handover-form.tsx`
- Modify: `src/modules/leasing/ui/contracts/addenda-list.tsx`
- Modify: `src/modules/leasing/ui/contracts/export-menu.tsx`
- Modify: `docs/architecture.md:25-33`
- Test: `tests/unit/telegram/open-file.test.ts`

**Interfaces:**
- Consumes: `getDownloadInfo` (`@/modules/platform`), `window.Telegram?.WebApp` (`downloadFile`, `openLink`).
- Produces:
  - `getDownloadInfo(db, ctx, storage, fileId, thumb, inline): Promise<{ url: string; fileName: string; contentType: string }>` (`src/modules/platform`)
  - `GET /api/files/[id]?format=json` trả `200 { url, fileName, contentType }`
  - `openAppFile(fileId: string, options?: { inline?: boolean }): Promise<void>` (`src/lib/open-file.ts`)

- [ ] **Step 1: Viết failing unit test cho `openAppFile`**

```ts
// tests/unit/telegram/open-file.test.ts
// - Ngoài Telegram: điều hướng trực tiếp tới /api/files/<id> (không fetch ?format=json)
// - Trong Telegram có WebApp.downloadFile: fetch /api/files/<id>?format=json và gọi downloadFile({ url, file_name })
// - Trong Telegram không có downloadFile (hoặc inline: true): gọi WebApp.openLink(url)
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/telegram/open-file.test.ts`
Expected: FAIL vì chưa có `src/lib/open-file.ts`.

- [ ] **Step 3: Cài đặt `getDownloadInfo`, cập nhật `GET /api/files/[id]`, tạo `src/lib/open-file.ts`, thay các điểm tải file và cập nhật `docs/architecture.md`**

- `src/modules/platform/server/files/service.ts`: tách `getDownloadInfo` trả `{ url, fileName: f.name || f.id, contentType: f.contentType }`, cho `getDownloadUrl` gọi lại `getDownloadInfo`; export `getDownloadInfo` ở `src/modules/platform/index.ts`.
- `src/app/api/files/[id]/route.ts`: khi `search.get('format') === 'json'`, gọi `getDownloadInfo(...)` và trả `NextResponse.json(info)` (với driver `memory`, `createDownloadUrl` trả đường dẫn tương đối nên giữ nguyên hoặc chuyển sang absolute URL từ `new URL(info.url, req.url).toString()`).
- `src/lib/open-file.ts`: cài đặt `openAppFile` theo đúng test spec ở Step 1.
- Thay thế các chỗ gọi `window.location.assign(new URL(\`/api/files/\${r.data.fileId}\`, ...))` trong `invoice-list.tsx`, `handover-form.tsx`, `addenda-list.tsx`, `export-menu.tsx` sang `await openAppFile(r.data.fileId)`.
- Cập nhật `docs/architecture.md` mục 2: bổ sung `/api/auth/telegram` vào danh sách API route.

- [ ] **Step 4: Chạy toàn bộ kiểm tra cuối cùng**

Run: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
Expected: Toàn bộ format, lint, typecheck, unit/integration test (gồm cả `tests/unit/architecture/modules.test.ts` và `registrations.test.ts`) và production build đều PASS.
