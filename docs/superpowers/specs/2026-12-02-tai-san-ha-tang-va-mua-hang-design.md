# Thiết kế: Chuẩn hoá Tài sản, Hạ tầng, Vật tư & Mua hàng theo lô

Ngày: 02/12/2026

## 1. Mục tiêu & Bối cảnh

Quy trình vận hành thực tế của Siris gồm 3 bước nối tiếp nhau:

1. **Chuẩn hoá danh mục trong Cài đặt:** loại tài sản được quản lý cố định trong `/settings` (không gõ tay tự do), chia rõ 3 nhóm:
   - **Tài sản phòng:** máy lạnh, tủ lạnh, TV, giường… — quản lý từng cái theo mã riêng, đưa vào bàn giao phòng.
   - **Hạ tầng toà nhà:** thang máy, camera, máy bơm, PCCC, wifi tầng… — quản lý từng thiết bị theo mã riêng kèm vị trí cụ thể, gắn bảo trì định kỳ, không đưa vào bàn giao phòng cho khách.
   - **Vật tư / Dụng cụ:** dụng cụ lau chùi, đồ vải, bóng đèn… — không cần theo dõi từng mã riêng, chỉ quản lý số lượng tại kho và vị trí.
2. **Chốt mẫu chuẩn trước khi mua:** quyết định rõ dùng tài sản gì, **hãng gì**, **model gì** (và giá tham khảo) trước khi đặt mua.
3. **Mua hàng theo lô & truy xuất vòng đời:** đặt mua một lô số lượng $N$ (ví dụ 10 máy lạnh Daikin FTKB25), ghi tổng giá tiền, nhà cung cấp, chi cọc/thanh toán từ Quỹ tiền mặt; khi nhập kho thì tự sinh $N$ tài sản riêng (nếu là Tài sản phòng / Hạ tầng) hoặc cộng $+N$ vào kho Vật tư (nếu là Vật tư / Dụng cụ). Trên mỗi tài sản cụ thể truy xuất được tại chỗ (không cần chuyển trang): **lô mua nào**, **lịch sử sửa chữa (sự cố)**, **bảo trì định kỳ** (với hạ tầng) và **lịch sử thay thế** (máy cũ ↔ máy mới).

Hiện trạng code đang vướng ở 3 điểm:
- `asset_purchases` đang gắn **1-1** với đúng 1 dòng `assets` (`asset_id` là khoá chính), nên một đơn mua lô 10 cái không thể tách thành 10 tài sản riêng hay cộng vào kho `stock_levels`.
- `assets.category` là chuỗi tự do chưa cố định trong `/settings`, `assets` chưa có cột `brand`, `assets.model` chưa hiện lên form, và chưa có danh mục **Mẫu chuẩn**.
- `maintenance_jobs` mới gắn tới `facility_id` / `room_id`, chưa gắn được tới thiết bị hạ tầng cụ thể; màn chi tiết tài sản chưa hiện khối sự cố sửa chữa và chưa có liên kết thay thế tài sản.

## 2. Phạm vi

### Mục tiêu (Goals)
- Quản lý **Loại tài sản** cố định trong `/settings` theo 3 nhóm (`room_asset`, `infrastructure`, `stock`).
- Quản lý **Mẫu chuẩn tài sản** (loại, hãng, model, tên hiển thị, đơn vị, giá tham khảo) để chọn khi tạo đơn mua hàng hoặc tạo tài sản.
- Nâng cấp **Mua hàng** thành **Lô mua hàng** (1 lô → $N$ tài sản hoặc $+N$ tồn kho vật tư), chi tiền quỹ gắn theo lô.
- Truy xuất ngay trên từng tài sản/hạ tầng: nguồn gốc lô mua, lịch sử sự cố sửa chữa, lịch sử bảo trì định kỳ (hạ tầng), và lịch sử thay thế (máy cũ ↔ máy mới).

