# Thiết kế tích hợp Telegram Mini App cho Siris

- **Ngày:** 27/11/2026
- **Trạng thái:** Chờ duyệt
- **Phạm vi:** Giai đoạn 1 — Đưa toàn bộ web nội bộ Siris lên Telegram Mini App cho nhân viên thao tác, tra cứu trên điện thoại (phần gửi thông báo thuộc Giai đoạn 2, chỉ chuẩn bị sẵn nền tảng dữ liệu và deep-link).

---

## 1. Mục đích & Bối cảnh

Siris hiện là web nội bộ Next.js 16 (App Router) phục vụ nhân viên quản lý cơ sở, phòng, khách thuê, hợp đồng, bàn giao, công tơ, hoá đơn, tài sản, sự cố và nhắc việc. Hệ thống dùng Supabase Auth qua cookie (`@supabase/ssr`), kiểm tra phiên tại `src/proxy.ts` và `getAccessContext()` (`src/modules/platform/server/session.ts`), phân quyền theo 7 nhóm quyền và danh sách cơ sở được cấp (`src/domain/access.ts`).

Nhu cầu hiện tại là đưa Siris lên Telegram Mini App để nhân viên nội bộ mở trực tiếp từ ứng dụng Telegram trên điện thoại (iOS/Android), tra cứu thông tin và thao tác nghiệp vụ hằng ngày mượt mà hơn, đồng thời đặt sẵn nền tảng để Giai đoạn 2 gắn tính năng gửi thông báo qua Bot.

---

## 2. Mục tiêu, Ngoài phạm vi và Điều cần tránh

### Mục tiêu (Giai đoạn 1)
1. **Chạy toàn bộ web Siris trong Telegram Mini App:** Tái sử dụng toàn bộ route hiện có trong `src/app/(app)/`, giữ nguyên 100% logic nghiệp vụ, phân quyền cơ sở/nhóm quyền và nhật ký thao tác (`recordAudit`).
2. **Liên kết 1 lần & tự động đăng nhập:** Lần đầu mở Mini App, nhân viên đăng nhập bằng email/mật khẩu Siris một lần để gắn tài khoản Telegram với hồ sơ `user_profiles`. Từ các lần sau, Mini App tự xác thực `initData` từ Telegram để vào thẳng app và tự khôi phục phiên nếu WebView điện thoại xoá cookie.
3. **Quản trị liên kết an toàn:** Admin (nhóm quyền `settings`) xem được trạng thái liên kết Telegram của từng nhân viên trong `/users` và có thể gỡ liên kết khi cần (ví dụ nhân viên đổi số/tài khoản Telegram). Tài khoản bị khoá (`isActive = false`) bị chặn ngay cả khi mở qua Mini App.
4. **Trải nghiệm WebView di động ổn định:** Tích hợp Telegram WebApp SDK (`ready()`, `expand()`, `safe-area-inset`, đồng bộ `BackButton` với lịch sử điều hướng và `RouteModal`), và đảm bảo tải/mở tệp PDF, Word, Excel hoạt động trong WebView iOS/Android.
5. **Sẵn sàng cho Giai đoạn 2:** Có sẵn cột `telegram_user_id` trong DB và cơ chế giải mã `start_param` deep-link an toàn để các nút mở từ thông báo sau này trỏ thẳng vào đúng màn hình.

### Ngoài phạm vi (Giai đoạn 2+)
- Hệ thống gửi thông báo qua Bot (nhắc việc định kỳ, cảnh báo tức thời khi có sự cố/hợp đồng mới, gửi vào nhóm chat, webhook Telegram Bot, cron job).
- Dựng bộ giao diện rút gọn riêng (`/tg/*`) hoặc thiết kế lại riêng cho di động các màn hình nặng (như trình soạn mẫu hợp đồng TipTap hoặc wizard nhập Excel).
- Tự động tạo tài khoản nhân viên mới từ tài khoản Telegram chưa tồn tại trong Siris.

