# Tái cấu trúc phân quyền kiểu Lark Base, hướng dẫn trực quan & Soi quyền Sandbox — kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuyển hệ thống quyền của Siris sang mô hình Vai trò sống (Live RBAC) + Phạm vi `Tất cả cơ sở` tường minh + Giao diện phân quyền 3 khối tự giải thích + Hướng dẫn tại chỗ cho nhân viên trên các trang/nút + Công cụ **Soi quyền (X-Ray)** trên thanh Xem thử quyền, bảo toàn 100% quyền đang chạy của mọi tài khoản sau khi chạy migration.

**Architecture:** Khai báo toàn bộ quyền từ một nguồn duy nhất `PERMISSION_CATALOG` trong `src/domain/access.ts` (chia 2 loại: 22 trang dữ liệu 4 bậc `none | view | edit | delete` và 8 công tắc quyền nghiệp vụ/phê duyệt), tự sinh các hằng số và giữ nguyên chữ ký `can`/`canView`/`canDelete` cho 142 file hiện có. Bảng mới `user_roles` nối sống nhiều-nhiều giữa người dùng và vai trò (`Quyền hiệu lực = Hợp các vai trò ∪ user_permissions`), cột mới `user_profiles.all_facilities` thay thế truy vấn đếm `count(*)` cơ sở, 2 quyền mới `hr_attendance_approve` và `hr_advance_approve` tách hẳn quyền bấm Duyệt khỏi danh sách nhận tin Telegram riêng ở `app_settings`. Bộ ghi `Soi quyền` bám vào `AccessContext.trace` (chỉ khởi tạo khi `ctx.sandbox` bật) để hiển thị mọi phép kiểm `Đạt / Bị chặn` kèm lý do tiếng Việt và nút bật thử nhanh trên `SandboxBanner`.

**Tech Stack:** Next.js 16 App Router (Server Components, Server Actions, `cookies()`), React 19, TypeScript, Tailwind v4 + shadcn/ui (`@base-ui/react`), Drizzle ORM + PostgreSQL (`npm run db:generate`), Zod, Vitest + PGlite.

**Spec:** `docs/superpowers/specs/2026-12-22-tai-cau-truc-phan-quyen-design.md`

## Global Constraints

- Toàn bộ chuỗi giao diện, mô tả quyền, hướng dẫn nút, comment và tên ca test viết bằng tiếng Việt; không cài thêm thư viện ngoài.
- Đọc `node_modules/next/dist/docs/` khi sửa Server Component / Server Action / Route Handler theo `AGENTS.md`.
- Tuân thủ tuyệt đối thứ tự tầng `MODULE_TIERS` trong `eslint.config.mjs`: `src/domain` và `src/lib` không import module; `platform` (tầng 1) không import `users` (tầng 2); `hr-attendance` (tầng 4) và `hr-payroll` (tầng 5) không import `payments` (tầng 6); `approvals` (tầng 7) chỉ gọi qua cổng công khai `index.ts` / `actions.ts` / `ui.ts`.
- Sửa schema trong `src/db/schema/users.ts` rồi sinh migration bằng `npm run db:generate`, sau đó chỉ bổ sung các câu lệnh chuyển đổi dữ liệu (`INSERT/UPDATE/DELETE`) trong file migration vừa sinh khi cần bảo toàn dữ liệu theo đúng thứ tự cột trước khi `DROP COLUMN` (kiểm bằng test integration chạy toàn bộ thư mục `drizzle/` trên PGlite).
- Mọi file `'use server'` ở `src/modules/*/server/**/actions.ts` và API `route.ts` phải `import '@/modules/registrations'` ngay đầu; cổng `src/modules/*/actions.ts` chỉ re-export, không có `'use server'`.
- Giao diện tuân thủ `docs/front-end-design.md`: không dùng `<select>` native (dùng `Select` / `OptionSelect`), nền dùng `bg-card` / `bg-muted/40` (không dùng `bg-white`, không tự thêm biến thể `dark:` lẻ), vùng chạm điện thoại tối thiểu 40–44px, hướng dẫn nút khoá không chỉ dựa vào thuộc tính `title` HTML (điện thoại không có hover).
- Theo `CLAUDE.md`: **không tự tạo nhánh, không commit, không push, không mở PR**; viết đầy đủ test ở từng task nhưng **chưa chạy test/lint/typecheck trong lúc sửa từng task** — chỉ chạy kiểm tra tổng thể ở Task 10 khi người dùng yêu cầu hoặc chuẩn bị PR. Dữ liệu test chạy trên PGlite cô lập, tuyệt đối không ghi dữ liệu thử vào DB chính.

## Review Focus

Năm tình huống dễ gây lỗi thực tế nhất được ghim thẳng vào test của từng task sở hữu:

1. **Bảo toàn quyền cho tài khoản cũ từng bị gỡ bớt quyền so với vai trò gốc (`roleModified`):** nếu tài khoản mang `role_id` của vai trò "Kế toán" nhưng trước đó admin đã bỏ bớt quyền `invoices_delete`, migration **không được** gắn vào `user_roles` sống (vì sẽ tự cấp lại `invoices_delete`), mà phải giữ nguyên danh sách quyền cũ trong `user_permissions`. Ngược lại, tài khoản khớp vai trò hoặc chỉ được *cộng thêm* quyền ngoài vai trò thì gắn `user_roles` và chỉ giữ phần quyền cộng thêm trong `user_permissions`. Kiểm bằng test migration trên PGlite ở **Task 2**.
2. **Bảo toàn đúng người duyệt Sửa chấm công & Ứng lương khi chuyển từ `app_settings`:** trường hợp `app_settings` có mảng `userIds` cụ thể → chỉ đúng những người đó nhận `hr_attendance_approve` / `hr_advance_approve`; trường hợp `app_settings` chưa cài hoặc rỗng → mọi người và vai trò đang có `hr_attendance` / `payments_approve` nhận quyền duyệt mới; Quản trị viên (`isAdmin`) luôn duyệt được dù không nằm trong danh sách nhận tin Telegram riêng. Kiểm ở **Task 2** và **Task 5**.
3. **Bản ghi có `facility_id = null` (khoản chung vs khách mất cơ sở):** người dùng chỉ được cấp 1 cơ sở có quyền `short_term_cash_delete` hoặc `purchasing_delete` **không được** xoá/sửa dòng có `facility_id = null` (đòi `allFacilities = true`); khách thuê `home_facility_id = null` chỉ Admin mới xoá được và giao diện `tenants/page.tsx` không hiện nút Xoá cho người thường. Kiểm ở **Task 1** và **Task 6**.
4. **Sửa hoặc xoá một Vai trò đang có nhiều nhân viên gắn sống:** khi admin sửa quyền của Vai trò A, lần gọi `loadAccessContext` kế tiếp của nhân viên mang Vai trò A nhận ngay tập quyền mới (vẫn giữ nguyên quyền cấp riêng của nhân viên đó); khi xoá Vai trò A, `user_roles` tự xoá theo `ON DELETE CASCADE` và hàm xoá cảnh báo rõ số thành viên đang gắn vai trò đó. Kiểm ở **Task 3** và **Task 4**.
5. **Bộ ghi `Soi quyền` không rò rỉ dữ liệu giữa 2 request song song và bằng 0 chi phí cho người dùng thật:** khi `ctx.sandbox` không có mặt, `ctx.trace` là `undefined` và không cấp phát mảng nào; khi 2 request xem thử chạy song song, bộ lưu trace tách biệt theo khoá phiên và gộp trùng khi một trang kiểm cùng 1 quyền trên hàng trăm dòng bảng. Kiểm ở **Task 9**.

