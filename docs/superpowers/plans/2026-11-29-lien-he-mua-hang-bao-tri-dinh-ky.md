# Liên hệ, Mua hàng, Bảo trì định kỳ — kế hoạch làm

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm ba mảng: danh bạ Liên hệ, Mua hàng gắn tài sản (chi từ Quỹ tiền mặt), Bảo trì và vệ sinh định kỳ theo toà/phòng.

**Architecture:** Ba module mới đúng tầng: `contacts` (2), `maintenance` (4), `purchasing` (5). Mỗi lần chi mua hàng là một dòng `cash_out` trong `short_term_cash_transactions` (thêm `asset_id`, `purchase_kind`), nên số dư quỹ chỉ một nguồn. `short-term` mở hàm hẹp cho `purchasing` ghi chi. Việc đến hạn đưa vào Nhắc việc qua `dashboard`.

**Tech Stack:** Next.js 16, React 19, Drizzle + Postgres, zod, Vitest + PGlite, Playwright, `@base-ui/react`.

**Spec:** `docs/superpowers/specs/2026-11-29-lien-he-mua-hang-bao-tri-dinh-ky-design.md`

## Global Constraints

- Tầng module: `contacts` 2, `maintenance` 4, `purchasing` 5; chỉ import tầng thấp hơn qua `index.ts`, `actions.ts`, `ui.ts`. Thêm vào `MODULE_TIERS` trong `eslint.config.mjs`.
- Service nhận `(db, ctx, input)`; kiểm quyền bằng `assertCan` / `assertCanDelete` (`src/domain/access.ts`); action bọc `toActionResult` + `revalidatePath`; input `unknown`, parse zod trong service.
- Quyền mới `contacts`, `maintenance` kèm `contacts_delete`, `maintenance_delete`. Mua hàng dùng `assets` / `assets_delete`.
- "Thêm mới" là popup (`RouteModal` hoặc `FormDialog`); sửa, xem, xoá cũng trong popup, không tải lại trang. Theo `docs/front-end-design.md`: ô lọc `h-9`, `Select`/`OptionSelect`, `MoneyInput`, `formatVND`, chip nhạt, không gradient, không icon trong ô màu.
- Migration chỉ sinh bằng `npm run db:generate`, không sửa tay `drizzle/`; kiểm mốc `when` mới hơn bản trước.
- File có `register*(` phải được import trong `src/modules/registrations.ts`; cổng `actions.ts` không import.
- Commit, comment, chuỗi giao diện tiếng Việt; Conventional Commits, tiêu đề tối đa 72 ký tự; kết thúc bằng dòng `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- **Quy trình repo:** viết test đúng từng task nhưng **không chạy** test, lint, typecheck trong lúc làm; chỉ chạy ở Task 12 khi chuẩn bị PR. Kiểm giao diện bằng dev server (`preview_start`), không ép chạy e2e.
- Lệch spec đã xác nhận khi đọc code: vị trí `unassigned` **đã có** trong `assets` (`LocationKind`), nên **không** thêm trạng thái hay cột mới vào `assets`; trạng thái mua hàng (`ordered` / `received`) nằm ở bảng `asset_purchases` của `purchasing`.

## Review Focus

- Huỷ hoặc xoá khoản chi mua hàng rồi số dư quỹ phải quay lại đúng (Task 5, 6).
- Sửa hoặc xoá khoản chi mua hàng bằng màn Quỹ tiền mặt chung phải bị chặn, chỉ làm được ở màn Mua hàng (Task 5).
- Người chỉ có `assets` chi được cho món ở cơ sở của mình nhưng bị chặn ở cơ sở khác và không đọc được giao dịch quỹ (Task 6).
- Lịch cố định: làm trễ nhiều chu kỳ không dồn nợ; tháng 31 ngày cắt về ngày cuối tháng (Task 8).
- Xoá liên hệ đã có liên kết bị chặn; xoá sự cố, món hàng, lần làm thì liên kết mất theo (Task 2).
- Việc đã tắt hoặc thuộc cơ sở người dùng không có quyền không hiện ở Nhắc việc (Task 11).

---

## File Structure

```
src/modules/contacts/{index.ts,actions.ts,ui.ts,domain/groups.ts,server/contacts/{service,schemas,actions}.ts,ui/*}
src/modules/maintenance/{index.ts,actions.ts,ui.ts,domain/due-date.ts,server/jobs/{service,schemas,actions}.ts,ui/*}
src/modules/purchasing/{index.ts,actions.ts,ui.ts,domain/purchase-state.ts,server/purchases/{service,schemas,actions}.ts,ui/*}
src/db/schema/{contacts.ts,maintenance.ts,purchasing.ts}      (mới; xuất qua src/db)
src/db/schema/short-term.ts                                   (thêm 2 cột)
src/app/(app)/{contacts,maintenance,purchasing}/...           (trang + @modal)
```

---

### Task 1: Quyền, menu, tầng module

**Files:**
- Modify: `src/domain/access.ts`, `src/components/app-shell/nav.ts`, `eslint.config.mjs`, `docs/architecture.md`, `CLAUDE.md` (dòng Modules và Dependency rules), `scripts/seed/users.ts`
- Test: `tests/unit/domain/access.test.ts` (thêm ca), `tests/unit/architecture/constants.test.ts` nếu kiểm `MODULE_TIERS`

**Interfaces:**
- Produces: `Permission` gồm `'contacts' | 'contacts_delete' | 'maintenance' | 'maintenance_delete'`; `MODULE_TIERS` có `contacts: 2`, `maintenance: 4`, `purchasing: 5`; mục menu `/contacts` (Liên hệ), `/maintenance` (Bảo trì định kỳ), `/purchasing` (Mua hàng) cùng section `assets_incidents`.

- [ ] **Step 1: Write the failing test** — trong `access.test.ts`: `DELETE_PERMISSION_OF.contacts === 'contacts_delete'`, `DELETE_PERMISSION_OF.maintenance === 'maintenance_delete'`; mỗi quyền có nhãn trong `PERMISSION_LABELS`; `PERMISSION_GROUPS` nhóm `assets_incidents` chứa `contacts`, `maintenance`.
- [ ] **Step 2: Implement** — thêm 4 quyền vào danh sách, `PERMISSION_LABELS` ("Liên hệ", "Xoá liên hệ", "Bảo trì định kỳ", "Xoá bảo trì định kỳ"), `DELETE_PERMISSION_OF`, nhóm `assets_incidents` (đổi nhãn nhóm thành "Tài sản, sự cố & vận hành"). Mua hàng hiện trong menu khi có `assets`.
- [ ] **Step 3: Implement** nav (icon `Contact`, `Wrench`, `ShoppingCart` từ lucide), `MODULE_TIERS`, cập nhật CLAUDE.md và `docs/architecture.md` (bảng module, tầng). Seed người dùng mẫu: vai trò quản lý có đủ quyền mới.
- [ ] **Step 4: Commit** `feat: thêm quyền và menu Liên hệ, Bảo trì, Mua hàng`

### Task 2: Liên hệ — dữ liệu và dịch vụ

**Files:**
- Create: `src/db/schema/contacts.ts`, `src/modules/contacts/{index.ts,actions.ts,domain/groups.ts,server/contacts/{service,schemas,actions}.ts}`
- Modify: `src/db` (xuất bảng mới); sinh migration bằng `npm run db:generate`
- Test: `tests/integration/contacts.test.ts`, `tests/unit/domain/contact-groups.test.ts`

**Interfaces:**
- Produces:
  - `CONTACT_GROUPS` (`{ value, label }[]`: `electrician`, `plumber`, `aircon`, `cleaning`, `supplier`, `partner`, `other`) và `contactGroupLabel(value: string): string` trong `domain/groups.ts`.
  - Bảng `contacts` (`id, name, phone, phone2, group, note, facilityId (nullable), isActive, createdAt, updatedAt`) và `contactLinks` (`id, contactId → contacts cascade, entityType: 'incident'|'asset_purchase'|'maintenance_log', entityId, role, createdBy, createdAt`; unique `(contactId, entityType, entityId)`).
  - `createContact(db, ctx, input: unknown): Promise<Contact>`, `updateContact(db, ctx, id: string, input: unknown)`, `archiveContact(db, ctx, id, archived: boolean)`, `deleteContact(db, ctx, id): Promise<void>` (dùng `assertCanDelete`; ném `ValidationError` nếu còn liên kết), `listContacts(db, ctx, filter: { q?, group?, facilityId?, includeArchived? }): Promise<ContactListItem[]>` (kèm `lastLinkOn`, `linkCount`), `getContact(db, ctx, id)`.
  - `setContactLinks(db, ctx, input: { entityType, entityId, contactIds: string[], role?: string }): Promise<void>` (thay toàn bộ liên kết của một thực thể), `listContactLinks(db, ctx, entityType, entityIds: string[]): Promise<Map<string, ContactChipData[]>>`, `listLinksOfContact(db, ctx, contactId, limit = 20): Promise<ContactHistoryItem[]>` (mỗi dòng `{ entityType, entityId, role, createdAt }`; việc dựng tiêu đề, ngày làm do trang gọi tự nạp qua cổng module tương ứng).
  - `ContactChipData = { id, name, phone, group }`.

- [ ] **Step 1: Write the failing tests** — `contacts.test.ts`: (a) tạo liên hệ rồi `listContacts` lọc theo `q` khớp tên và khớp số điện thoại; (b) thiếu số điện thoại → `ValidationError`; (c) không có quyền `contacts` → `ForbiddenError`; (d) `setContactLinks` hai lần với danh sách khác nhau, còn đúng danh sách sau; (e) `deleteContact` có liên kết → `ValidationError`, không liên kết và có `contacts_delete` → xoá được, thiếu `contacts_delete` → `ForbiddenError`; (f) `archiveContact` ẩn khỏi `listContacts` mặc định.
- [ ] **Step 2: Implement** schema + migration (`npm run db:generate`), service theo mẫu `src/modules/short-term/server/stays/service.ts` (parse zod, `assertCan`, `recordAudit`). Liên hệ có `facilityId` thì chỉ người có cơ sở đó (hoặc admin) sửa; liên hệ không cơ sở thì ai có quyền `contacts` sửa được.
- [ ] **Step 3: Implement** cổng `index.ts` (service), `actions.ts` (server action bọc `toActionResult`, `revalidatePath('/contacts')`), thêm import vào `registrations.ts` nếu có `register*`.
- [ ] **Step 4: Commit** `feat(contacts): dữ liệu và dịch vụ danh bạ liên hệ`

### Task 3: Liên hệ — giao diện

**Files:**
- Create: `src/modules/contacts/ui.ts`, `src/modules/contacts/ui/{contact-table,contact-form,contact-profile,contact-picker,contact-chip}.tsx`, `src/app/(app)/contacts/{page.tsx,new/page.tsx,new-contact.tsx,[id]/page.tsx}`, `src/app/(app)/@modal/(.)contacts/new/page.tsx`, `src/app/(app)/@modal/(.)contacts/[id]/page.tsx`
- Modify: `src/components/app-shell/nav.ts` nếu cần thứ tự
- Test: `tests/e2e/contacts.spec.ts` (viết, không chạy)

**Interfaces:**
- Consumes: Task 2.
- Produces: `ContactChip({ contact: ContactChipData })` (liên kết `tel:`), `ContactPicker({ value: string[], onChange, multiple?: boolean, facilityId?: string })` (popup tìm giống `src/components/picker-dialog.tsx`, có nút "Thêm liên hệ mới" ngay trong popup), `ContactProfileDialog`.

- [ ] **Step 1: Implement** danh sách theo spec mục 9.3: dải tổng quan 4 ô, thanh lọc (tìm, Nhóm, Cơ sở), bảng cột định danh 2 dòng, điện thoại, cơ sở, "Lần gần nhất", số lần xử lý; dưới `lg` thành dòng 2 dòng.
- [ ] **Step 2: Implement** popup hồ sơ hai tab "Lịch sử" / "Thông tin" (sửa trực tiếp, lưu trữ, xoá mờ kèm lý do khi đã có liên kết); thêm mới bằng `RouteModal` theo quy ước CLAUDE.md; sau tạo `router.refresh()`.
- [ ] **Step 3: Verify** bằng `preview_start`: bấm Thêm liên hệ ra popup, F5 ra trang đầy đủ, Esc về `/contacts`; xem ảnh chụp danh sách và hồ sơ.
- [ ] **Step 4: Commit** `feat(contacts): màn hình danh bạ, hồ sơ và ô chọn liên hệ`

### Task 4: Gắn liên hệ vào sự cố

**Files:**
- Modify: `src/modules/leasing/server/incidents/service.ts` (`createIncident`, `updateIncident`, `incidentBoardExtras`, `deleteIncident`), `src/modules/leasing/ui/incidents/{incident-form,incident-rows,incident-peek}.tsx`
- Test: `tests/integration/incident-contacts.test.ts`

**Interfaces:**
- Consumes: `setContactLinks`, `listContactLinks` (Task 2), `ContactPicker`, `ContactChip` (Task 3).
- Produces: `createIncident` / `updateIncident` nhận thêm `contactIds?: string[]`; `incidentBoardExtras` trả thêm `contacts: Map<incidentId, ContactChipData[]>`.

- [ ] **Step 1: Write the failing test** — tạo sự cố với 2 `contactIds` thì `incidentBoardExtras` trả đúng 2 chip; sửa còn 1 thì còn 1; xoá sự cố thì `listLinksOfContact` không còn dòng đó.
- [ ] **Step 2: Implement** service: sau ghi sự cố, gọi `setContactLinks` với `entityType: 'incident'`; `deleteIncident` gọi `setContactLinks(..., contactIds: [])`.
- [ ] **Step 3: Implement** UI: ô "Người xử lý" cạnh ô tài sản trong `incident-form`; thẻ sự cố hiện tối đa hai chip, vượt thì "+n"; peek hiện đủ chip.
- [ ] **Step 4: Verify** trên dev server: báo sự cố có người xử lý, thẻ và peek hiện đúng, hồ sơ liên hệ có dòng "Sự cố".
- [ ] **Step 5: Commit** `feat(incidents): gắn liên hệ vào sự cố`

### Task 5: Quỹ tiền mặt — khoản chi mua hàng

**Files:**
- Modify: `src/db/schema/short-term.ts` (thêm `assetId: uuid('asset_id')` không khoá ngoại, `purchaseKind: text('purchase_kind').$type<'deposit'|'payment'>()`; CHECK `(asset_id is null) = (purchase_kind is null)` và `purchase_kind is null or kind = 'cash_out'`), `src/modules/short-term/server/cash-fund/service.ts` (chặn sửa, xoá chung), `src/modules/short-term/index.ts`; migration bằng `npm run db:generate`
- Create: `src/modules/short-term/server/cash-fund/asset-purchase.ts`
- Test: `tests/integration/cash-asset-purchase.test.ts`

**Interfaces:**
- Produces (xuất qua `index.ts`):
  - `recordAssetPurchaseCash(db: DB, ctx: AccessContext, input: { assetId: string; facilityId: string; purchaseKind: 'deposit'|'payment'; amount: number; occurredOn: string; note: string; assetLabel: string }): Promise<CashTransactionRow>` — tự kiểm `assertCan(ctx, 'assets', facilityId)` (không đòi `short_term_cash`), tìm hoặc tạo danh mục chi "Mua hàng" (`direction: 'out'`), ghi dòng `cash_out` với ghi chú `"Mua hàng: {assetLabel}" + note`.
  - `updateAssetPurchaseCash(db, ctx, txId: string, patch: { purchaseKind, amount, occurredOn, note }): Promise<CashTransactionRow>` và `deleteAssetPurchaseCash(db, ctx, txId: string): Promise<void>` (xoá dùng `assertCanDelete(ctx, 'assets', facilityId)`).
  - `listAssetPurchaseCash(db, ctx, assetIds: string[]): Promise<CashTransactionRow[]>` (chỉ dòng có `asset_id`, quyền `assets` trong cơ sở).
- Hàm này **không** import `assets` (tầng cao hơn); `purchasing` kiểm tài sản hợp lệ trước khi gọi.

- [ ] **Step 1: Write the failing tests** — (a) người chỉ có `assets` ở cơ sở A ghi cọc 5.000.000: dòng có `kind = 'cash_out'`, `purchase_kind = 'deposit'`, `listCashFundOverview` của người có `short_term_cash` giảm số dư đúng 5.000.000; (b) cùng người đó ở cơ sở B → `ForbiddenError`; (c) `updateCashTransaction` và `deleteCashTransaction` trên dòng có `asset_id` → `ValidationError` ("Khoản chi mua hàng sửa ở màn Mua hàng"); (d) `deleteAssetPurchaseCash` thiếu `assets_delete` → `ForbiddenError`, đủ quyền → số dư quay lại; (e) số tiền 0 hoặc âm → `ValidationError`.
- [ ] **Step 2: Implement** cột + CHECK + migration; thêm chặn ở đầu `updateCashTransaction` / `deleteCashTransaction` khi `before.assetId` có giá trị.
- [ ] **Step 3: Implement** `asset-purchase.ts` dùng `recordAudit` (entity `short_term_cash_transaction`), export qua `index.ts`.
- [ ] **Step 4: Commit** `feat(short-term): ghi chi mua hàng gắn tài sản vào quỹ`

### Task 6: Mua hàng — dữ liệu và dịch vụ

**Files:**
- Create: `src/db/schema/purchasing.ts`, `src/modules/purchasing/{index.ts,actions.ts,domain/purchase-state.ts,server/purchases/{service,schemas,actions}.ts}`; migration bằng `npm run db:generate`
- Test: `tests/unit/domain/purchase-state.test.ts`, `tests/integration/purchasing.test.ts`

**Interfaces:**
- Consumes: `createAssetInTransaction`, `moveAssetsInTransaction`, `getAsset` (assets), `recordAssetPurchaseCash`, `updateAssetPurchaseCash`, `deleteAssetPurchaseCash`, `listAssetPurchaseCash` (Task 5), `setContactLinks`, `listContactLinks` (Task 2).
- Produces:
  - Bảng `assetPurchases` (`assetId` PK → `assets` cascade, `expectedPrice`, `state: 'ordered'|'received'`, `receivedOn`, `receivedBy`, `note`, `createdBy`, `createdAt`) và `assetPurchaseEvents` (`id, assetId, type: 'created'|'deposit'|'payment'|'received'|'allocated', occurredOn, amount, cashTransactionId, actorId, note, createdAt`).
  - `domain/purchase-state.ts`: `summarizePurchase(expectedPrice: number, payments: { purchaseKind: 'deposit'|'payment'; amount: number }[]): { deposit: number; paid: number; spent: number; remaining: number; overBudget: boolean }`.
  - `createPurchase(db, ctx, input: { name, category, facilityId, expectedPrice, contactIds?: string[], note? }): Promise<{ assetId }>` (tạo tài sản `unassigned` với `locationId = facilityId`, hàng `assetPurchases`, event `created`, liên kết liên hệ `asset_purchase`).
  - `spendOnPurchase(db, ctx, input: { assetId, purchaseKind, amount, occurredOn, note })`, `updatePurchaseSpend(db, ctx, txId, patch)`, `deletePurchaseSpend(db, ctx, txId)`, `receivePurchase(db, ctx, input: { assetId, receivedOn, note? })`, `allocatePurchase(db, ctx, input: { assetId, to: { kind, id }, note? })` (gọi `moveAssetsInTransaction`, ghi event `allocated`), `listPurchases(db, ctx, filter: { q?, facilityId?, state?: 'ordered'|'received'|'allocated', contactId? })`, `getPurchaseDetail(db, ctx, assetId): Promise<{ summary; events; contacts; asset }>`, `deletePurchase(db, ctx, assetId)` (`assertCanDelete(ctx,'assets',…)`; chặn nếu còn khoản chi).

- [ ] **Step 1: Write the failing unit tests** — `summarizePurchase(12_000_000, [cọc 5_000_000, trả 3_000_000])` = `{ deposit: 5_000_000, paid: 3_000_000, spent: 8_000_000, remaining: 4_000_000, overBudget: false }`; chi 13_000_000 → `overBudget: true`, `remaining: 0`.
- [ ] **Step 2: Write the failing integration tests** — (a) luồng đủ: `createPurchase` → cọc → thanh toán → `receivePurchase` → `allocatePurchase` vào phòng; tài sản ở đúng phòng, `getPurchaseDetail.events` đúng thứ tự 5 loại, số dư quỹ giảm đúng tổng; (b) người chỉ có `assets` chi được ở cơ sở của mình, không đọc được `listCashFundOverview` (`ForbiddenError`); (c) cơ sở khác → `ForbiddenError`; (d) `deletePurchaseSpend` làm số dư quỹ quay lại và xoá event; (e) `deletePurchase` khi còn khoản chi → `ValidationError`; (f) nhập kho khi chưa trả đủ vẫn được; (g) phân bổ khi chưa nhập kho → `ValidationError`.
- [ ] **Step 3: Implement** schema, migration, domain, service. `spendOnPurchase`/`updatePurchaseSpend`/`deletePurchaseSpend` chạy trong một `db.transaction` cùng việc ghi event; kiểm `assetPurchases` tồn tại và thuộc cơ sở người dùng trước khi gọi hàm của `short-term`; event `created` kèm `actorId`.
- [ ] **Step 4: Implement** `index.ts`, `actions.ts` (`revalidatePath('/purchasing')`, `/assets`).
- [ ] **Step 5: Commit** `feat(purchasing): dữ liệu và dịch vụ mua hàng gắn tài sản`

### Task 7: Mua hàng — giao diện

**Files:**
- Create: `src/modules/purchasing/ui.ts`, `src/modules/purchasing/ui/{purchase-table,purchase-detail,purchase-timeline,spend-dialog,receive-dialog,purchase-form}.tsx`, `src/app/(app)/purchasing/{page.tsx,new/page.tsx,new-purchase.tsx,[id]/page.tsx}`, `src/app/(app)/@modal/(.)purchasing/{new,[id]}/page.tsx`
- Modify: `src/app/(app)/assets/[id]/page.tsx` (panel "Lịch sử mua hàng" khi tài sản có `assetPurchases`)
- Test: `tests/e2e/purchasing.spec.ts` (viết, không chạy)

**Interfaces:**
- Consumes: Task 6 (cổng `index.ts`, `actions.ts`), `ContactPicker`/`ContactChip` (Task 3), `MoneyInput`, `formatVND`.

- [ ] **Step 1: Implement** danh sách theo spec 9.2: dải 4 ô, lọc (tìm, Toà, trạng thái, nhà cung cấp), bảng có thanh tiến độ 4px "đã chi / dự kiến", chip trạng thái, mỗi dòng đúng một hành động nhanh (Chi tiền, Nhập kho, Phân bổ).
- [ ] **Step 2: Implement** popup chi tiết hai cột và `purchase-timeline` (trục dọc 1px, chấm 8px, tiền có dấu trừ, nút sửa xoá khi rê chuột; luôn hiện trên điện thoại).
- [ ] **Step 3: Implement** popup "Chi tiền" (hai nút Đặt cọc/Thanh toán, gợi ý "Còn thiếu", cảnh báo vàng khi vượt dự kiến, dòng "Trừ từ Quỹ tiền mặt · {cơ sở}"; không hiện số dư quỹ nếu thiếu `short_term_cash`), popup "Nhận hàng", popup thêm món, "Phân bổ" dùng `move-dialog` của assets.
- [ ] **Step 4: Verify** dev server: tạo món, cọc, thanh toán, nhập kho, phân bổ; kiểm số dư ở `/short-term-cash` khớp; chụp ảnh popup chi tiết và điện thoại (`resize_window`).
- [ ] **Step 5: Commit** `feat(purchasing): màn hình mua hàng và lịch sử mua hàng`

### Task 8: Bảo trì — quy tắc đến hạn

**Files:**
- Create: `src/modules/maintenance/domain/due-date.ts`
- Modify: `src/domain/dates.ts` (thêm `addMonthsClamped(date: string, months: number): string` nếu chưa có hàm cộng tháng cắt về cuối tháng)
- Test: `tests/unit/domain/maintenance-due-date.test.ts`

**Interfaces:**
- Produces: `type Interval = { value: number; unit: 'day'|'week'|'month'|'year' }`; `addInterval(date: string, interval: Interval, times = 1): string`; `nextDueOn(job: { interval: Interval; scheduleMode: 'from_completion'|'fixed'; anchorDate: string }, doneDates: string[]): string`; `dueStatus(nextDueOn: string, today: string, soonDays = 7): 'overdue'|'soon'|'ok'`.
- Quy tắc: `from_completion`: chưa làm lần nào → `anchorDate`; ngược lại `addInterval(lastDone, interval)`. `fixed`: lưới `anchorDate + k × interval`; duyệt `doneDates` tăng dần với `pending = anchorDate`: nếu `d > pending` (trễ) thì `pending = điểm lưới đầu tiên > d`; nếu `prev(pending) < d <= pending` (đúng hoặc sớm) thì `pending = điểm lưới kế tiếp`; ngược lại bỏ qua. Kết quả là `pending`.

- [ ] **Step 1: Write the failing tests** (giá trị cụ thể):
  - `from_completion`, chu kỳ 3 tháng, làm 2026-09-02 → `2026-12-02`; chưa làm, `anchorDate` 2026-12-05 → `2026-12-05`.
  - `addInterval('2026-01-31', {1,'month'})` → `2026-02-28`; `addInterval('2024-01-31', {1,'month'})` → `2024-02-29`.
  - `fixed`, anchor 2026-03-02, mỗi 3 tháng: chưa làm → `2026-03-02`; làm 2026-02-25 → `2026-06-02` (sớm tính xong mốc); làm 2026-03-10 → `2026-06-02` (trễ, không dồn); làm 2026-12-20 (trễ 3 chu kỳ) → `2027-03-02`; hai lần làm trong cùng chu kỳ (2026-02-25 và 2026-03-01) → vẫn `2026-06-02`.
  - `dueStatus('2026-12-02','2026-12-05')` = `overdue`; hôm nay là 2026-11-28 → `soon`; 2026-11-20 → `ok`.
- [ ] **Step 2: Implement** theo quy tắc trên, thuần, không đụng DB.
- [ ] **Step 3: Commit** `feat(maintenance): quy tắc tính hạn việc định kỳ`

### Task 9: Bảo trì — dữ liệu và dịch vụ

**Files:**
- Create: `src/db/schema/maintenance.ts`, `src/modules/maintenance/{index.ts,actions.ts,server/jobs/{service,schemas,actions}.ts}`; migration bằng `npm run db:generate`; import service vào `registrations.ts` nếu đăng ký `registerOwnerResolver` cho ảnh
- Test: `tests/integration/maintenance.test.ts`

**Interfaces:**
- Consumes: `nextDueOn`, `dueStatus` (Task 8), `setContactLinks`, `listContactLinks` (Task 2), `registerOwnerResolver` + `listFiles` + `deleteFile` (platform; theo mẫu owner `lease_photo`).
- Produces:
  - Bảng `maintenanceJobs` (`id, name, facilityId, roomId nullable, intervalValue, intervalUnit, scheduleMode, anchorDate, note, isActive, nextDueOn, createdBy, createdAt, updatedAt`) và `maintenanceLogs` (`id, jobId cascade, doneOn, doneByUserId nullable, cost nullable, note, createdBy, createdAt`). Ảnh lưu trong bảng `files` với `ownerType: 'maintenance_log_photo'`, `ownerId: logId`; người làm bên ngoài là `contactLinks` (`entityType: 'maintenance_log'`).
  - `createJob`, `updateJob` (tính lại `nextDueOn`), `setJobActive(db, ctx, id, active)`, `deleteJob` (`assertCanDelete`), `listJobs(db, ctx, filter: { q?, facilityId?, roomId?, tab: 'due'|'all'|'off' })`, `getJobDetail(db, ctx, id)` (kèm logs, ảnh, liên hệ).
  - `logJobDone(db, ctx, input: { jobId, doneOn, doneByUserId?: string, contactIds?: string[], cost?: number, note?: string }): Promise<{ logId: string; nextDueOn: string }>` (phải có `doneByUserId` hoặc `contactIds`, mặc định `ctx.userId`), `deleteLog(db, ctx, logId)` (tính lại `nextDueOn`), `listDueMaintenance(db, ctx, opts: { withinDays: number; today: string }): Promise<DueMaintenanceItem[]>` với `DueMaintenanceItem = { jobId, name, facilityId, roomCode: string|null, nextDueOn, status: 'overdue'|'soon', lastDoneOn: string|null }`, đã lọc theo `facilityIds` của `ctx` và bỏ việc `isActive = false`.

- [ ] **Step 1: Write the failing tests** — (a) tạo việc cả toà (`roomId` null) và việc theo phòng; phòng không thuộc cơ sở → `ValidationError`; (b) `logJobDone` chế độ `from_completion` làm `nextDueOn` = ngày làm + chu kỳ; chế độ `fixed` giữ lưới; (c) `deleteLog` lần cuối đưa `nextDueOn` về giá trị trước đó; (d) `logJobDone` với `contactIds` thì `listContactLinks('maintenance_log', [logId])` trả đúng người, hồ sơ liên hệ có dòng; (e) `listDueMaintenance` chỉ trả việc quá hạn hoặc trong 7 ngày, loại việc đã tắt và việc ở cơ sở ngoài quyền; (f) thiếu quyền `maintenance` → `ForbiddenError`, xoá thiếu `maintenance_delete` → `ForbiddenError`; (g) `cost` âm → `ValidationError`.
- [ ] **Step 2: Implement** schema, migration, service (transaction cho `logJobDone`: ghi log, liên kết liên hệ, cập nhật `nextDueOn`), `recordAudit`.
- [ ] **Step 3: Implement** `registerOwnerResolver('maintenance_log_photo', …)` để file ảnh theo quyền `maintenance` và cơ sở của việc; cổng `index.ts`, `actions.ts` (`revalidatePath('/maintenance')`, `/`).
- [ ] **Step 4: Commit** `feat(maintenance): dữ liệu và dịch vụ việc định kỳ`

### Task 10: Bảo trì — giao diện

**Files:**
- Create: `src/modules/maintenance/ui.ts`, `src/modules/maintenance/ui/{job-list,job-row,job-form,log-done-dialog,job-detail,photo-viewer}.tsx`, `src/app/(app)/maintenance/{page.tsx,new/page.tsx,new-job.tsx,[id]/page.tsx}`, `src/app/(app)/@modal/(.)maintenance/{new,[id]}/page.tsx`
- Modify: trang chi tiết toà và phòng (mục "Bảo trì định kỳ" dạng danh sách dòng gọn tái dùng `job-row`)
- Test: `tests/e2e/maintenance.spec.ts` (viết, không chạy)

**Interfaces:**
- Consumes: Task 9, `ContactPicker` (Task 3), `FileUpload` từ `src/modules/platform/ui` (mẫu tải ảnh của hợp đồng).
- Produces: `LogDoneDialog({ job, onDone })` dùng lại ở Nhắc việc (Task 11).

- [ ] **Step 1: Implement** `/maintenance` theo spec 9.4: dải 4 ô, ba tab (Cần làm, Tất cả, Đã tắt), lọc Toà → Vị trí, dòng 2 hàng nhóm theo "Quá hạn / Trong 7 ngày / Sau đó", nút "Ghi đã làm" ngay trên dòng.
- [ ] **Step 2: Implement** `LogDoneDialog`: ngày, nút phân đoạn "Tôi / Nhân viên khác / Người ngoài" (người ngoài mở `ContactPicker`), giá, tải nhiều ảnh có xem trước và xoá từng ảnh, ghi chú, dòng xem trước "Hạn kế tiếp: …" tính bằng `nextDueOn` phía client từ dữ liệu việc.
- [ ] **Step 3: Implement** form việc (nút phân đoạn "Tính từ ngày làm xong" / "Lịch cố định" kèm một dòng giải thích; chọn lịch cố định thì hiện "Ngày bắt đầu") và popup chi tiết có lịch sử, khung xem ảnh lớn có mũi tên.
- [ ] **Step 4: Verify** dev server: tạo việc theo cả hai quy tắc, ghi đã làm có ảnh, hạn kế tiếp đổi đúng, hồ sơ liên hệ hiện lần làm; kiểm điện thoại.
- [ ] **Step 5: Commit** `feat(maintenance): màn hình việc định kỳ và ghi đã làm`

### Task 11: Nhắc việc ở tổng quan

**Files:**
- Modify: `src/modules/dashboard/domain/reminders.ts` (thêm `'maintenance_due'` vào `ReminderKind` và `Snapshot.maintenance: { jobId; name; facilityId; roomCode: string|null; nextDueOn: string; status: 'overdue'|'soon' }[]`), `src/modules/dashboard/server/dashboard/service.ts` (nạp qua `listDueMaintenance` của `@/modules/maintenance`), `src/modules/dashboard/ui/reminder-card.tsx` (nút "Ghi đã làm" dùng `LogDoneDialog`)
- Test: `tests/unit/dashboard/reminders.test.ts` (thêm ca) và `tests/integration/dashboard-maintenance.test.ts`

**Interfaces:**
- Consumes: `listDueMaintenance` (Task 9), `LogDoneDialog` (Task 10).

- [ ] **Step 1: Write the failing tests** — hàm thuần: snapshot có 1 việc quá hạn và 1 việc sắp đến hạn → thẻ `maintenance_due` `count: 2`, quá hạn `severity: 'danger'` xếp trước; người không có quyền `maintenance` → không có thẻ; việc ở cơ sở ngoài `facilityIds` bị loại. Integration: việc đã tắt không hiện.
- [ ] **Step 2: Implement** thẻ tối đa 5 dòng, "Xem tất cả" mở `/maintenance`; chip và nút giống danh sách.
- [ ] **Step 3: Verify** dev server: việc quá hạn hiện ở `/`, ghi xong biến mất khỏi thẻ.
- [ ] **Step 4: Commit** `feat(dashboard): nhắc việc bảo trì định kỳ đến hạn`

### Task 12: Dữ liệu mẫu, tài liệu, kiểm tra trước PR

**Files:**
- Modify: `scripts/seed/*` (vài liên hệ, một món đang mua có cọc, vài việc định kỳ), `docs/architecture.md`, `docs/front-end-design.md` (thêm quy tắc dòng thời gian và thanh tiến độ), `tests/architecture` nếu có test kiểm tầng
- Test: toàn bộ

- [ ] **Step 1: Implement** seed (idempotent, không `--reset`) và cập nhật tài liệu mô tả ba module, bẫy "khoản chi có `asset_id` chỉ sửa ở Mua hàng".
- [ ] **Step 2: Chạy** `npm run db:generate` (không có thay đổi mới), `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`. Kỳ vọng: tất cả qua; sửa lỗi theo `ai-rules-handling-failures`, không bỏ test.
- [ ] **Step 3: Chạy** `node scripts/e2e-preflight.mjs`; nếu đạt thì chạy riêng ba spec mới `contacts`, `purchasing`, `maintenance`.
- [ ] **Step 4: Commit** `chore: dữ liệu mẫu và tài liệu cho liên hệ, mua hàng, bảo trì`

---

## Self-review

- **Phủ spec:** mục 5 → Task 2, 3, 4; mục 6 → Task 5, 6, 7; mục 7 → Task 8, 9, 10, 11; mục 8 → Task 1; mục 9 → Task 3, 7, 10; mục 10 (kiểm thử) nằm trong từng task, chạy ở Task 12.
- **Khác spec (đã ghi ở Global Constraints):** không thêm `ordered`/`received` vào `assets`; dùng `asset_purchases`.
- **Nhất quán tên:** `recordAssetPurchaseCash`, `spendOnPurchase`, `setContactLinks`, `listContactLinks`, `logJobDone`, `listDueMaintenance`, `nextDueOn` dùng đúng một tên ở mọi task.
- **Thứ tự phụ thuộc:** 1 → 2 → 3 → 4; 5 → 6 → 7 (7 cần 3); 8 → 9 → 10 (10 cần 3) → 11; 12 cuối. Task 2–4, 5–7 và 8–10 độc lập nhau nên chạy song song được sau Task 1 (trừ chỗ cần Task 3).