### Điều cần tránh (Anti-goals)
- Không làm suy yếu hoặc bỏ qua lớp kiểm tra quyền `can()` / `assertCan()` / phạm vi cơ sở, hay để lộ dữ liệu khi `isActive = false`.
- Không làm hỏng trải nghiệm web trình duyệt thông thường khi nhân viên mở Siris ngoài Telegram.
- Không vi phạm quy tắc phụ thuộc module trong `eslint.config.mjs` (`src/proxy.ts` chỉ import `src/lib` và `src/domain`; `src/app` không import `@/db` hay `drizzle-orm`; `ui` không import giá trị từ code server).
- Không cho phép một `telegram_user_id` gắn cho nhiều tài khoản Siris, không tự động ghi đè/chiếm liên kết đang thuộc về tài khoản khác, và không chấp nhận `initData` thiếu chữ ký hoặc đã hết hạn.

---

## 3. Ràng buộc kỹ thuật

- **Stack & Hạ tầng:** Next.js 16 App Router (`src/proxy.ts`, tuân thủ hướng dẫn tại `node_modules/next/dist/docs/` khi cài đặt), React 19, TypeScript, Drizzle ORM + Supabase Postgres, `@supabase/ssr`, triển khai trên Vercel.
- **Quy tắc kiến trúc & ranh giới import (`eslint.config.mjs` & `docs/architecture.md`):**
  - Hàm thuần xác thực chữ ký `initData` và parse `start_param` đặt tại `src/lib/telegram/` (chỉ dùng `node:crypto`, `src/lib`, `src/domain`).
  - Service tra cứu, liên kết và gỡ liên kết Telegram theo session đặt tại `src/modules/platform/` (tầng 1).
  - Giao diện Admin xem/gỡ liên kết Telegram đặt tại `src/modules/users/` (tầng 2, gọi `platform` qua cổng công khai `index.ts`/`actions.ts` nếu cần).
  - Route `src/app/api/auth/telegram/route.ts` chỉ nhận request, truyền `db` từ `@/db/client` vào service của `platform`, không tự truy vấn DB.
- **Biến môi trường:** Thêm `TELEGRAM_BOT_TOKEN` (chỉ dùng phía server, khai báo optional trong `getServerEnv()` ở `src/lib/env.ts` để local dev, CI build và test vẫn chạy bình thường khi chưa cấu hình). Tái sử dụng `SUPABASE_SERVICE_ROLE_KEY` hiện có để tạo phiên đăng nhập không cần mật khẩu sau khi đã xác thực `initData`.
- **Kiểm thử:** Unit test và integration test chạy bằng Vitest + PGlite (`npm test`), không phụ thuộc mạng hay API Telegram thật.

---

## 4. Các phương án đã cân nhắc

| Phương án | Mô tả tóm tắt | Đánh đổi |
|---|---|---|
| **A. Telegram SDK + Liên kết 1 lần & Tự động đăng nhập (Đã chọn)** | Thêm cột `telegram_user_id` vào `user_profiles`. Lần đầu đăng nhập email/mật khẩu để liên kết; lần sau dùng `initData` qua `POST /api/auth/telegram` để tự cấp cookie phiên Supabase chuẩn. Kèm `TelegramProvider` xử lý `BackButton`, `safe-area` và tải file WebView. | Thêm 1 migration nhỏ và cần `TELEGRAM_BOT_TOKEN` trên server. Đổi lại trải nghiệm mượt trên điện thoại, giữ nguyên 100% tầng auth/phân quyền hiện có và sẵn sàng cho Giai đoạn 2. |
| **B. Bọc mỏng (Thin Wrapper), không auto-login** | Chỉ thêm `TelegramProvider` phía client và cấu hình URL vào BotFather; giữ nguyên đăng nhập email/mật khẩu. | Triển khai nhanh nhất, không đụng DB/server auth. Nhưng nhân viên hay bị đăng xuất khi WebView điện thoại xoá cookie và Giai đoạn 2 vẫn phải làm lại luồng liên kết. |
| **C. Phiên riêng bằng `initData` thay cho cookie Supabase** | Sửa `src/proxy.ts` và `getAccessContext()` để xác thực `initData` trực tiếp trên từng request/Server Action. | Không phụ thuộc cookie (có lợi trên Telegram Web iframe), nhưng can thiệp sâu vào Server Actions và luồng session hiện tại, tăng rủi ro khi nhân viên chủ yếu dùng app điện thoại. |