## Cấu trúc file

| File | Trách nhiệm | Task |
|---|---|---|
| `src/domain/access.ts` | `PERMISSION_CATALOG` (1 nguồn duy nhất cho 22 trang + 8 quyền hành động), `allFacilities` trên `AccessContext`, `canOnRecord`/`assertCanOnRecord` khoá bẫy `null`, hook `ctx.trace?` | 1 |
| `tests/unit/domain/access.test.ts`, `tests/unit/access-all-facilities.test.ts`, `tests/unit/domain/permission-constraint.test.ts` | Kiểm catalog, mô tả từng bậc, `allFacilities`, `assertGlobalSettings`, `canOnRecord` | 1, 2 |
| `src/db/schema/users.ts`, `drizzle/0109_*.sql` | Thêm `user_profiles.all_facilities`, bảng `user_roles`, bỏ `user_profiles.role_id`, `roles.is_system` và CHECK SQL viết tay; migration chuyển đổi dữ liệu bảo toàn 100% quyền | 2 |
| `tests/integration/permission-live-rbac-migration.test.ts` (mới) | Dựng dữ liệu trước migration 0109, áp migration và đối chiếu tập quyền hiệu lực của 6 nhóm tài khoản thực tế | 2 |
| `src/modules/platform/server/load-context.ts`, `src/modules/platform/server/session.ts` | Gộp `user_roles ∪ user_permissions`, đọc `all_facilities` (bỏ `count(*)`), lưu `roleNames` & `permissionSources`, tái sử dụng cache `getRealAccessContext` | 3 |
| `src/modules/platform/server/sandbox/state.ts`, `resolve.ts` | Thêm `allFacilities?` và `roleIds?` vào `SandboxCookie`, dựng `AccessContext` xem thử khớp mô hình mới | 3 |
| `src/modules/users/server/roles/{schemas,service,actions}.ts`, `src/modules/users/server/users/{schemas,queries,service,actions}.ts` | Chỉ Admin sửa Vai trò & Người dùng; lưu `roleIds[]` + `extraPermissions[]` + `allFacilities`; trả nguồn từng quyền cho hồ sơ người dùng | 4 |
| `src/modules/hr-attendance/domain/{correction,correction-approvers}.ts`, `server/corrections/{service,notify,approval-feed}.ts`, `ui/correction-approvers.tsx` | Đổi kiểm quyền duyệt sang `can(ctx, 'hr_attendance_approve')`; danh sách ở Cài đặt chỉ còn lọc người nhận tin Telegram riêng | 5 |
| `src/modules/hr-payroll/domain/advance-approvers.ts`, `server/adjustments/{requests,notify,approval-feed}.ts`, `ui/advance-approvers.tsx` | Đổi kiểm quyền duyệt sang `can(ctx, 'hr_advance_approve')`; danh sách ở Cài đặt chỉ còn lọc người nhận tin Telegram riêng | 5 |
| `src/modules/short-term/server/{stays,cash-fund}/service.ts`, `src/modules/purchasing/server/purchases/service.ts`, `src/modules/cashbook/server/cashbook/service.ts`, `src/app/(app)/{tenants,short-term-guests,short-term-cash,cashbook,finance-cash}/page.tsx` | Vá bẫy `facilityId ?? undefined`, ẩn nút Thêm khi chỉ có quyền Xem, khớp lại quyền xoá khoản chi và mô tả trên trang | 6 |
| `src/components/read-only-banner.tsx` (mới), `src/components/action-hint.tsx` (mới) | Dải báo "Chế độ chỉ xem" và nút khoá kèm nút `?`/popover giải thích tiếng Việt cho cả điện thoại & máy tính; gắn vào các màn chính và trang Duyệt | 7 |
| `src/modules/users/ui/permission-matrix.tsx` (mới), `effective-access-card.tsx` (mới), `permission-grid.tsx`, `user-form.tsx`, `role-dialog.tsx`, `user-table.tsx`, `role-table.tsx` | Giao diện phân quyền 3 khối tự giải thích, chọn đa vai trò sống, công tắc `Tất cả cơ sở`, thẻ Tổng hợp quyền thực tế | 8 |
| `src/modules/platform/server/sandbox/xray.ts` (mới), `src/app/api/sandbox/xray/route.ts` (mới), `src/modules/users/ui/sandbox-xray-popover.tsx` (mới), `sandbox-banner.tsx` | Ghi nhận & gom nhóm các kiểm tra quyền khi Xem thử; nút `Soi quyền` trên thanh vàng kèm nút `+ Bật thử` 1 chạm | 9 |
| `docs/architecture.md` | Cập nhật tài liệu kiến trúc phản ánh Vai trò sống, `all_facilities`, 2 quyền duyệt mới và `Soi quyền` | 10 |

---

### Task 1: Catalog quyền một nguồn duy nhất, `allFacilities` và khóa bẫy `facilityId = null`

**Files:**
- Modify: `src/domain/access.ts`
- Modify: `src/modules/payments/domain/payment-request.ts` (gọi hook `traceRule` cho `canSeeRequest`, `canApprove`, `canPay`)
- Modify: `tests/unit/domain/access.test.ts`, `tests/unit/access-all-facilities.test.ts`

