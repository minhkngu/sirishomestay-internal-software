# Người dùng, vai trò, quyền theo menu: Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Mục tiêu:**
- Admin tự đặt mật khẩu cho nhân viên.
- Mỗi trang menu có quyền Dùng, kèm quyền Xoá ở trang có thao tác xoá.
- Admin là cột `is_admin` riêng.
- Có vai trò mẫu để tick sẵn quyền khi gán cho nhân viên.

**Kiến trúc:**
- Danh sách quyền, nhóm theo menu và bảng ghép Dùng → Xoá nằm ở `src/domain/access.ts`.
- Mỗi quyền Xoá là một giá trị riêng trong `user_permissions` (hướng A).
- Vai trò là bảng `roles` thuộc module `users`. Gán vai trò chỉ chép danh sách quyền sang người dùng, không giữ liên kết.
- Đổi kiểu `Permission` thì `npm run typecheck` liệt kê đủ mọi chỗ còn dùng tên quyền cũ. Các task 4–6 dựa vào đó để không sót chỗ nào.

**Tech Stack:** Next.js 16 App Router, TypeScript, Drizzle + Postgres (Supabase), Supabase Auth admin API, zod, Vitest + PGlite.

**Spec:** phần "Người dùng: admin đặt mật khẩu, quyền theo menu, quyền xoá, vai trò mẫu" trong [docs/front-end-design.md](../../front-end-design.md). Hai phần đầu của file đó (quy tắc giao diện, lỗi sau PR #60) không thuộc plan này.

## Ràng buộc chung

- **Danh sách quyền mới** (theo đúng thứ tự này):
  - Dùng: `tenants`, `contracts`, `meters`, `invoices`, `cashbook`, `assets`, `incidents`, `short_term_guests`, `housekeeping`, `short_term_cash`, `users`, `templates`, `import`, `settings`, `audit`.
  - Xoá: `tenants_delete`, `contracts_delete`, `meters_delete`, `invoices_delete`, `cashbook_delete`, `short_term_guests_delete`, `housekeeping_delete`, `short_term_cash_delete`.
- **Chuyển quyền cũ:**
  - `tenants_contracts` → `tenants` + `contracts`
  - `delete_contracts` → `contracts_delete` + `contracts`
  - `billing` → `invoices` + `cashbook`
  - `settings` → `is_admin = true` + `users`, `templates`, `import`, `settings`, `audit`
  - các quyền còn lại giữ nguyên
  - không cấp thêm quyền `*_delete` nào khác.
- **Mật khẩu:** tối thiểu 8 ký tự. Không ghi vào nhật ký, log, URL. Action không trả mật khẩu về.
- **Migration:** sửa `src/db/schema/`, rồi `npm run db:generate`. Phần chuyển dữ liệu nằm trong file sinh bằng `npx drizzle-kit generate --custom --name=chuyen-quyen-moi`. Không sửa tay các file `drizzle/` khác.
- **Quy ước repo:** chuỗi giao diện, comment, commit viết tiếng Việt, theo Conventional Commits. Service nhận `(db, ctx, input)`, input `unknown` parse bằng zod. Thêm mới mở popup.
- **Test:** viết hoặc cập nhật test trong từng task nhưng **không chạy**, trừ khi người dùng bảo. Mỗi task chỉ kiểm bằng `npm run typecheck`. Bộ test đầy đủ chạy một lần ở Task 10, lúc chuẩn bị PR. Đây là quy ước của repo (`CLAUDE.md`, mục "Quy trình làm việc với Claude"), được ưu tiên hơn bước chạy test của TDD.
- **Nhánh:** làm trên `feat/nguoi-dung-vai-tro-quyen`, không commit lên `main`.

## Review Focus

1. **Người đang dùng mất quyền sau deploy.** Ví dụ người có `billing` không vào được Thu chi. Test chuyển dữ liệu ở Task 2 phải phủ đủ từng dòng của bảng chuyển.
2. **Người có quyền `users` (không phải admin) tự nâng quyền**, bằng cách tick `settings`, `*_delete` mà chính họ không có, hoặc chọn vai trò Admin. Server phải từ chối. Test ở Task 7.
3. **Thao tác xoá chạy theo đường gián tiếp** mà không kiểm quyền Xoá:
   - xoá hàng loạt (`deleteMeterReadings`, `deleteTenants` nhiều id, `deleteRoomsBulk`);
   - gỡ phiếu "nhập nhầm" từ trang Thu chi.

   Test ở Task 6.
4. **Admin tự khoá mình qua vai trò.** Admin tự đổi vai trò của mình sang vai trò thường thì phải bị chặn giống như tự bỏ `is_admin`. Test ở Task 7.
5. **Xoá vai trò đang có người mang.** Người đó phải còn nguyên quyền và hiện "Không vai trò", không lỗi khoá ngoại. Test ở Task 7.

---

### Task 1: Danh mục quyền trong domain

**Files:**
- Modify: `src/domain/access.ts`
- Test: `tests/unit/domain/access.test.ts`, `tests/unit/architecture/constants.test.ts`

**Interfaces:**
- Produces:
  - `PERMISSIONS` (readonly, 23 giá trị theo Ràng buộc chung), `type Permission`.
  - `USE_PERMISSIONS`: 15 quyền Dùng.
  - `DELETE_PERMISSION_OF: Partial<Record<UsePermission, DeletePermission>>`.
  - `PERMISSION_GROUPS: { section: 'long_term' | 'short_term' | 'system'; label: string; items: UsePermission[] }[]`, với nhãn khối lấy giống `NAV_SECTION_LABELS`.
  - `PERMISSION_LABELS`, `PERMISSION_DESCRIPTIONS`: bao mọi giá trị.
  - `canDelete(ctx, perm: UsePermission, facilityId?): boolean`.
  - `assertCanDelete(ctx, perm: UsePermission, facilityId?): void`, cùng cách ném lỗi như `assertCan`.
  - `missingUsePermissions(perms: Permission[]): UsePermission[]`: các quyền Dùng còn thiếu cho những quyền Xoá đã có.
  - `canViewTenantIdentity` chuyển sang dùng `tenants`.

- [ ] **Step 1: Viết test** trong `access.test.ts`. Helper `ctx()` đổi thành nhận `isAdmin` riêng, không suy từ `settings` nữa. Các test:
  - `canDelete(ctx(['invoices','invoices_delete'],[A]), 'invoices', A) === true`
  - `canDelete(ctx(['invoices'],[A]), 'invoices', A) === false`
  - `canDelete(ctx([], [], true), 'invoices', A) === true` (admin)
  - `assertCanDelete` với cơ sở ngoài phạm vi ném `NotFoundError`, thiếu quyền ném `ForbiddenError`
  - `missingUsePermissions(['cashbook_delete']) ` cho ra `['cashbook']`
  - `DELETE_PERMISSION_OF.assets === undefined`, `DELETE_PERMISSION_OF.incidents === undefined`
  - mỗi quyền trong `USE_PERMISSIONS` xuất hiện đúng một lần trong `PERMISSION_GROUPS`
- [ ] **Step 2: Sửa `constants.test.ts`** nếu file đó đang kiểm danh sách quyền cũ.
- [ ] **Step 3: Cài đặt** trong `src/domain/access.ts` theo Interfaces.
- [ ] **Step 4: `npm run typecheck`.** Kết quả mong đợi: báo lỗi ở các chỗ còn dùng quyền cũ trong `src/` và `tests/`. Lưu danh sách lỗi này để dùng ở Task 4–6. Bản thân `access.ts` phải không có lỗi.
- [ ] **Step 5: Commit** `feat: danh mục quyền theo menu và quyền xoá`. Commit này chưa qua typecheck toàn repo. Ghi rõ điều đó trong thân commit, và chỉ mở PR khi đã xong Task 6.

### Task 2: Schema, migration và chuyển dữ liệu

**Files:**
- Modify: `src/db/schema/users.ts`
- Create: migration sinh tự động, và migration `--custom` tên `chuyen-quyen-moi`, cả hai trong `drizzle/`
- Modify: `tests/helpers/db.ts`
- Test: `tests/integration/permission-migration.test.ts`

**Interfaces:**
- Produces:
  - `userProfiles.isAdmin: boolean` (mặc định `false`)
  - `userProfiles.roleId: uuid | null`, tham chiếu `roles.id`, `on delete set null`
  - bảng `roles`: `id uuid pk default gen_random_uuid()`, `name text not null unique`, `permissions text[] not null default '{}'`, `isSystem boolean not null default false`, `createdAt`, `updatedAt`
  - check `user_permissions_permission_check` theo danh sách 23 quyền
  - check `roles_permissions_check`: `permissions <@ array[...]::text[]`
  - helper test `migrateUntil(db, tag: string)`: chạy các migration tới hết `tag` (dùng journal trong `drizzle/meta/_journal.json`)

- [ ] **Step 1: Viết test.** Dùng PGlite: chạy `migrateUntil` tới migration cuối trước plan này. Chèn bốn người:
  - X có `tenants_contracts`, `delete_contracts`
  - Y có `billing`
  - Z có `settings`
  - W có `meters`, `assets`

  Chạy nốt các migration còn lại, rồi kiểm:
  - X có đúng `{tenants, contracts, contracts_delete}`
  - Y có `{invoices, cashbook}`
  - Z có `isAdmin = true` và có `{users, templates, import, settings, audit}`
  - W giữ `{meters, assets}`
  - không ai có `invoices_delete`
  - bảng `roles` có đúng một dòng `name = 'Admin'`, `isSystem = true`
- [ ] **Step 2: Sửa schema** theo Interfaces, rồi `npm run db:generate`.
- [ ] **Step 3: Sinh migration custom**, `npx drizzle-kit generate --custom --name=chuyen-quyen-moi`, rồi viết SQL theo thứ tự:
  1. bỏ check cũ;
  2. chèn quyền mới (`insert … select … on conflict do nothing`);
  3. `update user_profiles set is_admin = true` cho người có `settings`;
  4. xoá `tenants_contracts`, `delete_contracts`, `billing`;
  5. thêm check mới;
  6. chèn vai trò Admin.

  Migration custom phải đứng sau migration thêm cột.
- [ ] **Step 4: `npm run typecheck`.** Không có lỗi mới ở schema.
- [ ] **Step 5: Commit** `feat: bảng vai trò, cột is_admin, chuyển quyền cũ sang quyền mới`.

### Task 3: Nạp quyền theo `is_admin`

**Files:**
- Modify: `src/modules/platform/server/session.ts`
- Test: `tests/integration/session.test.ts`

**Interfaces:**
- Produces: `loadAccessContext` trả `isAdmin: profile.isAdmin`, không còn suy từ `permissions.has('settings')`.

- [ ] **Step 1: Viết test.** Hai người dùng cần kiểm:
  - Có `settings` mà `isAdmin = false`: `ctx.isAdmin === false`.
  - Có `isAdmin = true` và không có quyền nào: `ctx.isAdmin === true`.
- [ ] **Step 2: Sửa `loadAccessContext`.**
- [ ] **Step 3: `npm run typecheck`.**
- [ ] **Step 4: Commit** `feat: quyền admin đọc từ cột is_admin`.

### Task 4: Đổi quyền Khách thuê / Hợp đồng

**Files:** mọi file mà lỗi typecheck ở Task 1 chỉ ra có `'tenants_contracts'` hoặc `'delete_contracts'`. Danh sách đã dò:
- `src/modules/leasing` (10 file)
- `src/modules/tenants` (2)
- `src/modules/platform` (2)
- `src/modules/dashboard` (2)
- `src/modules/facilities` (1)
- `src/modules/meters` (1)
- `src/app/(app)` (5, tính cả `delete_contracts`)

Test đi kèm là các file trong `tests/integration` đang dùng hai quyền này.

**Interfaces:**
- Consumes: `Permission` của Task 1.
- Quy tắc đổi:
  - Dùng `tenants` cho: khách thuê, giấy tờ tuỳ thân, `canViewTenantIdentity`, trang `/tenants`.
  - Dùng `contracts` cho: hợp đồng, phụ lục, bàn giao, thanh lý, chuyển phòng, trang `/contracts`.
  - Ở đâu đang kiểm `delete_contracts` thì đổi thành `assertCanDelete(ctx, 'contracts', …)`, hoặc `canDelete` khi chỉ cần kết quả đúng/sai.
  - Trong `src/modules/platform/server/files/service.ts`:
    - file thuộc khách thuê thì kiểm `tenants` và `tenants_delete`;
    - file thuộc hợp đồng thì kiểm `contracts` và `contracts_delete`;
    - phân biệt theo `ownerType`.

- [ ] **Step 1: Cập nhật test.** Thay các ctx dùng `['tenants_contracts']` bằng `['tenants','contracts']`, và `['delete_contracts']` bằng `['contracts','contracts_delete']`.
- [ ] **Step 2: Đổi code** theo quy tắc trên.
- [ ] **Step 3: `npm run typecheck`.** Không còn lỗi nào có `tenants_contracts` hay `delete_contracts`.
- [ ] **Step 4: Commit** `refactor: tách quyền Khách thuê và Hợp đồng`.

### Task 5: Đổi quyền Hoá đơn / Thu chi và Hệ thống

**Files:** mọi file còn lỗi typecheck có `'billing'` hoặc `'settings'`, cùng với `src/components/app-shell/nav.ts`. Test đi kèm là các file trong `tests/integration` và `tests/unit` dùng hai quyền này.

**Interfaces:**
- Quy tắc đổi `billing`:
  - Hoá đơn, phiếu thu, phí phát sinh, sổ cọc, ví khách → `invoices`.
  - Sổ thu chi (`src/modules/cashbook`), khoản chi, trang `/cashbook` → `cashbook`.
- Quy tắc đổi `settings`:
  - `src/modules/users` → `users`.
  - `src/modules/documents` (mẫu giấy tờ, mẫu hoá đơn) → `templates`.
  - `src/modules/import` → `import`.
  - Nhật ký (`/audit`) → `audit`.
  - Cơ sở, phòng, giá, loại phí, loại đồng hồ, trang `/settings` → `settings`.
  - Trong `src/modules/short-term`, chỗ nào kiểm `settings` để mở quyền quản trị thì → `ctx.isAdmin`.
- `nav.ts`: `requires` của từng mục đổi sang quyền mới. `/housekeeping` giữ `['housekeeping', 'short_term_guests']`.
- Cột `billing` trong `src/db/schema/contracts.ts` và `src/db/schema/fees.ts` là cột dữ liệu, không phải quyền. Không đổi.

- [ ] **Step 1: Cập nhật test** theo quy tắc trên. Trong `tests/unit/dashboard/reminders.test.ts` và `tests/unit/domain/access.test.ts`, ctx admin phải đặt `isAdmin: true` một cách tường minh.
- [ ] **Step 2: Đổi code.**
- [ ] **Step 3: `npm run typecheck`.** Toàn repo không còn lỗi.
- [ ] **Step 4: Commit** `refactor: tách quyền Hoá đơn, Thu chi và các trang Hệ thống`.

### Task 6: Chặn thao tác xoá bằng quyền Xoá

**Files:**
- `src/modules/tenants/server/tenants/service.ts` (`deleteTenants`)
- `src/modules/meters/server/meters/service.ts`: `deleteMeterReading` (`deleteMeterReadings` gọi lại hàm này)
- `src/modules/leasing/server/invoices/service.ts`: `deleteInvoice`, và `removePayment` khi `how.kind === 'mistake'` và `row.method !== 'wallet'`
- `src/modules/leasing/server/charges/service.ts`: `removeOneOff`, `deleteDepositEntry`
- `src/modules/cashbook/server/cashbook/service.ts`: `deleteExpense`
- `src/modules/short-term/server/stays/service.ts`: `deleteShortTermStay`, `removeShortTermGuest`. Hàm thứ hai chỉ áp nếu nó xoá hồ sơ khách. Đọc hàm trước rồi ghi lại quyết định trong comment.
- `src/modules/short-term/server/housekeeping/service.ts`: `deleteHousekeepingTask`
- `src/modules/short-term/server/cash-fund/service.ts`: `deleteCashTransaction`, `deleteGuestCredit`, `deleteGuestCreditUsage`
- UI: các nút xoá tương ứng trong `ui/` của từng module. Ẩn nút khi `canDelete` là `false`. Server truyền cờ này xuống như các cờ quyền hiện có.
- Test: `tests/integration/delete-permissions.test.ts`

**Interfaces:**
- Consumes: `assertCanDelete(ctx, perm, facilityId)` của Task 1. Gọi ngay sau lần kiểm quyền Dùng hiện có, với cùng `facilityId`.

- [ ] **Step 1: Viết test.** Với mỗi hàm trong danh sách trên:
  - ctx chỉ có quyền Dùng thì ném `ForbiddenError`, và dữ liệu vẫn còn;
  - ctx có thêm quyền Xoá thì xoá được.

  Thêm ba test riêng:
  - `deleteMeterReadings` khi thiếu quyền trả `{ deleted: 0, skipped: n }` mà không xoá gì. `ForbiddenError` phải được tính là bỏ qua.
  - `removePayment` kiểu `to_wallet` chạy được khi chỉ có `invoices`.
  - `removePayment` kiểu `mistake` cần `invoices_delete`.
- [ ] **Step 2: Thêm `assertCanDelete`** vào từng hàm. Trong `deleteMeterReadings`, thêm `ForbiddenError` vào nhóm lỗi được bỏ qua.
- [ ] **Step 3: Ẩn nút xoá** ở giao diện theo `canDelete`.
- [ ] **Step 4: `npm run typecheck`.**
- [ ] **Step 5: Commit** `feat: quyền xoá riêng cho từng trang`.

### Task 7: Service người dùng và vai trò

**Files:**
- Modify: `src/modules/users/server/users/service.ts`, `src/modules/users/server/users/schemas.ts`, `src/modules/users/server/users/queries.ts`, `src/modules/users/index.ts`
- Create: `src/modules/users/server/roles/service.ts`, `src/modules/users/server/roles/schemas.ts`
- Test: `tests/integration/users.test.ts`, `tests/integration/roles.test.ts`

**Interfaces:**
- Produces:
  - `saveUserAccess(db, ctx, userId, input: unknown)`, với input `{ fullName; facilityIds; permissions; isActive; isAdmin; roleId: string | null }`.
  - `createUserProfile(db, ctx, authUserId, input)`: thêm `isAdmin` và `roleId`.
  - `listRoles(db, ctx): { id; name; permissions: Permission[]; isSystem; userCount }[]`.
  - `createRole(db, ctx, input: unknown)` với `{ name; permissions }`.
  - `updateRole(db, ctx, id, input: unknown)`.
  - `deleteRole(db, ctx, id)`.
  - `UserRow` có thêm `isAdmin`, `roleId`, `roleName: string | null`, `roleModified: boolean`.
- Quy tắc khi lưu:
  - Đang có quyền Xoá mà thiếu quyền Dùng tương ứng thì báo `ValidationError('Có quyền Xoá thì phải có quyền Dùng: …')`, liệt kê nhãn các quyền thiếu.
  - Người lưu không phải admin thì:
    - không được đặt `isAdmin = true`;
    - không được cấp quyền mà chính họ không có;
    - không được sửa người đang là admin.

    Vi phạm thì báo `ForbiddenError`.
  - `isAdmin = true` thì xoá hết dòng `user_permissions` và `user_facilities` của người đó.
  - `SELF_LOCK`: tự bỏ `isAdmin` hoặc tự khoá tài khoản thì báo lỗi.
  - Vai trò hệ thống không sửa, không xoá được: `ValidationError`.
  - Tên vai trò trùng: `ValidationError` có `fieldErrors.name`.
  - Chọn `roleId` của vai trò Admin thì bắt buộc `isAdmin = true`.
  - `roleModified`: `roleId` khác null, vai trò đó không phải hệ thống, và tập quyền của người dùng khác tập quyền của vai trò.

- [ ] **Step 1: Viết test.**
  - Có `cashbook_delete` mà thiếu `cashbook` thì bị từ chối.
  - Người có `users` + `invoices` cấp `invoices_delete` cho người khác thì `ForbiddenError`. Cấp `invoices` thì được.
  - Người có `users` đặt `isAdmin` thì `ForbiddenError`.
  - Admin tự đổi sang vai trò thường (`isAdmin = false`) thì báo lỗi `SELF_LOCK`.
  - Tạo vai trò "Kế toán" `['invoices','cashbook']`, gán cho U. Sửa vai trò thành `['invoices']`. U vẫn còn `cashbook`, và `roleModified === true`.
  - Xoá vai trò đó: U có `roleId = null`, quyền giữ nguyên.
  - Xoá vai trò Admin thì `ValidationError`.
- [ ] **Step 2: Cài đặt** service vai trò và sửa service người dùng.
- [ ] **Step 3: `npm run typecheck`.**
- [ ] **Step 4: Commit** `feat: vai trò mẫu và kiểm chống tự nâng quyền`.

### Task 8: Admin đặt mật khẩu

**Files:**
- Modify: `src/modules/users/server/users/actions.ts`, `src/modules/users/server/users/schemas.ts`, `src/modules/users/actions.ts`
- Test: `tests/unit/users/password-schema.test.ts`

**Interfaces:**
- Produces:
  - `passwordInput = z.object({ password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự'), confirm: z.string() })`, với `refine` hai ô khớp nhau, thông báo `'Hai mật khẩu không khớp'` ở `confirm`.
  - `userInput` thêm `password` (tối thiểu 8), `isAdmin`, `roleId`.
  - `createUser(input): Promise<ActionResult<{ id: string }>>`: không trả mật khẩu.
  - `setUserPassword(id: string, input: unknown): Promise<ActionResult>` thay cho `resetUserPassword`.
  - `generatePassword(): string` đặt ở `src/modules/users/domain/password.ts`, dùng `crypto.getRandomValues`, dài 12 ký tự, chạy được ở trình duyệt.
- Lỗi Supabase:
  - Thông báo khớp `/password/i` (trừ khi đã khớp `already|registered`) thì báo `ValidationError('Mật khẩu chưa đủ mạnh theo cài đặt hệ thống', { password: … })`.
  - Lỗi khác giữ thông báo hiện có.
- Nhật ký: `summary: 'Đặt mật khẩu người dùng'`, không có `before` hay `after`.

- [ ] **Step 1: Viết test** cho `passwordInput`:
  - 7 ký tự thì lỗi với đúng thông báo trên;
  - hai ô khác nhau thì lỗi ở `confirm`;
  - 8 ký tự và khớp thì qua.

  Thêm test cho `generatePassword()`: dài 12, hai lần gọi cho kết quả khác nhau.
- [ ] **Step 2: Cài đặt** theo Interfaces. Xoá hàm `tempPassword`.
- [ ] **Step 3: `npm run typecheck`.**
- [ ] **Step 4: Commit** `feat: admin tự đặt mật khẩu cho người dùng`.

### Task 9: Giao diện trang Người dùng và Vai trò

**Files:**
- Modify:
  - `src/modules/users/ui/user-form.tsx`, `src/modules/users/ui/user-table.tsx`, `src/modules/users/ui.ts`
  - `src/app/(app)/users/page.tsx`, `src/app/(app)/users/[id]/page.tsx`, `src/app/(app)/users/new-user.tsx`
- Create:
  - `src/modules/users/ui/permission-grid.tsx`
  - `src/modules/users/ui/role-table.tsx`
  - `src/modules/users/ui/role-dialog.tsx`
  - `src/modules/users/ui/password-dialog.tsx`
  - `src/modules/users/server/roles/actions.ts` (nhớ import `@/modules/registrations` sau `'use server'`, theo quy ước repo)

**Interfaces:**
- Consumes:
  - `PERMISSION_GROUPS`, `DELETE_PERMISSION_OF`, `PERMISSION_LABELS` của Task 1
  - action vai trò, `createUser`, `setUserPassword`, `updateUser` của Task 7 và Task 8
  - `generatePassword` của Task 8
- Produces:
  - `PermissionGrid({ value: Permission[]; onChange; disabled?: boolean })`: hai cột Dùng/Xoá. Bỏ tick Dùng thì tự bỏ Xoá. Dòng không có quyền Xoá hiện "—".
- Bố cục và chữ theo phần "Giao diện" của spec:
  - Trang `/users` có tab "Người dùng" và "Vai trò". Tab nằm trong URL (`?tab=roles`).
  - Bảng người dùng có ô tìm tên/email và bộ lọc Vai trò, Trạng thái, dùng `Select`. Lọc chạy ở trình duyệt.
  - Chọn vai trò Admin thì mọi ô tick và khoá, cơ sở ghi "Tất cả cơ sở".
  - Đổi vai trò khi đã chỉnh tay thì hiện `ConfirmDialog` "Thay quyền đang chọn bằng quyền của vai trò …?".
  - Tạo xong người dùng: đóng popup, `router.refresh()`.
  - Vai trò hệ thống chỉ xem.

- [ ] **Step 1: Cài đặt** các component và trang theo Interfaces và `docs/front-end-design.md`.
- [ ] **Step 2: `npm run typecheck` và `npm run lint`.** Lint cần chạy để kiểm ranh giới module (`eslint-plugin-boundaries`).
- [ ] **Step 3: Kiểm bằng trình duyệt** (`npm run dev`, tài khoản admin seed):
  - bấm "Thêm người dùng" từ danh sách thì ra popup;
  - F5 thì ra trang đầy đủ;
  - Esc thì về đúng URL cũ;
  - chọn vai trò thì ô quyền được tick sẵn;
  - "Đặt lại mật khẩu" mở popup.
- [ ] **Step 4: Commit** `feat: trang người dùng có vai trò, bảng quyền theo menu`.

### Task 10: Seed, e2e, tài liệu, chạy toàn bộ kiểm tra

**Files:**
- Modify: `scripts/seed/users.ts`, `scripts/seed-admin.ts`, test e2e trong `tests/e2e` có dùng tài khoản demo hoặc form người dùng, `docs/architecture.md` (phần quyền)

**Interfaces:**
- Seed:
  - `admin@siris.demo`: `isAdmin: true`, không có quyền lẻ.
  - Các tài khoản còn lại đổi theo bảng chuyển trong Ràng buộc chung.
  - Thêm hai vai trò mẫu: "Kế toán" `['invoices','cashbook','meters']` và "Lễ tân ngắn hạn" `['short_term_guests','housekeeping','short_term_cash']`. Dùng `on conflict (name) do nothing` để seed chạy lại được.
- `scripts/seed-admin.ts`: đặt `isAdmin: true` thay vì chèn quyền `settings`.

- [ ] **Step 1: Sửa seed, e2e, tài liệu.**
- [ ] **Step 2: Chạy toàn bộ kiểm tra** (bước chuẩn bị PR):
  - `npm run typecheck && npm run lint && npm run format:check && npm test`. Mong đợi: tất cả qua.
  - `node scripts/e2e-preflight.mjs`, rồi `E2E_BASE_URL=<môi trường thử> npm run test:e2e`. Chỉ chạy e2e khi người dùng đưa môi trường thử.
- [ ] **Step 3: Commit** `chore: cập nhật seed, e2e, tài liệu theo quyền mới`.