### Ngoài phạm vi (Non-goals)
- Tính khấu hao kế toán theo kỳ.
- Quét mã vạch / QR phần cứng.
- Quản lý tồn kho vật tư tiêu hao theo hạn sử dụng hoặc lô nhập xuất FIFO.

### Điều cần tránh (Anti-goals)
- Không sinh hàng loạt mã tài sản riêng cho các món Vật tư / Dụng cụ (đồ vải, dụng cụ lau chùi).
- Không làm mất hoặc sai lệch dữ liệu `assets`, `stock_items`, `asset_purchases`, `short_term_cash_transactions` và `maintenance_jobs` hiện có.
- Không phá vỡ quy tắc tầng module (`assets` tầng 3, `maintenance` tầng 4, `purchasing` tầng 5).

## 3. Phương án đã cân nhắc

### Phương án A (Đã chọn): Chuẩn hoá 3 tầng — Loại (Cài đặt) → Mẫu chuẩn → Lô mua hàng (1-N)
- Tách `purchases` thành thực thể lô độc lập (có `id` riêng, `quantity`), liên kết 1-N xuống `assets.purchase_id` (tài sản phòng / hạ tầng) hoặc cộng số lượng vào `stock_levels` / `stock_moves` (vật tư / dụng cụ).
- Thêm `asset_categories` (quản lý trong Cài đặt) và `asset_models` (danh mục mẫu chuẩn hãng/model).
- Gắn `maintenance_jobs.asset_id` cho hạ tầng và `assets.replaced_asset_id` cho lịch sử thay thế.
- **Lý do chọn:** đúng với nghiệp vụ mua 1 lô $N$ cái, chi tiền một lần cho cả lô, nối thẳng được sang cả Tài sản lẫn Vật tư mà dữ liệu truy xuất ngược sạch sẽ.

### Phương án B (Loại): Giữ `asset_purchases` 1-1 và gom nhóm bằng `batch_id`
- Giữ `asset_purchases` khoá chính `asset_id`, thêm cột `batch_id` để gom nhiều dòng cùng lô.
- **Lý do loại:** chi tiền từ Quỹ tiền mặt cho cả lô 10 máy bị gượng (phải chia lẻ hoặc gắn vào 1 máy đại diện), khó xử lý khi chưa nhập kho, và không nối mượt sang kho Vật tư (`stock_levels`).

## 4. Thiết kế dữ liệu (Schema & Migration)

### 4.1. `asset_categories` (thuộc `assets`, quản lý tại `/settings`)
- `id`: `uuid` PK
- `name`: `text` not null unique (vd: `"Máy lạnh"`, `"Thang máy"`, `"Camera"`, `"Đồ vải"`, `"Dụng cụ lau chùi"`)
- `group`: `text` not null — `'room_asset' | 'infrastructure' | 'stock'` (ràng buộc `CHECK`)
- `codePrefix`: `text` not null default `''` (tuỳ chọn, vd `ML`, `TM`, `CAM` để gợi ý/sinh mã)
- `sortOrder`: `integer` not null default `0`
- `isActive`: `boolean` not null default `true`
- `createdAt`, `updatedAt`

### 4.2. `asset_models` (danh mục mẫu chuẩn, thuộc `assets`)
- `id`: `uuid` PK
- `categoryId`: `uuid` FK → `asset_categories.id` (`onDelete: 'restrict'`)
- `name`: `text` not null (tên chuẩn, vd `"Máy lạnh Daikin Inverter 1HP"`)
- `brand`: `text` not null default `''` (hãng, vd `"Daikin"`)
- `model`: `text` not null default `''` (model, vd `"FTKB25"`)
- `unit`: `text` not null default `'cái'` (đơn vị tính, đặc biệt hữu ích cho nhóm `stock` như `bộ`, `cái`, `chai`)
- `defaultPrice`: `integer` not null default `0`
- `note`: `text` not null default `''`
- `isActive`: `boolean` not null default `true`
- `createdAt`, `updatedAt`