**Interfaces:**
- Produces in `src/domain/access.ts`:
  - `export type PageAccessLevel = 'none' | 'view' | 'edit' | 'delete'`
  - `export type PermissionSection = 'facilities_rooms' | 'long_term' | 'assets_incidents' | 'short_term' | 'hr' | 'finance' | 'system'`
  - `export type CatalogPageItem = { kind: 'page'; id: UsePermission; section: PermissionSection; label: string; viewPermission?: ViewPermission; deletePermission?: DeletePermission; viewDesc?: string; editDesc: string; deleteDesc?: string; maskNote?: string }`
  - `export type CatalogActionItem = { kind: 'action'; id: UsePermission; section: PermissionSection; label: string; description: string }`
  - `export const PERMISSION_CATALOG: readonly (CatalogPageItem | CatalogActionItem)[]`
  - Thêm `'hr_attendance_approve'` và `'hr_advance_approve'` vào `USE_PERMISSIONS` (loại `action` trong nhóm `'hr'`); bỏ `'users'` và `'cashbook_delete'` khỏi `PERMISSIONS` (giữ `'users_view'` dưới dạng trang chỉ có mức Xem với `id` hoặc mục tra cứu riêng, hoặc giữ `users_view` trong `VIEW_PERMISSIONS` để `canView(ctx, 'users')` của `listUsers`/`listRoles` chạy không đổi: khai báo mục `users` chỉ cho phép bậc `'none' | 'view'` trên UI cho người thường, còn `can(ctx, 'users')` chỉ `ctx.isAdmin` mới đạt!).
    > **Chốt chữ ký tương thích ngược:** Giữ `'users'` không nằm trong `PERMISSIONS` của người thường bằng cách trên `CatalogPageItem` thêm `maxLevel?: 'view' | 'edit' | 'delete'`; với `users`, `maxLevel: 'view'` (chỉ cấp được `users_view`), các service sửa user/role kiểm `if (!ctx.isAdmin) throw new ForbiddenError()`. Bỏ hẳn `'cashbook_delete'` khỏi `DELETE_PERMISSIONS` và `DELETE_PERMISSION_OF`.
  - Cập nhật `AccessContext`:
    - Thêm `allFacilities?: boolean` (mặc định `false`; `true` khi `isAdmin` hoặc `user_profiles.all_facilities = true`).
    - Bỏ sự phụ thuộc vào `facilityCount` trong `seesAllFacilities(ctx)` → `return Boolean(ctx.isAdmin || ctx.allFacilities)` và `facilityScope(ctx)` → `return ctx.isAdmin || ctx.allFacilities ? 'all' : [...ctx.facilityIds]` (nhờ vậy `assertGlobalSettings(ctx)` tự động khớp với `seesAllFacilities(ctx)`!).
    - Thêm `permissionSources?: ReadonlyMap<Permission, string[]>` (danh sách tên vai trò cấp quyền đó, hoặc `['Cấp riêng']`) và `trace?: (entry: AccessTraceEntry) => void`.
  - `export type AccessTraceEntry = { key: string; label: string; allowed: boolean; reason: string; facilityId?: string | null; quickGrant?: { permission?: Permission; facilityId?: string; allFacilities?: boolean } }`
  - `export function traceAccess(ctx: AccessContext, entry: AccessTraceEntry): boolean` (gọi `ctx.trace?.(entry)` nếu có, trả `entry.allowed`).
  - Hàm kiểm bản ghi có `facilityId: string | null`:
    - `export type NullFacilityPolicy = 'all_facilities' | 'admin_only'`
    - `export function canOnRecord(ctx: AccessContext, perm: Permission, facilityId: string | null, nullPolicy: NullFacilityPolicy): boolean`
    - `export function canViewOnRecord(ctx: AccessContext, perm: UsePermission, facilityId: string | null, nullPolicy: NullFacilityPolicy): boolean`
    - `export function canDeleteOnRecord(ctx: AccessContext, perm: UsePermission, facilityId: string | null, nullPolicy: NullFacilityPolicy): boolean`
    - `export function assertCanOnRecord(ctx: AccessContext, perm: Permission, facilityId: string | null, nullPolicy: NullFacilityPolicy): void`
    - `export function assertCanDeleteOnRecord(ctx: AccessContext, perm: UsePermission, facilityId: string | null, nullPolicy: NullFacilityPolicy): void`
  - Hàm chuyển đổi cho UI ma trận 4 bậc:
    - `export function pageLevelOf(perms: ReadonlySet<Permission> | readonly Permission[], pageId: UsePermission): PageAccessLevel`
    - `export function applyPageLevel(perms: readonly Permission[], pageId: UsePermission, level: PageAccessLevel): Permission[]`

- [ ] **Bước 1: Cập nhật unit test trong `tests/unit/domain/access.test.ts` và `tests/unit/access-all-facilities.test.ts`**
  - Kiểm mọi mục trong `PERMISSION_CATALOG` đều có nhãn và mô tả tiếng Việt rõ ràng; các trang có che dữ liệu (`tenants`, `hr`, `payments`, `contacts`, `hr_schedule`) đều có `maskNote`.
  - Kiểm `hr_attendance_approve` và `hr_advance_approve` có mặt trong `PERMISSIONS` với loại `'action'`; `'cashbook_delete'` không còn trong `PERMISSIONS`.
  - Kiểm `seesAllFacilities(ctx)` và `facilityScope(ctx) === 'all'` đều trả `true` khi `ctx.allFacilities === true` (kể cả khi `facilityIds` rỗng) và `assertGlobalSettings` cho qua khi có `settings` + `allFacilities: true`, chặn `ForbiddenError` khi `allFacilities: false`.
  - Kiểm `canOnRecord` / `assertCanDeleteOnRecord`: khi `facilityId = null`, với `'all_facilities'` thì user chỉ có 1 cơ sở bị ném `NotFoundError`, user có `allFacilities: true` + quyền tương ứng thì qua; với `'admin_only'` thì chỉ `isAdmin` qua.
  - Kiểm `pageLevelOf` & `applyPageLevel`: đổi qua lại giữa `'none'`, `'view'`, `'edit'`, `'delete'` luôn sinh tập quyền chuẩn (chọn `'edit'` tự bỏ `*_view` và `*_delete`; chọn `'delete'` tự gồm cả quyền Sửa và `*_delete`).
  - Kiểm `ctx.trace`: khi gắn `trace` giả lập, gọi `can(ctx, 'tenants', 'fac-b')` thất bại đẩy đúng `AccessTraceEntry` có `allowed: false` và lý do tiếng Việt phân biệt rõ "ngoài phạm vi cơ sở" vs "chưa cấp quyền".