**Lý do chọn Phương án A:** Phù hợp nhất với đối tượng sử dụng chính là nhân viên dùng app Telegram trên điện thoại — giải quyết dứt điểm bất tiện đăng nhập lại trong WebView, giữ nguyên toàn bộ kiến trúc bảo mật/phân quyền của Siris, và chuẩn bị sẵn dữ liệu + deep-link cho thông báo ở Giai đoạn 2.

---

## 5. Thiết kế chi tiết (Phương án A)

### 5.1. Lược đồ cơ sở dữ liệu (`src/db/schema/users.ts`)
Bổ sung 3 cột nullable vào bảng `user_profiles`:
- `telegramUserId: text('telegram_user_id').unique()` — Lưu Telegram user ID dạng chuỗi số (tránh tràn số nguyên 64-bit khi serialize JSON hoặc chạy trên PGlite). Ràng buộc `UNIQUE` trong Postgres cho phép nhiều dòng `NULL` (nhân viên chưa liên kết) nhưng đảm bảo 1 Telegram ID chỉ gắn với tối đa 1 tài khoản Siris.
- `telegramUsername: text('telegram_username')` — Lưu `@username` (nếu có) để hiển thị thân thiện trong màn hình quản lý người dùng.
- `telegramLinkedAt: timestamp('telegram_linked_at', { withTimezone: true })` — Thời điểm liên kết.

Sinh migration chuẩn bằng `npm run db:generate` (không sửa tay thư mục `drizzle/`).

### 5.2. Xác thực `initData` (`src/lib/telegram/init-data.ts`)
Xây dựng module thuần kiểm chứng chuỗi `initData` gửi từ Telegram WebApp:
1. Kiểm tra `TELEGRAM_BOT_TOKEN` đã cấu hình; nếu thiếu thì trả lỗi cấu hình rõ ràng.
2. Parse query string của `initData`, tách `hash` và `auth_date`, sắp xếp các cặp `key=value` còn lại theo thứ tự bảng chữ cái nối bằng `\n` (`data_check_string`).
3. Tính `secretKey = HMAC_SHA256(key = "WebAppData", data = botToken)` và `expectedHash = HMAC_SHA256(key = secretKey, data = data_check_string)` dạng hex.
4. So sánh `hash` và `expectedHash` bằng `crypto.timingSafeEqual` (kiểm tra độ dài buffer trước khi so sánh).
5. Kiểm tra `auth_date`: từ chối nếu cũ hơn 24 giờ (`86400` giây) hoặc vượt quá tương lai > `60` giây.
6. Parse trường `user` (JSON) lấy `{ id, username, first_name, last_name }` và lấy `start_param` (nếu có). Trả về kiểu kết quả phân biệt rõ thành công / lỗi (`invalid_signature`, `expired`, `malformed`, `missing_token`).

### 5.3. Luồng tự động đăng nhập & liên kết 1 lần

#### Ngoại lệ route công khai (`src/proxy.ts`)
- Cho phép request tới `/api/auth/telegram` đi qua mà không bị `src/proxy.ts` chuyển hướng về `/login` (tương tự ngoại lệ `/login` hiện tại).