### 4.3. Mở rộng `assets`
Giữ nguyên các cột cũ (`category`, `model`, `locationKind`, `locationId`, `facilityId`, `status`, …) để tương thích ngược; bổ sung:
- `categoryId`: `uuid` nullable FK → `asset_categories.id` (`onDelete: 'set null'`)
- `modelId`: `uuid` nullable FK → `asset_models.id` (`onDelete: 'set null'`)
- `brand`: `text` not null default `''`
- `locationNote`: `text` not null default `''` (vị trí chi tiết cho hạ tầng, vd `"Hầm xe"`, `"Hành lang tầng 3"`, `"Phòng kỹ thuật mái"`)
- `purchaseId`: `uuid` nullable (trỏ về `purchases.id` — ghi nguồn lô mua của tài sản)
- `replacedAssetId`: `uuid` nullable self-FK → `assets.id` (`onDelete: 'set null'` — máy này thay thế cho máy nào trước đó)

### 4.4. Mở rộng `stock_items`
- Bổ sung `categoryId` (`uuid` nullable FK → `asset_categories.id`) và `modelId` (`uuid` nullable FK → `asset_models.id`).
- Khi nhập kho một lô nhóm `stock`, hệ thống tự tìm `stock_items` khớp `(facilityId, modelId)` (hoặc tạo mới nếu cơ sở đó chưa có) rồi cộng số lượng vào `stock_levels` ở `warehouse` và ghi `stock_moves` kèm mã lô mua trong `reason`.

### 4.5. Lô mua hàng `purchases` & `purchase_events` (chuyển từ `asset_purchases` 1-1)
- `purchases`:
  - `id`: `uuid` PK
  - `code`: `text` not null unique (`MH-0001`, …)
  - `facilityId`: `uuid` not null FK → `facilities.id`
  - `modelId`: `uuid` nullable FK → `asset_models.id` (`onDelete: 'set null'`)
  - `categoryId`: `uuid` nullable FK → `asset_categories.id` (`onDelete: 'set null'`)
  - `name`: `text` not null
  - `brand`: `text` not null default `''`
  - `model`: `text` not null default `''`
  - `trackingGroup`: `text` not null default `'room_asset'` (`'room_asset' | 'infrastructure' | 'stock'`)
  - `quantity`: `integer` not null default `1` (`CHECK >= 1`)
  - `expectedPrice`: `integer` not null default `0` (**tổng giá tiền dự kiến của cả lô**)
  - `state`: `text` not null default `'ordered'` (`'ordered' | 'received'`)
  - `receivedOn`: `date` nullable
  - `receivedBy`: `uuid` nullable
  - `stockItemId`: `uuid` nullable (gắn nếu lô thuộc nhóm `stock` và đã nhập kho)
  - `note`: `text` not null default `''`
  - `createdBy`, `createdAt`, `updatedAt`
- `purchase_events`: tương tự `asset_purchase_events`, thay `assetId` bằng `purchaseId` FK → `purchases.id` (`onDelete: 'cascade'`).
- `short_term_cash_transactions`:
  - Hiện bảng có cột `assetId` và ràng buộc `short_term_cash_tx_purchase_check`: `((asset_id is null) = (purchase_kind is null)) and (purchase_kind is null or kind = 'cash_out')`.
  - Bổ sung cột `purchaseId` (`uuid` nullable, không khoá ngoại vì `short-term` tầng 4 không phụ thuộc `purchasing` tầng 5) và cập nhật `short_term_cash_tx_purchase_check` thành `(((purchase_id is not null or asset_id is not null) = (purchase_kind is not null)) and (purchase_kind is null or kind = 'cash_out'))` để dữ liệu cũ vẫn hợp lệ và giao dịch mới gắn theo `purchaseId`.
- `contact_links`: chuyển liên kết nhà cung cấp của đơn mua sang `entity_type = 'purchase'` với `entity_id = purchases.id`.
- **Migration dữ liệu cũ:** chuyển từng dòng `asset_purchases` sang `purchases` (giữ `id = asset_purchases.asset_id` hoặc sinh `id` mới và cập nhật `assets.purchase_id`, `short_term_cash_transactions.purchase_id`, `contact_links`, `asset_purchase_events` → `purchase_events`).