- [ ] **Bước 2: Triển khai `PERMISSION_CATALOG`, `allFacilities`, `canOnRecord*`, `pageLevelOf`/`applyPageLevel` và `traceAccess` trong `src/domain/access.ts`**
  - Giữ đầy đủ các hằng xuất công khai (`USE_PERMISSIONS`, `VIEW_PERMISSIONS`, `DELETE_PERMISSIONS`, `PERMISSIONS`, `PERMISSION_GROUPS`, `PERMISSION_LABELS`, `PERMISSION_DESCRIPTIONS`, `VIEW_PERMISSION_OF`, `DELETE_PERMISSION_OF`) được dựng tự động từ `PERMISSION_CATALOG`.
  - Trong `inScope(ctx, facilityId)`: trả `true` khi `ctx.isAdmin || ctx.allFacilities || (facilityId !== NO_FACILITY && ctx.facilityIds.has(facilityId))` (riêng `NO_FACILITY` vẫn chỉ `ctx.isAdmin` mới thấy!).
  - Trong `src/modules/payments/domain/payment-request.ts`, gắn `traceAccess` vào `canSeeRequest`, `canApprove`, `canPay` chỉ khi `ctx.trace` khác `undefined` để ghi rõ lý do chặn (`Phiếu nội bộ`, `Không tự duyệt phiếu mình lập`, `Ngoài phạm vi cơ sở`).

---

### Task 2: Schema `user_roles`, `all_facilities` và Migration bảo toàn 100% quyền đang chạy

**Files:**
- Modify: `src/db/schema/users.ts`
- Create: `drizzle/0109_vai_tro_song_va_tat_ca_co_so.sql` (sinh bằng `npm run db:generate` rồi gắn khối SQL chuyển đổi dữ liệu trước các lệnh `DROP`)
- Modify: `tests/unit/domain/permission-constraint.test.ts`
- Modify: `tests/integration/permission-migration.test.ts`
- Create: `tests/integration/permission-live-rbac-migration.test.ts`

**Interfaces:**
- Produces in `src/db/schema/users.ts` (tái xuất qua `src/db/schema/index.ts` / `src/db/index.ts`):
  - `userProfiles`: thêm `allFacilities: boolean('all_facilities').notNull().default(false)`, bỏ `roleId`.
  - `roles`: bỏ `isSystem` và bỏ `check('roles_permissions_check', ...)`.
  - `userRoles`: bảng `user_roles` gồm `userId` (`FK user_profiles.id ON DELETE CASCADE`), `roleId` (`FK roles.id ON DELETE CASCADE`), `primaryKey({ columns: [t.userId, t.roleId] })`, `index('user_roles_role_id_idx').on(t.roleId)`, `.enableRLS()`.
  - `userPermissions`: bỏ `check('user_permissions_permission_check', ...)`.

- [ ] **Bước 1: Sửa `src/db/schema/users.ts` (và export `userRoles` nếu `src/db/schema/index.ts` liệt kê tường minh) rồi chạy `npm run db:generate -- --name=vai_tro_song_va_tat_ca_co_so`**
  - Trong file SQL `drizzle/0109_*.sql` vừa được Drizzle sinh ra, đặt các lệnh chuyển đổi dữ liệu **ngay sau khi tạo `user_roles` và cột `all_facilities`, trước khi xoá cột `role_id` và `is_system`**:
    1. Đồng bộ `is_admin = true` cho mọi `user_profiles` có `role_id` trỏ tới `roles.is_system = true`; dọn `user_permissions` và `user_facilities` của admin.
    2. Đặt `all_facilities = true` cho tài khoản thường đang có đủ mọi cơ sở `facilities.is_active = true` (khi hệ thống có `>= 1` cơ sở active).
    3. Quy đổi quyền cũ trong cả `roles.permissions` và `user_permissions`: bỏ `'cashbook_delete'`; đổi `'users'` thành `'users_view'` (tránh trùng dòng bằng `ON CONFLICT DO NOTHING` trước khi xoá `'users'`).
    4. Cấp `'hr_attendance_approve'` từ `app_settings` (`key = 'attendanceCorrectionApprovers'`): nếu `jsonb_typeof(value->'userIds') = 'array'` và `jsonb_array_length(value->'userIds') > 0` thì insert `(user_id, 'hr_attendance_approve')` cho các `userIds` đang tồn tại trong `user_profiles` (`is_admin = false`); ngược lại thêm `'hr_attendance_approve'` cho mọi `roles` và `user_permissions` đang có `'hr_attendance'`.
    5. Cấp `'hr_advance_approve'` từ `app_settings` (`key = 'salaryAdvanceApprovers'`): tương tự, nếu có `userIds` khác rỗng thì cấp cho danh sách đó; ngược lại cấp cho mọi `roles` và `user_permissions` đang có `'payments_approve'`.
    6. Chuyển `user_profiles.role_id` (với `roles.is_system = false`) sang `user_roles`: chỉ chèn `(u.id, u.role_id)` khi mọi phần tử của `r.permissions` đều nằm trong tập `user_permissions` của `u.id`; với các cặp đã chèn vào `user_roles`, xoá khỏi `user_permissions` những quyền đã nằm trong `r.permissions` (chỉ giữ lại quyền cộng thêm riêng).
    7. Xoá dòng `DELETE FROM roles WHERE is_system = true`, rồi chạy các lệnh `DROP CONSTRAINT` và `DROP COLUMN` do Drizzle sinh.

- [ ] **Bước 2: Cập nhật `tests/unit/domain/permission-constraint.test.ts` và viết `tests/integration/permission-live-rbac-migration.test.ts`**
  - Cập nhật `permission-constraint.test.ts` thành kiểm kiến trúc mới: bảng `user_roles` có bật `.enableRLS()`, không còn hằng SQL viết tay `allowedPermissions` trong `src/db/schema/users.ts`, và mọi mã quyền trong `PERMISSION_CATALOG` là `snake_case` duy nhất không trùng.
  - Trong `tests/integration/permission-live-rbac-migration.test.ts`, kiểm đủ 6 trường hợp:
    1. Tài khoản gắn vai trò hệ thống Admin cũ → `is_admin = true`, không còn dòng vai trò hệ thống.
    2. Tài khoản khớp y hệt vai trò "Kế toán" → có 1 dòng `user_roles`, `user_permissions` rỗng, quyền hiệu lực sau khi gộp khớp 100%.
    3. Tài khoản mang vai trò "Lễ tân" + được tick thêm `incidents` → có dòng `user_roles` ("Lễ tân") và `user_permissions` chỉ còn đúng `['incidents']`.
    4. Tài khoản mang vai trò "Kế toán" nhưng từng bị gỡ bớt `invoices_delete` → **không** nằm trong `user_roles`, toàn bộ quyền thực tế vẫn giữ nguyên trong `user_permissions` (không tự phục hồi `invoices_delete`).
    5. Tài khoản được tích đủ tất cả cơ sở `is_active = true` (dù DB có thêm 1 cơ sở `is_active = false`) → nhận `all_facilities = true`; tài khoản chỉ có 1/2 cơ sở active → `all_facilities = false`.
    6. Chuyển `attendanceCorrectionApprovers` (có danh sách chọn cụ thể) và `salaryAdvanceApprovers` (chưa cấu hình) sang đúng `hr_attendance_approve` và `hr_advance_approve`.

