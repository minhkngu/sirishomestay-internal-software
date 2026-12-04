# Chuẩn hoá Tài sản, Hạ tầng, Vật tư & Mua hàng theo lô — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuẩn hoá toàn bộ vòng đời tài sản theo 3 tầng: Loại tài sản cố định trong Cài đặt (`room_asset` / `infrastructure` / `stock`) → Danh mục mẫu chuẩn (hãng, model) → Lô mua hàng 1-N (nhập kho tự sinh $N$ tài sản hoặc cộng $+N$ vật tư), kèm truy xuất tại chỗ trên từng tài sản gồm nguồn gốc lô mua, sửa chữa, bảo trì định kỳ và lịch sử thay thế.

**Architecture:** Giữ nguyên kiến trúc Modular Monolith và ranh giới `MODULE_TIERS` (`assets` tầng 3 sở hữu `asset_categories`, `asset_models`, `assets`, `stock_*`; `maintenance` tầng 4 đọc `assets` và gắn `maintenance_jobs.asset_id`; `short-term` tầng 4 ghi chi mua hàng theo `purchase_id`; `purchasing` tầng 5 sở hữu `purchases`, `purchase_events` và gọi `assets` + `short-term`). Ghép giao diện đa tầng (popup lô mua, lịch bảo trì trong `/assets` và `/assets/[id]`, tab Loại tài sản trong `/settings`) thực hiện tại lớp route `src/app/(app)/**`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Drizzle ORM + Postgres (Supabase / PGlite trong test), Zod, Tailwind v4 + shadcn/ui, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-02-tai-san-ha-tang-va-mua-hang-design.md](file:///Users/mac/Downloads/Siris%20App/siris_pms/docs/superpowers/specs/2026-12-02-tai-san-ha-tang-va-mua-hang-design.md)

## Global Constraints

- Giữ nguyên thứ tự tầng `MODULE_TIERS` trong `eslint.config.mjs`: `assets` (tầng 3) không import `maintenance`, `leasing`, `short-term`, `purchasing`; `'use client'` trong `src/app/**` không import **giá trị** từ `index.ts` module (`import type` thì được; component và action đi qua `ui.ts` / `actions.ts`).
- Comment, commit message (Conventional Commits) và toàn bộ chữ giao diện viết tiếng Việt.
- Mọi thay đổi schema thực hiện qua `src/db/schema/` rồi chạy `npm run db:generate`; không sửa tay cấu trúc bảng ngoài migration.
- Mọi server action dùng `getAccessContext()` + `toActionResult` + `revalidatePath`; mọi file `'use server'` ở `src/modules/*/server/**/actions.ts` đều `import '@/modules/registrations'` ngay sau `'use server'`.
- Tuân thủ quy tắc dữ liệu sạch trong `CLAUDE.md`: dữ liệu mẫu và kiểm thử không để lại trong DB chính.

## Review Focus

1. **Xoá loại hoặc mẫu chuẩn đang được sử dụng:** `deleteAssetCategory` / `deleteAssetModel` phải ném `ValidationError` nếu đã có mẫu, tài sản, vật tư hoặc lô mua tham chiếu; tắt `isActive = false` không làm mất tên/dữ liệu cũ khi hiển thị. *(Gắn test ở Task 2)*
2. **Nhập kho trùng / đồng thời trên cùng một lô:** gọi `receivePurchase` hai lần cho cùng một lô phải lỗi ở lần thứ hai (`ValidationError('Lô hàng đã nhập kho')`), tuyệt đối không sinh trùng $N$ tài sản hay cộng trùng tồn kho vật tư. *(Gắn test ở Task 4)*
3. **Sinh mã duy nhất cho lô $N$ tài sản:** khi `createAssetsBatchInTransaction` sinh $N$ mã (vd `ML-0001..ML-0010`) mà một số mã đã tồn tại sẵn trong bảng `assets`, phải bỏ qua mã trùng và khoá theo cơ sở (`SELECT ... FOR UPDATE` trên `facilities`) để không va chạm. *(Gắn test ở Task 3)*
4. **Ràng buộc thay thế tài sản (`replaceAsset`):** từ chối thay thế tài sản bằng chính nó, thay thế bằng tài sản thuộc cơ sở khác, hoặc thay thế bằng tài sản đang nằm ở một phòng khác (`locationKind === 'room'`); cập nhật máy cũ và máy mới phải nằm chung một transaction. *(Gắn test ở Task 3)*
5. **Hạ tầng không lẫn vào bàn giao phòng & không gắn sai cơ sở bảo trì:** `createMaintenanceJob` / `updateMaintenanceJob` phải từ chối `assetId` khác `facilityId` với `ValidationError`, và tài sản Hạ tầng (`locationKind = 'common'`) không xuất hiện trong danh sách tài sản của phòng khi bàn giao. *(Gắn test ở Task 5)*

---

### Task 1: Schema & Drizzle Migration (`asset_categories`, `asset_models`, `purchases`, `purchase_events`, mở rộng bảng liên quan)

**Files:**
- Modify: `src/domain/asset-labels.ts`
- Modify: `src/db/schema/assets.ts`
- Modify: `src/db/schema/stock.ts`
- Modify: `src/db/schema/purchasing.ts`
- Modify: `src/db/schema/maintenance.ts`
- Modify: `src/db/schema/short-term.ts`
- Modify: `src/db/index.ts` (nếu cần re-export bảng mới)
- Create: `drizzle/0065_*.sql` (sinh bằng `npm run db:generate`, bổ sung SQL chuyển dữ liệu cũ `asset_purchases` → `purchases`)
- Test: `tests/integration/schema.test.ts`

**Interfaces:**
- Produces (`src/domain/asset-labels.ts`):
  - `export type AssetGroup = 'room_asset' | 'infrastructure' | 'stock'`
  - `export const ASSET_GROUP_LABELS: Record<AssetGroup, string>` (`room_asset: 'Tài sản phòng'`, `infrastructure: 'Hạ tầng toà nhà'`, `stock: 'Vật tư / Dụng cụ'`)
- Produces (`src/db/schema/*`):
  - `assetCategories`, `assetModels`, mở rộng `assets` (`categoryId`, `modelId`, `brand`, `locationNote`, `purchaseId`, `replacedAssetId`), mở rộng `stockItems` (`categoryId`, `modelId`), `purchases`, `purchaseEvents`, mở rộng `maintenanceJobs` (`assetId`), mở rộng `shortTermCashTransactions` (`purchaseId` và cập nhật `short_term_cash_tx_purchase_check`).

- [ ] **Step 1: Viết test kiểm tra schema mới và ràng buộc DB trong `tests/integration/schema.test.ts`**

Thêm case kiểm tra: `asset_categories` có unique `name` và CHECK `group in ('room_asset','infrastructure','stock')`; `purchases` có CHECK `quantity >= 1`; `short_term_cash_transactions` chấp nhận `purchaseId` + `purchaseKind` mà không bắt buộc `assetId`.

- [ ] **Step 2: Chạy test để xác nhận fail trước khi sửa schema**

Run: `npx vitest run tests/integration/schema.test.ts`
Expected: FAIL vì chưa có các bảng/cột mới.

- [ ] **Step 3: Cập nhật domain labels và các file `src/db/schema/*.ts`**

- `src/domain/asset-labels.ts`: thêm `AssetGroup` và `ASSET_GROUP_LABELS`.
- `src/db/schema/assets.ts`: định nghĩa `assetCategories` (`id`, `name` unique, `group` `$type<AssetGroup>()` + CHECK, `codePrefix`, `sortOrder`, `isActive`, `createdAt`, `updatedAt`) và `assetModels` (`id`, `categoryId` FK `assetCategories.id` `onDelete: 'restrict'`, `name`, `brand`, `model`, `unit`, `defaultPrice`, `note`, `isActive`, `createdAt`, `updatedAt`); mở rộng `assets` thêm `categoryId`, `modelId`, `brand`, `locationNote`, `purchaseId`, `replacedAssetId` (`AnyPgColumn` self-FK `onDelete: 'set null'`).
- `src/db/schema/stock.ts`: thêm `categoryId` FK `assetCategories.id` (`onDelete: 'set null'`) và `modelId` FK `assetModels.id` (`onDelete: 'set null'`) vào `stockItems`.
- `src/db/schema/purchasing.ts`: định nghĩa `purchases` (`id` PK, `code` unique, `facilityId`, `modelId`, `categoryId`, `name`, `brand`, `model`, `trackingGroup` `$type<AssetGroup>()`, `quantity` + CHECK `>= 1`, `expectedPrice`, `state`, `receivedOn`, `receivedBy`, `stockItemId`, `note`, `createdBy`, `createdAt`, `updatedAt`) và `purchaseEvents` (`purchaseId` FK `purchases.id` `onDelete: 'cascade'`); giữ tạm bảng cũ hoặc chuyển đổi sạch trong migration.
- `src/db/schema/maintenance.ts`: thêm `assetId` FK `assets.id` (`onDelete: 'set null'`) + index trên `maintenanceJobs`.
- `src/db/schema/short-term.ts`: thêm `purchaseId: uuid('purchase_id')` + index, cập nhật CHECK `short_term_cash_tx_purchase_check` thành `(((${t.purchaseId} is not null or ${t.assetId} is not null) = (${t.purchaseKind} is not null)) and (${t.purchaseKind} is null or ${t.kind} = 'cash_out'))`.

- [ ] **Step 4: Sinh migration và bổ sung bước migrate dữ liệu `asset_purchases` cũ**

Run: `npm run db:generate`
Nếu còn bảng `asset_purchases` có dữ liệu cũ: thêm câu SQL trong file migration mới vừa sinh để chuyển các dòng `asset_purchases` sang `purchases` (giữ `id = asset_purchases.asset_id`), chép `asset_purchase_events` sang `purchase_events`, cập nhật `assets.purchase_id`, `short_term_cash_transactions.purchase_id` và `contact_links` (`entity_type = 'purchase'`).

- [ ] **Step 5: Chạy test schema & architecture**

Run: `npx vitest run tests/integration/schema.test.ts tests/unit/architecture/modules.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/domain/asset-labels.ts src/db/ drizzle/ tests/integration/schema.test.ts
git commit -m "feat(db): thêm schema loại tài sản, mẫu chuẩn, lô mua hàng và liên kết hạ tầng"
```

---

### Task 2: Server CRUD Loại tài sản (Cài đặt) & Danh mục Mẫu chuẩn

**Files:**
- Create: `src/modules/assets/server/categories/service.ts`
- Create: `src/modules/assets/server/categories/actions.ts`
- Create: `src/modules/assets/server/models/service.ts`
- Create: `src/modules/assets/server/models/actions.ts`
- Modify: `src/modules/assets/index.ts`
- Modify: `src/modules/assets/actions.ts`
- Test: `tests/integration/asset-catalog.test.ts`

**Interfaces:**
- Consumes: `assetCategories`, `assetModels`, `assets`, `stockItems`, `purchases` từ `@/db`; `assertCan`, `assertCanView` từ `@/domain/access`; `recordAudit` từ `@/modules/platform`.
- Produces (`src/modules/assets/index.ts`):
  - `listAssetCategories(db: DB, ctx: AccessContext, opts?: { includeInactive?: boolean; group?: AssetGroup }): Promise<AssetCategory[]>`
  - `createAssetCategory(db: DB, ctx: AccessContext, input: unknown): Promise<AssetCategory>`
  - `updateAssetCategory(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<AssetCategory>`
  - `deleteAssetCategory(db: DB, ctx: AccessContext, id: string): Promise<void>`
  - `listAssetModels(db: DB, ctx: AccessContext, opts?: { includeInactive?: boolean; categoryId?: string; group?: AssetGroup }): Promise<AssetModelRow[]>`
  - `createAssetModel(db: DB, ctx: AccessContext, input: unknown): Promise<AssetModel>`
  - `updateAssetModel(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<AssetModel>`
  - `deleteAssetModel(db: DB, ctx: AccessContext, id: string): Promise<void>`
- Produces (`src/modules/assets/actions.ts`):
  - `createAssetCategoryAction`, `updateAssetCategoryAction`, `deleteAssetCategoryAction`
  - `createAssetModelAction`, `updateAssetModelAction`, `deleteAssetModelAction`

- [ ] **Step 1: Viết `tests/integration/asset-catalog.test.ts` kiểm thử CRUD, phân quyền và chặn xoá**

Kiểm thử các case:
1. Người có quyền `settings` tạo/sửa/ẩn loại ở cả 3 nhóm (`room_asset`, `infrastructure`, `stock`); người chỉ có quyền `assets` đọc được `listAssetCategories` nhưng bị `ForbiddenError` khi tạo/sửa/xoá loại.
2. Tạo trùng tên loại → `ValidationError`.
3. Người có quyền `assets` tạo/sửa `asset_models` gắn `categoryId` (hãng `Daikin`, model `FTKB25`); ẩn `isActive = false` vẫn giữ dữ liệu cũ.
4. **(Review Focus #1)** Xoá loại đã có mẫu hoặc tài sản đang dùng → `ValidationError`; xoá mẫu đã gắn tài sản hoặc lô mua → `ValidationError`.

- [ ] **Step 2: Chạy test xác nhận fail**

Run: `npx vitest run tests/integration/asset-catalog.test.ts`
Expected: FAIL vì module chưa tồn tại.

- [ ] **Step 3: Cài đặt `categories/service.ts`, `categories/actions.ts`, `models/service.ts`, `models/actions.ts` và export ở cổng `index.ts` / `actions.ts`**

- `categories/service.ts`:
  - `listAssetCategories`: kiểm `assertCanView(ctx, 'assets')` hoặc `canView(ctx, 'settings')` (trả danh sách sắp xếp `sortOrder`, `name`).
  - `createAssetCategory` / `updateAssetCategory` / `deleteAssetCategory`: kiểm `assertCan(ctx, 'settings')`, validate zod (`name`, `group`, `codePrefix`, `sortOrder`, `isActive`), chặn trùng tên (`ValidationError`), `deleteAssetCategory` kiểm xem còn dòng nào trong `assetModels`, `assets`, `stockItems`, `purchases` tham chiếu `categoryId` không trước khi xoá.
- `models/service.ts`:
  - `listAssetModels`: kiểm `assertCanView(ctx, 'assets')`, join `assetCategories` để trả kèm `categoryName`, `group`, `codePrefix`.
  - `createAssetModel` / `updateAssetModel` / `deleteAssetModel`: kiểm `assertCan(ctx, 'assets')`; `deleteAssetModel` kiểm xem còn dòng trong `assets`, `stockItems`, `purchases` tham chiếu `modelId` không trước khi xoá.
- Đảm bảo `categories/actions.ts` và `models/actions.ts` đều có `'use server'` + `import '@/modules/registrations'` + `toActionResult` + `revalidatePath`.

- [ ] **Step 4: Chạy test xác nhận pass**

Run: `npx vitest run tests/integration/asset-catalog.test.ts tests/unit/architecture/modules.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/assets/ tests/integration/asset-catalog.test.ts
git commit -m "feat(assets): thêm API quản lý loại tài sản cố định và danh mục mẫu chuẩn"
```

---

### Task 3: Mở rộng `assets` & `stock` Server API (Nhập lô hàng loạt, Nhập kho vật tư từ lô, Thay thế tài sản)

**Files:**
- Modify: `src/modules/assets/server/assets/service.ts`
- Modify: `src/modules/assets/server/assets/actions.ts`
- Modify: `src/modules/assets/server/stock/service.ts`
- Modify: `src/modules/assets/index.ts`
- Modify: `src/modules/assets/actions.ts`
- Test: `tests/integration/assets.test.ts`

**Interfaces:**
- Consumes: `assetCategories`, `assetModels`, `assets`, `stockItems`, `stockLevels`, `stockMoves` từ `@/db`.
- Produces (`src/modules/assets/index.ts`):
  - `createAssetsBatchInTransaction(tx: DB, ctx: AccessContext, input: { facilityId: string; quantity: number; codePrefix?: string; name: string; category?: string; categoryId?: string | null; modelId?: string | null; brand?: string; model?: string; value?: number; purchaseId: string }): Promise<Asset[]>`
  - `listAssetsByPurchase(db: DB, ctx: AccessContext, purchaseId: string): Promise<Asset[]>`
  - `replaceAsset(db: DB, ctx: AccessContext, oldAssetId: string, input: { newAssetId: string; oldStatus: 'broken' | 'disposed'; reason?: string }): Promise<{ oldAsset: Asset; newAsset: Asset }>`
  - `getAssetReplacementHistory(db: DB, ctx: AccessContext, assetId: string): Promise<{ replacedFrom: Asset | null; replacedBy: Asset[] }>`
  - `receiveStockFromPurchaseInTransaction(tx: DB, ctx: AccessContext, input: { facilityId: string; modelId?: string | null; categoryId?: string | null; name: string; category?: string; unit?: string; quantity: number; purchaseCode: string }): Promise<{ stockItemId: string }>`
- Produces (`src/modules/assets/actions.ts`):
  - `replaceAssetAction`

- [ ] **Step 1: Thêm unit/integration test vào `tests/integration/assets.test.ts`**

Bổ sung các test:
1. **(Review Focus #3)** `createAssetsBatchInTransaction`: tạo sẵn `ML-0001` và `ML-0002`, gọi tạo lô `quantity: 3` với `codePrefix: 'ML'` → sinh đúng `ML-0003`, `ML-0004`, `ML-0005`, gắn `purchaseId`, `modelId`, `brand`, `model`, vị trí `unassigned`.
2. `receiveStockFromPurchaseInTransaction`: lần 1 tạo `stock_item` (gắn `modelId`, `categoryId`) + cộng kho `warehouse` lên `+10` + ghi `stock_moves`; lần 2 cùng `modelId` ở cùng cơ sở cộng dồn lên `+15` vào đúng `stock_item` đó.
3. **(Review Focus #4)** `replaceAsset`: máy cũ ở `room 201`, máy mới ở `warehouse` cùng cơ sở → máy cũ về `warehouse` với `status: 'broken'`, máy mới vào `room 201` với `replacedAssetId = oldAsset.id`; từ chối tự thay chính mình, khác cơ sở, hoặc máy mới đang ở phòng khác.

- [ ] **Step 2: Chạy test xác nhận fail**

Run: `npx vitest run tests/integration/assets.test.ts`
Expected: FAIL vì chưa có các hàm mới.

- [ ] **Step 3: Cài đặt trong `assets/service.ts`, `stock/service.ts`, `assets/actions.ts` và export**

- Mở rộng `createInput` / `updateInput` trong `assets/service.ts` hỗ trợ `categoryId`, `modelId`, `brand`, `locationNote`, `purchaseId`; khi có `modelId` tự điền `categoryId`, `category` (tên loại), `brand`, `model` nếu chưa truyền.
- Viết `createAssetsBatchInTransaction`: khoá row cơ sở (`FOR UPDATE`), tìm số thứ tự kế tiếp theo tiền tố `codePrefix` (lọc `LIKE '<PREFIX>-%'`, mặc định `'TS'` nếu trống) rồi bỏ qua mã đã tồn tại để sinh $N$ dòng `assets` và ghi audit.
- Viết `replaceAsset`: kiểm quyền `assets` trên cơ sở, khoá cả 2 tài sản, xác nhận cùng cơ sở, `newAsset.id !== oldAsset.id`, `newAsset.locationKind !== 'room'` và `newAsset.status !== 'disposed'`; chuyển `oldAsset` sang `oldStatus` (`broken` / `disposed`) tại `warehouse` của cơ sở (ghi `assetMoves` nếu đổi vị trí), chuyển `newAsset` vào vị trí hiện tại của `oldAsset` (ghi `assetMoves`), cập nhật `newAsset.replacedAssetId = oldAsset.id`, ghi audit.
- Viết `receiveStockFromPurchaseInTransaction` trong `stock/service.ts`: tìm `stock_items` theo `(facilityId, modelId)` nếu có `modelId` (hoặc theo `(facilityId, name)` nếu không), chưa có thì tạo mới; upsert `stock_levels` tại `warehouse` cộng `+quantity` và ghi `stock_moves` kèm lý do `Nhập kho từ lô ${purchaseCode}`.

- [ ] **Step 4: Chạy test xác nhận pass**

Run: `npx vitest run tests/integration/assets.test.ts tests/unit/architecture/modules.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/assets/ tests/integration/assets.test.ts
git commit -m "feat(assets): hỗ trợ sinh tài sản theo lô, cộng kho vật tư và thay thế tài sản"
```

---

### Task 4: Nâng cấp `short-term` & `purchasing` lên Lô mua hàng 1-N (`purchases`)

**Files:**
- Modify: `src/modules/short-term/server/cash-fund/asset-purchase.ts`
- Modify: `src/modules/short-term/index.ts`
- Modify: `src/modules/purchasing/domain/purchase-state.ts`
- Modify: `src/modules/purchasing/server/purchases/schemas.ts`
- Modify: `src/modules/purchasing/server/purchases/service.ts`
- Modify: `src/modules/purchasing/server/purchases/actions.ts`
- Modify: `src/modules/purchasing/index.ts`
- Modify: `src/modules/purchasing/actions.ts`
- Test: `tests/integration/purchasing.test.ts`
- Test: `tests/integration/cash-asset-purchase.test.ts`

**Interfaces:**
- Consumes: `createAssetsBatchInTransaction`, `receiveStockFromPurchaseInTransaction`, `moveAssetsInTransaction`, `listAssetsByPurchase`, `listAssetModels` từ `@/modules/assets`; `recordAssetPurchaseCash`, `updateAssetPurchaseCash`, `deleteAssetPurchaseCash` từ `@/modules/short-term`.
- Produces (`src/modules/short-term/index.ts`): `recordAssetPurchaseCash` / `updateAssetPurchaseCash` / `deleteAssetPurchaseCash` chấp nhận `purchaseId` (giữ tương thích `assetId` cho dữ liệu cũ).
- Produces (`src/modules/purchasing/index.ts`):
  - `PurchaseItem` (có `id`, `code`, `facilityId`, `modelId`, `categoryId`, `categoryName`, `brand`, `model`, `trackingGroup`, `quantity`, `expectedPrice`, `state`, `status`, `allocatedCount`, `stockItemId`, `summary`, `contacts`)
  - `createPurchase`, `updatePurchase`, `spendOnPurchase`, `updatePurchaseSpend`, `deletePurchaseSpend`, `receivePurchase`, `allocatePurchaseAssets(db, ctx, input: { purchaseId: string; assetIds?: string[]; to: Location; locationNote?: string; note?: string })`, `listPurchases`, `getPurchaseDetail`, `getPurchaseForAsset(db, ctx, assetId)`, `deletePurchase`.

- [ ] **Step 1: Viết test mới trong `tests/integration/purchasing.test.ts` và `tests/integration/cash-asset-purchase.test.ts`**

Kiểm thử các case:
1. Tạo lô 10 máy lạnh từ `modelId` (`room_asset`), tổng tiền 80.000.000đ, cọc 30.000.000đ + thanh toán 50.000.000đ vào quỹ tiền mặt → `receivePurchase` sinh đúng 10 dòng `assets` gắn `purchaseId`, phân bổ từng phần (3 cái vào 3 phòng, 7 cái vào kho) → `status` đổi từ `ordered` → `received` → `allocated` khi tất cả không còn `unassigned`.
2. Tạo lô 20 cây lau nhà (`stock`) → `receivePurchase` không sinh dòng `assets` mà cộng `+20` vào `stock_levels` ở kho cơ sở và trạng thái lô thành `received`/`allocated`.
3. **(Review Focus #2)** Gọi `receivePurchase` lần 2 trên cùng một lô → ném `ValidationError('Lô hàng đã nhập kho')`, số lượng `assets` và tồn kho `stock_levels` không tăng thêm.
4. `getPurchaseForAsset(db, ctx, assetId)` trả về đúng thông tin lô (số lượng cả lô 10 cái, nhà cung cấp, lịch sử thanh toán) khi truyền bất kỳ 1 trong 10 `assetId`.

- [ ] **Step 2: Chạy test xác nhận fail**

Run: `npx vitest run tests/integration/purchasing.test.ts tests/integration/cash-asset-purchase.test.ts`
Expected: FAIL

- [ ] **Step 3: Cập nhật `short-term/server/cash-fund/asset-purchase.ts` và viết lại `purchasing/server/purchases/*` theo bảng `purchases`**

- `asset-purchase.ts`: nhận `purchaseId` (hoặc fallback `assetId`), lưu vào `short_term_cash_transactions.purchase_id` (và `loadPurchaseTx` kiểm `row.purchaseId || row.assetId`).
- `purchasing/server/purchases/service.ts`:
  - `createPurchase`: nhận `modelId` (bắt buộc với đơn mới từ mẫu chuẩn, lấy `name`, `categoryId`, `brand`, `model`, `trackingGroup` từ mẫu; hoặc cho truyền `assetId` nếu gắn cho tài sản lẻ tạo trước chưa có lô), sinh mã `MH-0001`, tạo `purchases` + event `created` + `contact_links` (`entityType: 'purchase'`).
  - `receivePurchase`: khoá dòng `purchases`, kiểm `state === 'ordered'`, nếu `trackingGroup === 'stock'` gọi `receiveStockFromPurchaseInTransaction` và lưu `stockItemId`; ngược lại gọi `createAssetsBatchInTransaction` sinh `quantity` tài sản với `codePrefix` của loại và `purchaseId = purchase.id`.
  - `allocatePurchaseAssets`: lọc các tài sản thuộc `purchaseId` còn ở `unassigned` (theo danh sách `assetIds` chọn hoặc toàn bộ), gọi `moveAssetsInTransaction`, cập nhật `locationNote` nếu có và ghi event `allocated`.
  - `listPurchases` / `getPurchaseDetail`: tính `allocatedCount`, trả danh sách tài sản thuộc lô (`assets`) và thông tin tồn kho nếu là lô `stock`.
  - `getPurchaseForAsset(db, ctx, assetId)`: tìm `purchaseId` từ `assets.purchaseId` rồi trả về `getPurchaseDetail`.
- Cập nhật `actions.ts` và `index.ts` của `purchasing` + `short-term`.

- [ ] **Step 4: Chạy test xác nhận pass**

Run: `npx vitest run tests/integration/purchasing.test.ts tests/integration/cash-asset-purchase.test.ts tests/unit/architecture/modules.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/short-term/ src/modules/purchasing/ tests/integration/purchasing.test.ts tests/integration/cash-asset-purchase.test.ts
git commit -m "feat(purchasing): nâng cấp đơn mua hàng thành lô 1-N gắn mẫu chuẩn và quỹ tiền mặt"
```

---

### Task 5: Liên kết Bảo trì định kỳ (`maintenance_jobs.assetId`) với Hạ tầng

**Files:**
- Modify: `src/modules/maintenance/server/jobs/schemas.ts`
- Modify: `src/modules/maintenance/server/jobs/service.ts`
- Modify: `src/modules/maintenance/index.ts`
- Modify: `src/modules/maintenance/ui/job-form.tsx`
- Modify: `src/app/(app)/maintenance/page.tsx`
- Test: `tests/integration/maintenance.test.ts`

**Interfaces:**
- Consumes: `assets`, `assetCategories` từ `@/db`.
- Produces (`src/modules/maintenance/index.ts`):
  - `listMaintenanceForAsset(db: DB, ctx: AccessContext, assetId: string): Promise<Array<JobItem & { logs: JobLogItem[] }>>`
  - Mở rộng `jobInputSchema` / `JobItem` thêm `assetId: string | null` và `assetLabel: string | null`.

- [ ] **Step 1: Thêm test trong `tests/integration/maintenance.test.ts`**

Kiểm thử:
1. Tạo `maintenance_job` gắn `assetId` của thang máy cùng toà → lưu đúng `assetId`, trả `assetLabel` khi `listMaintenanceJobs`, và `listMaintenanceForAsset(db, ctx, assetId)` trả job kèm các lần làm đã ghi.
2. **(Review Focus #5)** Truyền `assetId` thuộc toà khác `facilityId` → ném `ValidationError('Thiết bị không thuộc toà đã chọn')`.

- [ ] **Step 2: Chạy test xác nhận fail**

Run: `npx vitest run tests/integration/maintenance.test.ts`
Expected: FAIL

- [ ] **Step 3: Cài đặt kiểm tra `assetId` cùng cơ sở, `listMaintenanceForAsset`, và thêm ô chọn thiết bị trong `job-form.tsx` + `maintenance/page.tsx`**

- Trong `maintenance/server/jobs/schemas.ts`: thêm `assetId: z.string().uuid().nullable().optional()`.
- Trong `maintenance/server/jobs/service.ts`: thêm `checkAsset(tx, facilityId, assetId)`, trả `assetLabel` trong `listMaintenanceJobs` / `getMaintenanceJob`, viết `listMaintenanceForAsset(db, ctx, assetId)`.
- Trong `maintenance/page.tsx` và `job-form.tsx`: truyền danh sách thiết bị hạ tầng theo cơ sở (`listAssets` lọc các tài sản thuộc nhóm `infrastructure` hoặc `locationKind = 'common'`) để chọn khi tạo/sửa lịch bảo trì ở cấp toà.

- [ ] **Step 4: Chạy test xác nhận pass**

Run: `npx vitest run tests/integration/maintenance.test.ts tests/unit/architecture/modules.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/maintenance/ src/app/\(app\)/maintenance/ tests/integration/maintenance.test.ts
git commit -m "feat(maintenance): gắn lịch bảo trì định kỳ với thiết bị hạ tầng"
```

---

### Task 6: Giao diện Cài đặt (`Loại tài sản`), `/assets` (4 tab + Mẫu chuẩn) & `/assets/[id]` (4 khối truy xuất tại chỗ)

**Files:**
- Create: `src/modules/assets/ui/category-settings.tsx`
- Create: `src/modules/assets/ui/model-list.tsx`
- Create: `src/modules/assets/ui/replace-dialog.tsx`
- Modify: `src/modules/assets/ui/asset-form.tsx`
- Modify: `src/modules/assets/ui/asset-edit-dialog.tsx`
- Modify: `src/modules/assets/ui/asset-table.tsx`
- Modify: `src/modules/assets/ui/assets-view.tsx`
- Modify: `src/modules/assets/ui.ts`
- Modify: `src/app/(app)/settings/page.tsx`
- Modify: `src/app/(app)/settings/settings-tabs.tsx`
- Modify: `src/app/(app)/assets/page.tsx`
- Modify: `src/app/(app)/assets/assets-page-client.tsx`
- Modify: `src/app/(app)/assets/[id]/page.tsx`
- Modify: `src/app/(app)/assets/[id]/asset-purchase-section.tsx`

**Interfaces:**
- Consumes: actions ở `@/modules/assets/actions`; `PurchaseDetailDialog`, `PurchaseFormDialog`, `PurchaseTimeline` ở `@/modules/purchasing/ui`; `listMaintenanceForAsset` ở `@/modules/maintenance`; `incidentsForAsset` ở `@/modules/leasing`.
- Produces (`src/modules/assets/ui.ts`): export thêm `CategorySettings`, `AssetModelRow`, `AssetCategoryRow`.

- [ ] **Step 1: Tạo `CategorySettings` (`src/modules/assets/ui/category-settings.tsx`) và gắn tab `Loại tài sản` vào `src/app/(app)/settings/page.tsx` + `settings-tabs.tsx`**

- Bảng nhóm theo 3 mục (`Tài sản phòng`, `Hạ tầng toà nhà`, `Vật tư / Dụng cụ`), popup thêm/sửa (Tên, Nhóm, Tiền tố mã, Ẩn/Hiện), nút xoá kèm xác nhận.

- [ ] **Step 2: Tạo `ModelList` (`src/modules/assets/ui/model-list.tsx`) và `ReplaceDialog` (`src/modules/assets/ui/replace-dialog.tsx`)**

- `ModelList`: bảng danh sách Mẫu chuẩn (Tên, Loại từ Cài đặt, Hãng, Model, Đơn vị, Giá tham khảo, Trạng thái), popup thêm/sửa/xoá.
- `ReplaceDialog`: chọn tài sản thay thế (từ kho / chưa xếp cùng cơ sở, trừ chính nó), chọn trạng thái máy cũ (`Hỏng` hoặc `Đã thanh lý`), nhập lý do, gọi `replaceAssetAction`.

- [ ] **Step 3: Nâng cấp `AssetForm`, `AssetEditDialog`, `AssetTable`, `AssetsView` và `/assets` page**

- `AssetsView`: 4 tab **Tài sản phòng** (lọc nhóm `room_asset`), **Hạ tầng** (lọc nhóm `infrastructure`), **Vật tư**, **Mẫu chuẩn**.
- `AssetTable`: hiển thị cột **Hãng / Model** dưới tên tài sản, hiển thị `locationNote` với hạ tầng, chip **Lô mua** (`purchaseCode` / `Lô N cái`) mở popup lô tại chỗ (hoặc `+ Mua` nếu chưa gắn).
- `AssetForm` / `AssetEditDialog`: chọn từ **Mẫu chuẩn** (tự điền loại, hãng, model, tên, giá) hoặc chọn **Loại** cố định từ Cài đặt (không còn input chữ tự do) + **Hãng** + **Model** + **Vị trí chi tiết** (hiện khi là Hạ tầng).

- [ ] **Step 4: Nâng cấp `/assets/[id]` (`page.tsx` & `asset-purchase-section.tsx`) hiện đủ 4 khối truy xuất tại chỗ**

1. **Nguồn gốc lô mua** (`AssetPurchaseSection` dùng `getPurchaseForAsset` — hiện mã lô, số lượng cả lô, nhà cung cấp, timeline thanh toán/nhập kho và nút **Thao tác lô** mở popup tại chỗ).
2. **Lịch sử sửa chữa (sự cố)** (render danh sách `incidents` đã truy vấn, kèm link mở chi tiết sự cố).
3. **Bảo trì định kỳ** (nếu có job từ `listMaintenanceForAsset`, hiển thị tên việc, chu kỳ, hạn kế tiếp và các lần làm gần đây).
4. **Lịch sử thay thế** (`getAssetReplacementHistory` — hiển thị máy trước đó / máy thay thế sau này + nút **Thay thế tài sản** mở `ReplaceDialog`).

- [ ] **Step 5: Kiểm tra tĩnh và test ranh giới kiến trúc**

Run: `npm run typecheck && npm run lint && npx vitest run tests/unit/architecture/modules.test.ts`
Expected: PASS (0 lỗi, 0 cảnh báo).

- [ ] **Step 6: Commit**

```bash
git add src/modules/assets/ src/app/\(app\)/settings/ src/app/\(app\)/assets/
git commit -m "feat(assets): thêm cài đặt loại tài sản, mẫu chuẩn, tab hạ tầng và truy xuất đầy đủ"
```

---

### Task 7: Giao diện Lô mua hàng (`/purchasing`) & Kiểm thử toàn bộ

**Files:**
- Modify: `src/modules/purchasing/ui/purchase-form.tsx`
- Modify: `src/modules/purchasing/ui/purchase-list.tsx`
- Modify: `src/modules/purchasing/ui/purchase-detail.tsx`
- Modify: `src/modules/purchasing/ui/purchase-edit.tsx`
- Modify: `src/modules/purchasing/ui/allocate-dialog.tsx`
- Modify: `src/modules/purchasing/ui/receive-dialog.tsx`
- Modify: `src/app/(app)/purchasing/page.tsx`
- Modify: `docs/architecture.md` (cập nhật mô tả `assets`, `purchasing`, `maintenance` nếu cần)

**Interfaces:**
- Consumes: `listAssetModels` từ `@/modules/assets`; `createPurchaseAction`, `updatePurchaseAction`, `receivePurchaseAction`, `allocatePurchaseAssetsAction`, `getPurchaseDetailAction` từ `@/modules/purchasing/actions`.

- [ ] **Step 1: Cập nhật `/purchasing/page.tsx` và `PurchaseFormDialog` / `PurchaseEditDialog`**

- Nạp danh sách **Mẫu chuẩn** (`listAssetModels`, chỉ `isActive = true`) truyền vào `PurchaseList` → `PurchaseFormDialog`.
- `PurchaseFormDialog`: chọn **Mẫu chuẩn** (PickerDialog tìm theo tên/hãng/model/loại) → tự điền Loại, Nhóm theo dõi, Hãng, Model, Tên, gợi ý `expectedPrice = quantity × defaultPrice`, cho sửa tổng giá tiền và số lượng, chọn Cơ sở & Nhà cung cấp.

- [ ] **Step 2: Cập nhật `PurchaseList`, `PurchaseDetailDialog`, `ReceiveDialog`, `AllocateDialog` cho lô 1-N**

- `PurchaseList`: mỗi dòng hiện rõ tên + Hãng/Model, mã lô, số lượng (`SL 10`), tiến độ phân bổ (`Đã xếp 3/10` hoặc `Vật tư +20 vào kho`), chip nhóm (`Tài sản phòng` / `Hạ tầng` / `Vật tư`).
- `ReceiveDialog`: hiển thị thông báo rõ sẽ *"tự sinh N tài sản mới"* (với `room_asset` / `infrastructure`) hoặc *"cộng +N vào kho Vật tư"* (với `stock`).
- `PurchaseDetailDialog`: hiện danh sách toàn bộ $N$ tài sản đã sinh trong lô (kèm link sang `/assets/[id]`, trạng thái vị trí) và nút **Phân bổ** mở `AllocateDialog` cho phép tick chọn nhiều tài sản chưa xếp để đưa vào Phòng / Kho / Khu chung (kèm ô `locationNote` nếu là Hạ tầng).

- [ ] **Step 3: Kiểm tra lại `npm run db:seed` & các test liên quan trong `tests/`**

Cập nhật `scripts/seed/` nếu seed cũ gọi trực tiếp `assetPurchases` để seed tương thích bảng `purchases` (giữ nguyên cờ `isDemo: true`).

- [ ] **Step 4: Chạy toàn bộ bộ kiểm tra (typecheck, lint, format, unit + integration tests)**

Run:
```bash
npm run format:check && npm run typecheck && npm run lint && npm test
```
Expected: toàn bộ test suite, lint (0 warnings), typecheck và format đều PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/purchasing/ src/app/\(app\)/purchasing/ scripts/ docs/architecture.md
git commit -m "feat(purchasing): hoàn thiện giao diện mua hàng theo lô và phân bổ nhiều tài sản"
```