#### Endpoint tự động đăng nhập (`POST /api/auth/telegram`)
- Nhận JSON `{ initData: string }`.
- Gọi hàm xác thực `initData` → lấy `telegramUserId`, `telegramUsername`, `startParam`. Nếu không hợp lệ trả `401`.
- Gọi service của `platform` tìm `user_profiles` theo `telegramUserId`:
  - **Chưa liên kết:** Trả `200 { status: 'unlinked', telegramUser: { id, username, firstName } }`.
  - **Tài khoản bị khoá (`isActive === false`):** Trả `403 { status: 'disabled', error: 'Tài khoản đã bị khoá' }`.
  - **Hợp lệ:**
    1. Nếu `telegramUsername` thay đổi so với DB, cập nhật lại `telegramUsername`.
    2. Dùng Supabase Admin Client (`SUPABASE_SERVICE_ROLE_KEY`) gọi `auth.admin.generateLink({ type: 'magiclink', email: profile.email })` để lấy `hashed_token`.
    3. Dùng `createSupabaseServerClient()` gọi `auth.verifyOtp({ token_hash, type: 'magiclink' })` để Supabase SSR tự ghi bộ cookie phiên chuẩn vào response.
    4. Giải mã `startParam` thành đường dẫn nội bộ an toàn `redirectTo` (mặc định `'/'`).
    5. Trả `200 { status: 'authenticated', redirectTo }`.

*(Lưu ý kỹ thuật cho người triển khai: kiểm tra cấu hình `SameSite` / `Secure` của cookie Supabase trong WebView; vì Mini App luôn chạy HTTPS trên Vercel ở ngữ cảnh top-level WebView chứ không phải cross-site iframe trên điện thoại, cookie `SameSite=Lax; Secure` chuẩn của `@supabase/ssr` hoạt động bình thường. Nếu triển khai thử trên Telegram Web iframe thì cần kiểm tra thêm khả năng WebView/iframe chặn cookie).*

#### Luồng liên kết lần đầu tại `/login`
- Trên trang `/login` (`src/app/login/page.tsx` và `login-form.tsx`):
  - Nếu đang mở trong Telegram WebApp (`window.Telegram?.WebApp?.initData` có giá trị) và URL **không** có query `?logged_out=1`:
    - Hiển thị trạng thái đang kiểm tra đăng nhập Telegram; tự động gọi `POST /api/auth/telegram`.
    - Nếu nhận `authenticated` → điều hướng (`router.replace(redirectTo)`).
    - Nếu nhận `disabled` → hiện thông báo tài khoản đã bị khoá, không hiện form đăng nhập thử lại vô ích.
    - Nếu nhận `unlinked` → hiển thị `LoginForm` kèm banner thông báo tài khoản Telegram hiện tại (`@username` hoặc tên) sẽ được liên kết sau khi đăng nhập thành công.
  - `LoginForm` gắn thêm `<input type="hidden" name="telegramInitData" value={initData} />`.
  - Trong server action `login()` (`src/app/login/actions.ts`), sau khi `signInWithPassword` thành công:
    - Nếu có `telegramInitData`: xác thực lại `initData` ở server.
    - Kiểm tra trong DB (đặt trạng thái xử lý xung đột rõ ràng — *đề xuất kỹ thuật tự chốt*):
      - Nếu `telegramUserId` đã gắn với **tài khoản khác**, hoặc tài khoản Siris hiện tại đã gắn với **một Telegram ID khác** → **giữ nguyên phiên đăng nhập email vừa rồi** và điều hướng vào app kèm thông báo cảnh báo (toast/query warning) rằng chưa liên kết tự động đăng nhập được vì đang trùng liên kết, cần Admin gỡ liên kết cũ trong `/users`. Cách này bảo vệ liên kết hiện có (không tự chiếm/ghi đè) nhưng không khoá nhân viên khỏi công việc khi cần thao tác gấp.
      - Nếu chưa gắn hoặc đã gắn đúng chính cặp `(userId, telegramUserId)` này → cập nhật `telegramUserId`, `telegramUsername`, `telegramLinkedAt` vào `user_profiles` và ghi `recordAudit` (`action: 'telegram.link'`).