---

### Task 3: Nạp `AccessContext` theo Vai trò sống, tối ưu cache Session & cập nhật `SandboxCookie`

**Files:**
- Modify: `src/modules/platform/server/load-context.ts`
- Modify: `src/modules/platform/server/session.ts`
- Modify: `src/modules/platform/server/sandbox/state.ts`
- Modify: `src/modules/platform/server/sandbox/resolve.ts`
- Modify: `src/modules/users/server/sandbox/{schemas,service}.ts`
- Modify: `tests/unit/sandbox-state.test.ts`, `tests/integration/sandbox-resolve.test.ts`

**Interfaces:**
- Produces in `load-context.ts`:
  - `loadAccessContext(db: DB, userId: string): Promise<AccessContext | null>`: chạy song song 4 truy vấn nhẹ theo `userId` (`userProfiles`, `userPermissions`, `userFacilities`, `userRoles JOIN roles`) — **xoá bỏ** câu truy vấn `count(*)` bảng `facilities`.
  - Hợp quyền `role.permissions` của mọi vai trò gắn trong `user_roles` với `user_permissions`; điền `allFacilities: profile.isAdmin || profile.allFacilities`; điền `permissionSources: Map<Permission, string[]>` (ghi tên các vai trò cấp quyền đó và `'Cấp riêng'` nếu có trong `user_permissions`).
- Produces in `session.ts`:
  - Tách hàm nội bộ `loadAuthenticatedRealContext = cache(async (): Promise<AccessContext | null> => ...)` để cả `getRealAccessContext()` và `getSandboxContext()` **dùng chung kết quả cache trong cùng 1 request**, không gọi lại Supabase và DB lần thứ hai khi `AppLayout` dựng `SandboxBanner`.
- Produces in `sandbox/state.ts` & `users/server/sandbox/schemas.ts`:
  - `SandboxCookie` hỗ trợ thêm `allFacilities?: boolean` (tương thích ngược với cookie `v: 1` đang có chưa chứa trường này).

- [ ] **Bước 1: Cập nhật test `tests/unit/sandbox-state.test.ts` và `tests/integration/sandbox-resolve.test.ts`**
  - Kiểm `loadAccessContext` tự phản ánh quyền mới ngay sau khi `UPDATE roles SET permissions = ...` cho tài khoản gắn `user_roles`, và giữ nguyên quyền cấp riêng ở `user_permissions`.
  - Kiểm `buildSandboxContext` nhận chỉnh tạm `allFacilities: true/false` độc lập với `facilityIds`.

- [ ] **Bước 2: Cài đặt `load-context.ts`, `session.ts`, `sandbox/state.ts`, `sandbox/resolve.ts` và `users/server/sandbox/{schemas,service}.ts`**

---

### Task 4: Service Quản lý Vai trò sống & Người dùng đa vai trò (`src/modules/users/server/`)

**Files:**
- Modify: `src/modules/users/server/roles/{schemas,service,actions}.ts`
- Modify: `src/modules/users/server/users/{schemas,queries,service,actions}.ts`
- Modify: `src/modules/users/index.ts`
- Modify: `tests/integration/roles.test.ts`, `tests/integration/users.test.ts`

**Interfaces:**
- Produces in `roles/service.ts`:
  - `export type RoleRow = { id: string; name: string; permissions: Permission[]; userCount: number }` (bỏ `isSystem`).
  - `listRoles(db, ctx)`: kiểm `assertCanView(ctx, 'users')`; đếm `userCount` từ bảng `userRoles`.
  - `createRole`, `updateRole`, `deleteRole`: kiểm `if (!ctx.isAdmin) throw new ForbiddenError()` (xoá `assertCanGrant` cho người thường); chuẩn hoá mảng quyền để nếu có `<id>_delete` thì luôn có `<id>`, nếu có `<id>` thì bỏ `<id>_view` thừa.
- Produces in `users/schemas.ts`, `users/queries.ts`, `users/service.ts`:
  - `userAccessInput`: `{ fullName: string; isActive: boolean; isAdmin: boolean; allFacilities: boolean; facilityIds: string[]; roleIds: string[]; extraPermissions: Permission[] }` (vẫn chấp nhận `permissions?: Permission[]` nếu có caller cũ bằng cách trừ đi quyền đã nằm trong các `roleIds` được chọn, để tương thích mượt).
  - `export type UserRow = { id: string; email: string; fullName: string; isActive: boolean; isAdmin: boolean; allFacilities: boolean; telegramUserId: string | null; telegramUsername: string | null; telegramLinkedAt: Date | null; facilityIds: string[]; facilityNames: string[]; roleIds: string[]; roleNames: string[]; extraPermissions: Permission[]; effectivePermissions: Permission[]; linkedEmployeeName: string | null }`
  - Khi `isAdmin = true`: lưu `allFacilities = false`, xoá sạch dòng của user đó trong `userRoles`, `userFacilities`, `userPermissions`.
  - Khi `allFacilities = true` (và không phải admin): vẫn có thể để `userFacilities` rỗng để DB sạch, `effective` là tất cả cơ sở.

- [ ] **Bước 1: Cập nhật `tests/integration/roles.test.ts` và `tests/integration/users.test.ts`**
  - Kiểm người dùng chỉ có `users_view` gọi được `listUsers` và `listRoles`, nhưng gọi `createRole` / `updateRole` / `deleteRole` / `saveUserAccess` bị `ForbiddenError`.
  - Kiểm gán 2 vai trò sống + 1 quyền riêng cho một user: `listUsers` trả đúng `roleNames`, `extraPermissions` (chỉ phần vượt ngoài 2 vai trò), `effectivePermissions` (hợp của cả ba), và `linkedEmployeeName` (JOIN nhẹ từ `hr_employees.user_id`).
  - Kiểm sửa Vai trò 1 → `effectivePermissions` của user đổi theo ngay mà không cần gọi `saveUserAccess`.
  - Kiểm chặn tự hạ quyền `isAdmin` hoặc tự khoá chính mình (`SELF_LOCK`).

- [ ] **Bước 2: Cài đặt `roles/{schemas,service}.ts` và `users/{schemas,queries,service}.ts`**

---

### Task 5: Tách "Quyền bấm Duyệt" khỏi "Người nhận tin Telegram riêng" cho Sửa chấm công & Ứng lương