### 4.6. Mở rộng `maintenance_jobs`
- Thêm `assetId`: `uuid` nullable FK → `assets.id` (`onDelete: 'set null'`) cùng index để trang chi tiết hạ tầng truy vấn trực tiếp các lịch bảo trì định kỳ của thiết bị đó.

## 5. Luồng nghiệp vụ & Giao diện

### 5.1. Cài đặt (`/settings` → tab `Loại tài sản`)
- Danh sách các loại tài sản, nhóm rõ theo 3 mục: **Tài sản phòng**, **Hạ tầng toà nhà**, **Vật tư / Dụng cụ**.
- Thêm / Sửa: Tên loại, Nhóm, Tiền tố mã (với 2 nhóm tài sản theo dõi từng món), Trạng thái bật/tắt.
- Loại đã có mẫu hoặc tài sản đang dùng thì không cho xoá, chỉ cho tắt (`isActive = false`).

### 5.2. Danh mục Mẫu chuẩn & Trang Tài sản (`/assets`)
- Trên `/assets` bố trí tab rõ ràng: **Tài sản phòng**, **Hạ tầng**, **Vật tư**, **Mẫu chuẩn**.
- **Tab Mẫu chuẩn:** tạo/sửa mẫu (`Loại tài sản` chọn từ Cài đặt, `Hãng`, `Model`, `Tên hiển thị`, `Đơn vị`, `Giá tham khảo`).
- **Tab Tài sản phòng & tab Hạ tầng:**
  - Hiển thị cột: Mã, Tên + Hãng/Model, Loại, Vị trí (hạ tầng hiện toà + `locationNote`), Tình trạng, Giá trị, chip **Lô mua** (bấm mở popup chi tiết lô tại chỗ không chuyển trang).
  - Form thêm/sửa tài sản: chọn từ **Mẫu chuẩn** (tự điền loại, hãng, model, tên, giá) hoặc chọn loại cố định từ Cài đặt + nhập hãng/model; với nhóm Hạ tầng mặc định vị trí `common` và hiện ô nhập **Vị trí chi tiết** (vd *"Hầm xe"*, *"Tầng 3"*).
- **Trang chi tiết `/assets/[id]` (và thao tác nhanh tại chỗ):** hiển thị đầy đủ 4 khối:
  1. **Nguồn gốc lô mua:** mã lô, ngày nhập, số lượng cả lô (vd `Lô 10 cái`), tổng tiền lô, nhà cung cấp, nút mở popup thao tác lô tại chỗ (hoặc nút gắn lô nếu tạo lẻ).
  2. **Lịch sử sửa chữa (sự cố):** liệt kê toàn bộ `incidents` gắn với tài sản/hạ tầng đó (ngày, tiêu đề, trạng thái, người xử lý, chi phí).
  3. **Bảo trì định kỳ:** hiển thị các `maintenance_jobs` gắn `asset_id` (lịch chu kỳ, hạn kế tiếp, các lần đã làm gần đây).
  4. **Lịch sử thay thế:** hiển thị tài sản đã thay thế trước đó (nếu có `replacedAssetId`) và tài sản thay thế sau này (nếu có tài sản khác trỏ `replacedAssetId` về máy này), kèm nút **Thay thế tài sản**: chọn một tài sản thay thế sẵn có (ở `warehouse` / `unassigned`) → chuyển máy cũ sang trạng thái `broken` (hoặc `disposed`) về `warehouse`, đưa máy mới vào đúng vị trí/phòng của máy cũ và lưu `replacedAssetId = oldAsset.id` trong một transaction.