#### Đăng xuất & Quản trị liên kết trong `/users`
- **Đăng xuất:** Khi người dùng bấm "Đăng xuất" ở `AppShell` trong môi trường Telegram, action `logout()` điều hướng về `/login?logged_out=1` để trang `/login` không lập tức kích hoạt auto-login lại trong cùng phiên mở.
- **Quản trị (`/users`):** Trong danh sách người dùng (`src/modules/users/`), hiển thị trạng thái liên kết Telegram (`@username` / ID hoặc "Chưa liên kết"). Admin có nút **"Gỡ liên kết Telegram"** cho từng nhân viên; thao tác này xoá `telegramUserId`, `telegramUsername`, `telegramLinkedAt` về `NULL` và ghi `recordAudit` (`action: 'telegram.unlink'`).

### 5.4. Deep-link (`start_param`) sẵn cho Giai đoạn 2 (`src/lib/telegram/deep-link.ts`)
Hàm thuần `resolveTelegramStartParam(startParam?: string): string` ánh xạ tham số `startapp` từ Telegram sang route nội bộ theo **whitelist cố định** (chặn tuyệt đối open redirect hoặc path traversal):
- `inc_<uuid>` → `/incidents/<uuid>`
- `inv_<uuid>` → `/invoices/<uuid>`
- `con_<uuid>` → `/contracts/<uuid>`
- `room_<uuid>` → `/rooms/<uuid>`
- `meters` → `/meters`
- `home` hoặc giá trị không hợp lệ → `/`

**Xử lý khi đã có sẵn cookie phiên hợp lệ (*đề xuất kỹ thuật tự chốt*):**
- Khi nhân viên mở Mini App từ nút deep-link (ví dụ `?startapp=inc_<uuid>`) mà cookie Supabase vẫn còn hạn, `src/proxy.ts` sẽ cho vào thẳng app thay vì đi qua `/login` hay `POST /api/auth/telegram`.
- Vì vậy `TelegramProvider` cũng đọc `WebApp.initDataUnsafe?.start_param` khi khởi tạo (nếu đang ở `/` và chưa xử lý trong phiên WebView hiện tại — đánh dấu bằng `sessionStorage` để bấm `BackButton` không bị điều hướng lại) và gọi `resolveTelegramStartParam` để chuyển tới đúng màn hình đích.
- Với cookie phiên còn hạn trên điện thoại cá nhân của nhân viên, hệ thống tin cậy cookie Supabase hiện tại (không thêm round-trip đối chiếu lại `telegramUserId` ở mọi lần mở); khi Admin khoá nhân viên (`isActive = false`), `getAccessContext()` vẫn chặn ngay lập tức trên mọi request.

### 5.5. Giao diện & hành vi Telegram WebView

#### Nạp SDK & `TelegramProvider`
- Trong `src/app/layout.tsx`: nạp script chính thức `https://telegram.org/js/telegram-web-app.js` bằng `next/script` với `strategy="beforeInteractive"`.
- Tạo `TelegramProvider` (`src/components/telegram/telegram-provider.tsx`) bọc trong `src/components/providers.tsx`:
  - Kiểm tra `Boolean(window.Telegram?.WebApp?.initData)`. Nếu mở trên trình duyệt thường thì không can thiệp bất kỳ hành vi nào.
  - Khi ở trong Telegram:
    - Gọi `WebApp.ready()` và `WebApp.expand()`.
    - Áp biến CSS `--tg-safe-top`, `--tg-safe-bottom` từ `safeAreaInset` + `contentSafeAreaInset` (Bot API 8.0+) và lắng nghe sự kiện `safeAreaChanged` / `contentSafeAreaChanged` / `viewportChanged` để `Topbar` và phần nội dung không bị che bởi tai thỏ hoặc thanh điều hướng của Telegram.
    - Đồng bộ màu nền/header (`setHeaderColor`, `setBackgroundColor`) khớp với theme sáng hiện tại của Siris.
    - Đồng bộ nút **`BackButton`**: hiện `BackButton` khi `pathname !== '/'` hoặc khi đang có `RouteModal` mở; khi bấm `BackButton` gọi `router.back()` (tự động đóng `RouteModal` hoặc quay lại trang trước). Khi ở trang chủ `/` và không có modal thì ẩn `BackButton` để nút đóng mặc định của Telegram hoạt động bình thường.