**Files:**
- Modify: `src/modules/hr-attendance/domain/correction.ts`, `src/modules/hr-attendance/domain/correction-approvers.ts`
- Modify: `src/modules/hr-attendance/server/corrections/{service,notify,approval-feed}.ts`
- Modify: `src/modules/hr-attendance/ui/correction-approvers.tsx`
- Modify: `src/modules/hr-payroll/domain/advance-approvers.ts`
- Modify: `src/modules/hr-payroll/server/adjustments/{requests,notify,approval-feed,telegram-actions}.ts`
- Modify: `src/modules/hr-payroll/ui/advance-approvers.tsx`
- Modify: `src/modules/payments/server/settings/service.ts` (đọc quyền hiệu lực từ cả `user_roles` và `user_permissions` thay vì chỉ đọc `user_permissions` thô!)
- Modify: `tests/integration/approvals.test.ts`, `tests/integration/hr-advance-request.test.ts`, `tests/integration/hr-advance-request-telegram.test.ts`, `tests/unit/advance-request-domain.test.ts`

**Interfaces:**
- Produces:
  - `canDecideCorrection(ctx: AccessContext, request: { requestedBy: string }): boolean` → `can(ctx, 'hr_attendance_approve') && (ctx.isAdmin || request.requestedBy !== ctx.userId)` (không còn nhận tham số `approverIds` để chặn quyền duyệt trên web/Telegram!).
  - `canDecideAdvance(ctx: AccessContext, request: { createdBy: string }): boolean` → `can(ctx, 'hr_advance_approve') && (ctx.isAdmin || request.createdBy !== ctx.userId)` (không còn nhận `approverIds`!).
  - Trong `notify.ts` của cả 2 module: danh sách lưu trong `app_settings` (`attendanceCorrectionApprovers`, `salaryAdvanceApprovers`) nay chỉ đóng vai trò **bộ lọc người nhận tin nhắn Telegram riêng**:
    - Ứng viên hợp lệ là những tài khoản `isActive = true`, đã liên kết Telegram, và có quyền duyệt tương ứng (`hr_attendance_approve` / `hr_advance_approve` qua vai trò hoặc quyền riêng, hoặc `isAdmin`).
    - Nếu danh sách chọn khác rỗng → chỉ gửi DM Telegram cho những người được tích trong danh sách (trừ người tự gửi đơn); nếu chưa chọn ai → gửi cho mọi ứng viên có quyền duyệt (trừ người tự gửi đơn).
  - Giao diện `CorrectionApprovers` và `AdvanceApprovers` trong `/settings` cập nhật tiêu đề và mô tả rõ ràng: **"Người nhận tin Telegram riêng khi có yêu cầu mới"** kèm chú thích *"Quyền bấm Duyệt được cấp ở mục Người dùng / Vai trò. Tại đây bạn chọn những ai trong nhóm người duyệt sẽ nhận tin nhắn riêng từ Bot Telegram."*
  - Trong `src/modules/payments/server/settings/service.ts`: dùng hàm hợp quyền `user_roles ∪ user_permissions` để trang `Cài đặt → Duyệt chi` hiển thị đúng những người có `payments_approve` / `payments_pay` từ Vai trò sống.

- [ ] **Bước 1: Cập nhật các test liên quan (`advance-request-domain.test.ts`, `hr-advance-request.test.ts`, `hr-advance-request-telegram.test.ts`, `approvals.test.ts`)**
  - Kiểm người chỉ có `hr_attendance` (sửa bảng công) nhưng không có `hr_attendance_approve` thì xem được bảng công nhưng không duyệt được yêu cầu sửa công; người có `hr_attendance_approve` (kể cả không có `hr_attendance`) duyệt được trên `/approvals` và Telegram.
  - Kiểm tương tự cho `hr_advance_approve` (tách khỏi `payments_approve`).
  - Kiểm Admin luôn duyệt được trên web & Telegram ngay cả khi danh sách nhận tin riêng chỉ chọn 1 nhân sự khác.

- [ ] **Bước 2: Cập nhật domain, service, notify, approval-feed và 2 component cài đặt Telegram**

---

### Task 6: Vá toàn bộ bẫy `facilityId = null`, quyền xoá khoản chi & các nút Thêm bị lộ khi chỉ có quyền Xem

**Files:**
- Modify: `src/modules/short-term/server/stays/service.ts`
- Modify: `src/modules/short-term/server/cash-fund/{service,guest-credits,asset-purchase}.ts`
- Modify: `src/modules/purchasing/server/purchases/service.ts`
- Modify: `src/modules/cashbook/server/cashbook/service.ts`
- Modify: `src/app/(app)/tenants/page.tsx`
- Modify: `src/app/(app)/short-term-guests/page.tsx`, `src/app/(app)/short-term-guests/[id]/stay-detail-content.tsx`
- Modify: `src/app/(app)/short-term-cash/page.tsx`
- Modify: `src/app/(app)/cashbook/page.tsx`
- Modify: `src/app/(app)/finance-cash/page.tsx`
- Test: `tests/integration/null-facility-permissions.test.ts` (mới)

**Interfaces:**
- Không đổi chữ ký public của các service; thay toàn bộ các chỗ `assertCan*(ctx, perm, row.facilityId ?? undefined)` và `canDelete(ctx, perm, row.facilityId ?? undefined)` bằng `assertCanOnRecord` / `assertCanDeleteOnRecord` / `canDeleteOnRecord` từ Task 1:
  - `short-term` (`stays`, `cash-fund`, `guest-credits`, `asset-purchase`) và `purchasing`: dùng `nullPolicy = 'all_facilities'`.
  - `tenants`: dùng `nullPolicy = 'admin_only'` (`canDeleteGlobal={ctx.isAdmin}` ở `tenants/page.tsx`; nút **Thêm khách** chỉ render khi `can(ctx, 'tenants')`).
  - `short-term-guests/page.tsx`: nút **Thêm khách ngắn hạn** chỉ render khi `can(ctx, 'short_term_guests')`; `deletableIds` lọc bằng `canDeleteOnRecord(ctx, 'short_term_guests', s.facilityId, 'all_facilities')`.
  - `short-term-cash/page.tsx`: `canDeleteGlobal={seesAllFacilities(ctx) && canDelete(ctx, 'short_term_cash')}`.
  - `cashbook/server/cashbook/service.ts`: `deleteExpense` và `removeRequestExpenses` (khi `!skipPermission`) đổi từ `assertCanDelete(ctx, 'cashbook', ...)` (đã bỏ `cashbook_delete`) sang kiểm `assertCanOnRecord(ctx, 'payments_pay', row.facilityId, 'all_facilities')`.
  - `finance-cash/page.tsx`: thay `assertCanView(ctx, 'payments_pay')` bằng `assertCan(ctx, 'payments_pay')` cho đúng bản chất công tắc hành động.