### 5.3. Trang Mua hàng (`/purchasing`)
- **Tạo lô mua hàng:**
  - Chọn **Mẫu chuẩn** (hoặc tạo nhanh mẫu mới) → tự điền Loại, Nhóm theo dõi, Hãng, Model, Tên, Giá tham khảo.
  - Nhập **Số lượng**, **Tổng giá dự kiến** (mặc định gợi ý `số lượng × giá tham khảo`, cho sửa tay), **Cơ sở**, **Nhà cung cấp**.
- **Chi tiền:** đặt cọc / thanh toán từ Quỹ tiền mặt gắn với lô (giữ nguyên luồng đối soát với `short-term`).
- **Nhập kho lô:**
  - Nếu lô thuộc nhóm **Tài sản phòng** hoặc **Hạ tầng**: tự động sinh $N$ bản ghi `assets` (mã nối tiếp theo tiền tố của loại hoặc mã lô, gắn `purchaseId`, `modelId`, `categoryId`, `brand`, `model`, vị trí ban đầu `unassigned`, đơn giá tham chiếu `round(expectedPrice / quantity)`). Sau khi nhập kho, popup chi tiết lô liệt kê đủ $N$ tài sản thuộc lô và hỗ trợ **Phân bổ hàng loạt** (chọn nhiều tài sản trong lô đưa vào Kho / Khu chung / từng Phòng kèm `locationNote` nếu là Hạ tầng).
  - Nếu lô thuộc nhóm **Vật tư / Dụng cụ (`stock`)**: tự động cộng $+N$ vào `stock_levels` ở `warehouse` của cơ sở và ghi `stock_moves` với lý do gắn mã lô mua.

### 5.4. Bảo trì định kỳ & Bàn giao phòng
- **Bảo trì định kỳ (`/maintenance`):** form tạo/sửa công việc định kỳ thêm ô chọn **Hạ tầng / Thiết bị** (lọc theo cơ sở đang chọn, nhóm Hạ tầng).
- **Bàn giao phòng (`handovers`):** tiếp tục chỉ lấy tài sản đang đặt tại `room`; tài sản Hạ tầng nằm ở `common` nên tự động tách khỏi biên bản bàn giao phòng cho khách.

## 6. Kiến trúc & Ranh giới module

Tuân thủ `MODULE_TIERS` trong `eslint.config.mjs`:
- **Tầng 3 (`assets`):** sở hữu `asset_categories`, `asset_models`, `assets`, `asset_moves`, `stock_*`. Export CRUD loại tài sản, mẫu chuẩn, thay thế tài sản, `createAssetsBatchInTransaction`, `receiveStockFromPurchaseInTransaction`.
- **Tầng 4 (`maintenance`, `leasing`, `short-term`):**
  - `maintenance` (tầng 4) được phép đọc `assets` (tầng 3) và lưu `maintenance_jobs.asset_id`.
  - `short-term` (tầng 4) mở rộng hàm ghi/sửa/xoá khoản chi theo `purchaseId` cho `purchasing` gọi.
- **Tầng 5 (`purchasing`):** sở hữu `purchases`, `purchase_events`; gọi API của `assets` (tầng 3), `short-term` (tầng 4), `contacts` (tầng 2).
- **Ghép giao diện tại route (`src/app/(app)/assets/**` và `src/app/(app)/settings/**`):** giữ nguyên nguyên tắc UI của `assets` không import `purchasing` hay `maintenance`; việc nhúng popup lô mua và lịch bảo trì vào `/assets` và `/assets/[id]` thực hiện ở lớp route `src/app/(app)/assets/**`.

## 7. Phần để lại cho bước lập kế hoạch

- Quy tắc chi tiết sinh mã tự động cho $N$ tài sản khi nhập kho lô (tránh trùng mã khi tạo song song).
- Chiến lược backfill dữ liệu `assets.category` (chuỗi cũ) và `stock_items.category` sang `asset_categories` khi chạy migration.
- Danh sách migration Drizzle, file test integration/unit mới và cập nhật `npm run db:seed` (đặt cờ `isDemo` đúng quy ước, không để lại dữ liệu test trong DB chính).