#### Xử lý tải & xem tệp trong WebView (`src/lib/open-file.ts` & `GET /api/files/[id]`)
Hiện tại một số màn hình tải PDF/Word/hoá đơn dùng `window.location.assign('/api/files/...')`, `<a href="/api/files/...">` hoặc `target="_blank"`. Trong WebView Telegram trên iOS/Android, điều hướng trực tiếp tới endpoint trả binary có thể bị kẹt màn hình hoặc không bật hộp thoại lưu tệp.
- Mở rộng `GET /api/files/[id]`: hỗ trợ query `?format=json` (sau khi đã kiểm quyền `loadAccessContext` và phạm vi cơ sở như hiện tại) trả về JSON `{ url, fileName }`:
  - Với `STORAGE_DRIVER` là `r2` hoặc `supabase`: trả về signed URL ngắn hạn từ storage driver.
  - Với `STORAGE_DRIVER=memory` (môi trường test/dev không cấu hình storage): fallback trả `/api/files/${id}`.
- Tạo helper client `openAppFile(fileId, options?: { inline?: boolean })`:
  - Ngoài Telegram: giữ nguyên hành vi cũ (mở tab mới hoặc điều hướng tải).
  - Trong Telegram: gọi `GET /api/files/${fileId}?format=json` lấy `{ url, fileName }`; ưu tiên gọi `WebApp.downloadFile({ url, file_name: fileName })` (nếu client hỗ trợ và không phải chế độ xem nhanh) hoặc `WebApp.openLink(url)` để mở bằng trình duyệt/viewer hệ thống an toàn mà không làm kẹt Mini App.
  - Xem trước PDF inline bằng blob (`src/components/pdf-inline.tsx`, `pdf-blob-dialog.tsx`) giữ nguyên vì render trực tiếp trong DOM; bổ sung nút tải ra ngoài qua `openAppFile` khi cần lưu file.

#### Header CSP cho Telegram Web (`next.config.ts`)
- Bổ sung header `Content-Security-Policy: frame-ancestors 'self' https://web.telegram.org https://*.telegram.org;` trong `next.config.ts` để đảm bảo không bị chặn frame nếu nhân viên thỉnh thoảng mở Mini App từ Telegram Web.

### 5.6. Cấu hình BotFather & Vercel (Vận hành)
- Tạo Bot mới qua `@BotFather`, cấu hình **Menu Button** hoặc **Main Mini App** trỏ tới URL HTTPS production trên Vercel.
- Thiết lập biến môi trường `TELEGRAM_BOT_TOKEN` và đảm bảo `SUPABASE_SERVICE_ROLE_KEY` đã có trên Vercel.
- Giai đoạn 1 chưa cần cấu hình webhook Telegram.

---

## 6. Phần để lại cho người triển khai

- Chi tiết layout CSS cụ thể cho `--tg-safe-top` / `--tg-safe-bottom` trên `Topbar` và `AppShell`.
- Giao diện loading spinner/skeleton khi trang `/login` đang tự động xác thực `initData`.
- Danh sách rà soát và thay thế các điểm gọi tải file sang `openAppFile` (trong `contracts`, `invoices`, `handovers`, `tenants`, `incidents`, `import`).
- Thiết kế chi tiết các test case unit (`init-data.ts`, `deep-link.ts`) và integration (`platform` service liên kết/gỡ liên kết/auto-login với PGlite).