- [ ] **Bước 1: Viết `tests/integration/null-facility-permissions.test.ts`**
  - Kiểm tài khoản chỉ được gán Cơ sở A có `short_term_cash` + `short_term_cash_delete` và `purchasing` + `purchasing_delete`: xoá được khoản của Cơ sở A, nhưng gọi xoá khoản `facility_id = null` (khoản chung) bị ném `NotFoundError`; khi bật `allFacilities: true` thì xoá được.

- [ ] **Bước 2: Cập nhật các service và `page.tsx` nêu trên**

---

### Task 7: Hệ thống Hướng dẫn trực tiếp trên trang & nút cho Nhân viên (`ReadOnlyBanner` & `ActionHint`)

**Files:**
- Create: `src/components/read-only-banner.tsx`
- Create: `src/components/action-hint.tsx`
- Modify: `src/modules/approvals/ui/{approval-list,approval-actions}.tsx`, `src/modules/approvals/server/service.ts` (hoặc các `approval-feed.ts` trả thêm `disabledReason?: string` cho đơn chờ mà người xem không bấm Duyệt được, ví dụ *"Đơn do chính bạn gửi — cần người duyệt khác xử lý"*)
- Modify: các trang danh sách có mức `Chỉ xem` (`src/app/(app)/{facilities,rooms,tenants,contracts,meters,invoices,cashbook,assets,catalog,purchasing,incidents,contacts,maintenance,short-term-guests,housekeeping,short-term-cash,users,templates,settings}/page.tsx` và các trang `/hr/**`)
- Test: `tests/unit/ui-guidance.test.ts` (mới — kiểm helper sinh thông điệp `readOnlyMessageOf` và `disabledReason` của trang Duyệt)

**Interfaces:**
- Produces in `src/components/read-only-banner.tsx`:
  - `export function readOnlyMessageOf(ctx: AccessContext, pagePermission: UsePermission): string | null`: trả `null` nếu `can(ctx, pagePermission)` là `true` hoặc `!canView(ctx, pagePermission)`; nếu chỉ có quyền Xem thì trả chuỗi hướng dẫn tiếng Việt lấy từ `PERMISSION_CATALOG` (gồm cả `maskNote` nếu trang đó có che CCCD / Số TK / giờ công).
  - `export function ReadOnlyBanner({ ctx, permission }: { ctx: AccessContext; permission: UsePermission })`: server/client-compatible component render dải thông báo gọn dưới `PageHeader` khi `readOnlyMessageOf` khác `null`.
- Produces in `src/components/action-hint.tsx`:
  - `'use client'` component `export function ActionHint({ reason, children }: { reason?: string | null; children: React.ReactNode })`:
    - Khi `!reason`: trả nguyên `children`.
    - Khi có `reason`: bọc cụm nút kèm nút biểu tượng nhỏ `?` (`Popover` của `src/components/ui/popover.tsx`, bấm mở được trên cả điện thoại lẫn máy tính, vùng chạm chuẩn) hiển thị câu hướng dẫn tiếng Việt vì sao thao tác đang khoá và cần làm gì để mở.

- [ ] **Bước 1: Viết `tests/unit/ui-guidance.test.ts`**
  - Kiểm `readOnlyMessageOf`: với `tenants_view` trả thông điệp có nhắc CCCD/Passport được ẩn bảo mật và cần quyền `Sửa Khách thuê`; với `tenants` (có quyền Sửa) hoặc `isAdmin` trả `null`.
  - Kiểm `approval-feed` của 3 loại đơn: khi người duyệt đang xem chính đơn do mình gửi ở trạng thái chờ duyệt, `action` là `null` và `blockedReason` là `'Đơn do chính bạn gửi — cần người duyệt khác xử lý'`.

- [ ] **Bước 2: Tạo `ReadOnlyBanner`, `ActionHint` và gắn vào trang Duyệt + các trang danh sách có chế độ `Chỉ xem`**

---

### Task 8: Giao diện Phân quyền 3 Khối kiểu Lark Base & Thẻ Tổng hợp quyền thực tế

**Files:**
- Create: `src/modules/users/ui/permission-matrix.tsx`
- Create: `src/modules/users/ui/effective-access-card.tsx`
- Modify: `src/modules/users/ui/user-form.tsx`
- Modify: `src/modules/users/ui/role-dialog.tsx`
- Modify: `src/modules/users/ui/user-table.tsx`
- Modify: `src/modules/users/ui/role-table.tsx`
- Modify: `src/modules/users/ui/permission-grid.tsx` (chuyển thành wrapper mỏng gọi `PermissionMatrix` hoặc thay thế hoàn toàn nếu không còn nơi nào khác import trực tiếp)
- Modify: `src/app/(app)/users/page.tsx`, `src/app/(app)/users/[id]/page.tsx`, `src/app/(app)/users/new-user.tsx`

**Interfaces:**
- Produces in `permission-matrix.tsx`:
  - `export function PermissionMatrix({ rolePermissions, extraPermissions, onExtraChange, rolesMap, disabled, readOnly }: ...)`:
    - Chế độ sửa Vai trò (`rolePermissions` rỗng, chỉnh trực tiếp danh sách quyền của vai trò) **và** chế độ sửa Người dùng (hiển thị quyền thừa kế từ các vai trò đang chọn kèm badge `Từ vai trò: ...`, cho phép nâng bậc hoặc bật thêm công tắc thành `Cấp riêng`).
    - Chia rõ **2 khu vực có tiêu đề & mô tả hướng dẫn**:
      1. **Quyền trên các trang dữ liệu** (22 trang gom theo nhóm, mỗi dòng là thanh chọn bậc `Không` · `Chỉ xem` · `Sửa` · `Sửa & Xoá`, hiển thị trực tiếp câu mô tả của bậc đang chọn + cảnh báo dữ liệu che `maskNote` ngay dưới tên trang).
      2. **Quyền nghiệp vụ & Phê duyệt** (8 thẻ công tắc cho `Duyệt đề nghị chi`, `Chi tiền & Quỹ kế toán`, `Tài chính nội bộ`, `Duyệt ứng lương`, `Duyệt sửa chấm công`, `Giao việc`, `Nhập dữ liệu Excel`, `Nhật ký toàn hệ thống`, mỗi thẻ hiện sẵn mô tả đầy đủ).
    - Thanh công cụ phía trên: tìm nhanh theo tên trang/nhóm, lọc `Chỉ hiện mục đã cấp`, bộ đếm rõ ràng `N trang · M quyền nghiệp vụ`.
- Produces in `effective-access-card.tsx`:
  - `export function EffectiveAccessCard(...)`: thẻ tóm tắt 4 dòng ngôn ngữ tự nhiên (Phạm vi cơ sở · Trang sửa/xoá · Trang chỉ xem · Phê duyệt & Liên kết Telegram/Nhân sự).
- Updates in `user-form.tsx` & `user-table.tsx`:
  - Công tắc `Quản trị viên toàn hệ thống` rõ ràng.
  - Chọn nhiều Vai trò bằng danh sách chip bật/tắt (thay cho dropdown 1 vai trò copy quyền, xoá hẳn hộp thoại *"Các quyền bạn đã chỉnh tay sẽ mất"*).
  - Khối **Phạm vi cơ sở** có 2 chế độ tường minh: **`Tất cả cơ sở (gồm khoản Chung & cơ sở mở mới)`** (`allFacilities`) và **`Chọn từng cơ sở`**.
  - Bảng `user-table.tsx` hiện các chip vai trò đang gắn + badge `+N quyền riêng` (nếu có) và chip `Tất cả cơ sở` hoặc danh sách toà.

- [ ] **Bước 1: Xây dựng `PermissionMatrix` và `EffectiveAccessCard`** tuân thủ chặt `docs/front-end-design.md` (hiển thị mượt trên cả màn hình rộng lẫn dạng thẻ dưới `lg` trên điện thoại).
- [ ] **Bước 2: Cập nhật `UserForm`, `RoleDialog`, `UserTable`, `RoleTable` và các trang `/users/**`** (trên `/users/page.tsx` khi người xem chỉ có `users_view` không phải Admin: hiện `<ReadOnlyBanner />` và ẩn toàn bộ nút Thêm/Sửa/Xoá cả ở tab Người dùng lẫn tab Vai trò).

---

### Task 9: Động cơ `"Soi quyền"` (Permission X-Ray) trên thanh `Xem thử quyền`

**Files:**
- Create: `src/modules/platform/server/sandbox/xray.ts`
- Create: `src/app/api/sandbox/xray/route.ts`
- Create: `src/modules/users/ui/sandbox-xray-popover.tsx`
- Modify: `src/modules/platform/server/sandbox/resolve.ts`
- Modify: `src/modules/platform/index.ts`
- Modify: `src/modules/users/ui/sandbox-banner.tsx`
- Modify: `src/app/(app)/layout.tsx`
- Test: `tests/unit/sandbox-xray.test.ts` (mới)

**Interfaces:**
- Produces in `src/modules/platform/server/sandbox/xray.ts`:
  - `export type XraySnapshot = { updatedAt: number; targetUserId: string; blocked: (AccessTraceEntry & { count: number })[]; allowed: (AccessTraceEntry & { count: number })[] }`
  - Bộ nhớ vòng (LRU tối đa 20 khoá `realUserId:targetUserId`, TTL 10 phút) trong tiến trình server:
    - `createSandboxTracer(realUserId: string, target: AccessContext): (entry: AccessTraceEntry) => void` — làm giàu lý do `allowed: true` bằng `target.permissionSources` (vd: *"Từ vai trò: Kế toán"* hoặc *"Cấp riêng"*), gộp trùng theo `entry.key`, tăng `count`.
    - `resetPageXray(realUserId: string, targetUserId: string): void` / `readXraySnapshot(realUserId: string, targetUserId: string): XraySnapshot`
- Produces in `src/app/api/sandbox/xray/route.ts`:
  - `GET /api/sandbox/xray`: gọi `getRealAccessContext()` (chỉ `real.isAdmin` được đọc, không phải admin trả 404), trả JSON `XraySnapshot` mới nhất của tài khoản đang xem thử.
- Updates in `SandboxBanner` & `SandboxXrayPopover`:
  - Cập nhật phần chỉnh tạm quyền trên `SandboxBanner` dùng `PermissionMatrix`, hỗ trợ chọn thử nhiều Vai trò và bật/tắt công tắc **`Tất cả cơ sở`** (`allFacilities`).
  - Thêm nút **`Soi quyền`** trên thanh vàng: tự nạp lại `/api/sandbox/xray` sau mỗi lần đổi đường dẫn (`usePathname()`/`useSearchParams()`) hoặc đổi quyền thử.
  - Trong Popover `Soi quyền`: mục **Đang bị chặn trên trang này** đứng đầu kèm lý do tiếng Việt; dòng nào có `quickGrant` hiện nút **`+ Bật thử`** (bấm là cập nhật ngay `startSandbox` với quyền/cơ sở đó và `router.refresh()`).

- [ ] **Bước 1: Viết `tests/unit/sandbox-xray.test.ts`**
  - Kiểm `createSandboxTracer` gộp 50 lần gọi trùng khoá thành 1 dòng có `count: 50`, tách riêng `blocked` và `allowed`, đính đúng tên vai trò từ `permissionSources`, giới hạn LRU 20 phiên không rò bộ nhớ, và tách biệt hoàn toàn giữa 2 cặp `realUserId:targetUserId`.

- [ ] **Bước 2: Cài đặt `xray.ts`, gắn vào `resolveSandbox`, tạo route `/api/sandbox/xray` và giao diện `SandboxXrayPopover` trên `SandboxBanner`**

---

### Task 10: Cập nhật tài liệu kiến trúc & Kiểm định toàn bộ trước PR

**Files:**
- Modify: `docs/architecture.md`
- Modify: `tests/e2e/sandbox.spec.ts` (cập nhật selector nếu bảng quyền trong `SandboxBanner` đổi từ checkbox 3 cột sang `PermissionMatrix` 4 bậc + kiểm thêm nút `Soi quyền`)

- [ ] **Bước 1: Cập nhật `docs/architecture.md`**
  - Cập nhật mục 1 (`platform`, `users`), mục 2 (luồng `Xem thử quyền` + `Soi quyền`), mục 4 (mô hình Vai trò sống `user_roles ∪ user_permissions`, `all_facilities`, 2 quyền `hr_attendance_approve` và `hr_advance_approve`, tách quyền duyệt khỏi người nhận tin Telegram riêng, bỏ `cashbook_delete` và bỏ sửa vai trò cho non-admin), và mục 5 (xoá dòng nhắc CHECK viết tay trong `src/db/schema/users.ts`).

- [ ] **Bước 2: Cập nhật `tests/e2e/sandbox.spec.ts`** cho khớp với giao diện `PermissionMatrix` 3 khối và Popover `Soi quyền`.

- [ ] **Bước 3: Chạy bộ kiểm định đầy đủ (chỉ chạy khi người dùng yêu cầu kiểm tra hoặc chuẩn bị mở PR theo `CLAUDE.md`)**
  - Run: `npm run typecheck && npm run lint && npm test && npm run format:check`
  - Expected: Toàn bộ typecheck, boundary lint, unit tests và PGlite integration tests (bao gồm test migration 0109) đều PASS xanh, không còn cảnh báo import sai tầng.
