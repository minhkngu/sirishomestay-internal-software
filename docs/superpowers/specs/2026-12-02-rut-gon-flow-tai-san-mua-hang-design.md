# Thiết kế: Rút gọn Flow Tài sản, Vật tư & Mua hàng

Ngày: 02/12/2026

## 1. Mục tiêu & Bối cảnh

Luồng vận hành thực tế của Siris đi theo **3 bước tách bạch, 1 chiều**:

1. **Danh mục sản phẩm** (*Loại* → *Dòng sản phẩm*, vd *Máy lạnh* → *Máy lạnh Daikin*, *Máy lạnh Toshiba*; *Đồ vải* → *Bộ ga giường*) — **chưa gắn nhà cung cấp, chưa gắn phòng**.
2. **Mua hàng (`/purchasing`)** — chọn sản phẩm (*Máy lạnh Toshiba*), chọn **Nhà cung cấp A hoặc B**, số lượng, tổng giá, cơ sở nhận (hoặc *Mua chung*), chi tiền từ Quỹ tiền mặt → **Nhập kho**.
3. **Tài sản & Vật tư (`/assets`)** — hàng về kho rồi mới **phân bổ vào Phòng nào / Khu chung (Hạ tầng) / để Kho**.

Hiện trạng code đang bị chắp vá do chồng nhiều đời thiết kế lên nhau:
- Phải sang `/settings` tạo Loại tài sản trước rồi mới tạo được sản phẩm / tài sản / lô mua.
- Schema chia 3 nhóm (`room_asset` / `infrastructure` / `stock`) nhưng UI Cài đặt chỉ có checkbox 2 nhóm, buộc code phải suy đoán ngược `infrastructure` từ `locationKind === 'common'`.
- Vật tư (`stock_items`) tách rời khỏi Danh mục sản phẩm; Mua hàng phải trộn 2 danh sách rồi dò lại theo chuỗi tên khi nhập kho.
- Luồng gắn ngược Tài sản ↔ Lô mua bị lặp ở 4 chỗ (Edit, Detail, PurchaseForm, PurchaseDetail), làm trang `/assets` phải bọc qua `AssetsPageClient` để nhúng popup của `purchasing`.
- Mở `/assets` mặc định nhảy vào tab Danh mục (ẩn nút Thêm tài sản), tách 2 dropdown Tình trạng (`condition`) và Trạng thái (`status`) dễ chọn lệch, tạo vật tư phải mở 2 dialog mới có số lượng.
- Còn 2 bảng legacy không dùng (`asset_purchases`, `asset_purchase_events`) và N+1 `placeName()` ở trang chi tiết tài sản.

## 2. Sơ đồ luồng mới

```mermaid
flowchart LR
  subgraph Cat["1. Danh mục sản phẩm"]
    M["Loại: Máy lạnh\n• Máy lạnh Daikin\n• Máy lạnh Toshiba\n\nLoại: Đồ vải\n• Bộ ga giường"]
  end

  subgraph Buy["2. Mua hàng (/purchasing)"]
    PO["Tạo lô mua\n• Chọn: Máy lạnh Toshiba\n  (hoặc + Tạo mới ngay tại chỗ)\n• Chọn NCC: A hoặc B\n• SL, tổng giá, cơ sở (tuỳ chọn)"]
    Pay["Chi cọc / Thanh toán\n(Quỹ tiền mặt)"]
    Recv["Nhập kho"]
    PO --> Pay
    PO --> Recv
  end

  subgraph Ops["3. Tài sản & Vật tư (/assets)"]
    A["Tab 1 (mặc định): Tài sản\n(từng chiếc có mã riêng)\nChưa xếp → Phân bổ:\n• Phòng → vào bàn giao\n• Khu chung → Hạ tầng/bảo trì\n• Kho → dự phòng"]
    S["Tab 2: Vật tư\n(theo số lượng)\nKho ↔ Phòng / Khu chung"]
  end

  M -->|"Chọn sản phẩm để mua"| PO
  Recv -->|"Kiểu: Từng chiếc\n(sinh N tài sản Chưa xếp)"| A
  Recv -->|"Kiểu: Số lượng\n(cộng +N vào kho cơ sở)"| S
```

## 3. Các thay đổi cốt lõi

### 3.1. Danh mục sản phẩm thống nhất (bỏ bắt buộc tạo Loại ở Cài đặt)
- Gom cả **Tài sản** lẫn **Vật tư** về chung 1 Danh mục sản phẩm (`asset_models`).
- Khi tạo sản phẩm (trong tab **Danh mục** hoặc bấm `+ Tạo sản phẩm mới` ngay trong popup **Mua hàng**), ô **Loại** là combobox: chọn từ các loại đã có (*Máy lạnh*, *Tủ lạnh*, *Đồ vải*…) hoặc **gõ tên loại mới ngay tại chỗ** (backend tự tạo `asset_categories` nếu chưa tồn tại, không bắt nhảy sang `/settings`).
- Mỗi sản phẩm chỉ chọn **2 kiểu quản lý**:
  - `asset` — **Tài sản (từng chiếc có mã riêng)**
  - `stock` — **Vật tư (theo số lượng)**
- Bỏ phân tách cứng `room_asset` vs `infrastructure` ở Loại/Mẫu: vị trí khi phân bổ (`Phòng` vs `Khu chung`) tự quyết định tài sản đó là tài sản phòng (vào biên bản bàn giao) hay hạ tầng toà nhà (gắn vị trí chi tiết & bảo trì định kỳ).
- Tab *Loại tài sản* trong `/settings` không còn là bước bắt buộc trước khi dùng; chỉ giữ vai trò đổi tên / đặt tiền tố mã nếu cần dọn chuẩn.

### 3.2. Luồng Mua hàng 1 chiều (`/purchasing`)
- **Tạo lô mua:** chọn sản phẩm từ Danh mục (hoặc `+ Tạo sản phẩm mới` ngay tại chỗ), chọn **Nhà cung cấp**, số lượng, tổng giá dự kiến, cơ sở (hoặc *Mua chung — chưa gắn cơ sở*), ghi chú.
- **Chi tiền:** ghi đặt cọc / thanh toán từ Quỹ tiền mặt (giữ nguyên).
- **Nhập kho:**
  - Nếu là *Mua chung*, chọn cơ sở nhận hàng lúc nhập kho.
  - Kiểu `asset`: tự sinh `N` tài sản riêng ở trạng thái `Chưa xếp` (`unassigned`).
  - Kiểu `stock`: cộng `+N` vào Kho cơ sở khớp theo `modelId` (không dò lại theo chuỗi tên).
- **Phân bổ:** phân bổ tài sản `Chưa xếp` sang Phòng / Khu chung / Kho ngay trong popup lô mua hoặc tại trang `/assets`.
- **Cắt bỏ gắn ngược 2 chiều:**
  - Bỏ dropdown gắn tay `purchaseId` ở `AssetEditDialog`, `PurchaseDetailDialog` và `AssetPurchaseSection`.
  - Bỏ nút *Tạo đơn mua hàng* từ tài sản có sẵn.
  - Trên Tài sản chỉ hiện badge/link **chỉ đọc** tới lô mua sinh ra nó (`/purchasing?open=<id>`).
  - Xóa wrapper `AssetsPageClient` nhúng popup `purchasing` ngược vào `/assets`.

### 3.3. Trang Tài sản (`/assets`)
- Đổi thứ tự tab và tab mặc định:
  1. **Tài sản** *(mặc định mở)* — danh sách từng chiếc, lọc theo Cơ sở, Vị trí (*Chưa xếp / Kho / Khu chung / từng Phòng*), Loại, Trạng thái; chọn nhiều để Phân bổ / Đổi vị trí hàng loạt; nút `+ Thêm tài sản` (cho đồ có sẵn từ trước) luôn hiện ngay khi mở trang.
  2. **Vật tư** — tồn kho theo vị trí; nút `+ Thêm vật tư` gộp thành **1 dialog duy nhất** (chọn sản phẩm vật tư hoặc gõ mới, cơ sở, vị trí mặc định *Kho*, và **số lượng ban đầu**).
  3. **Danh mục** — quản lý danh sách sản phẩm chuẩn (*Máy lạnh Daikin*, *Máy lạnh Toshiba*, *Bộ ga giường*…), gom/lọc theo Loại.

### 3.4. Hợp nhất Trạng thái tài sản (1 trường duy nhất)

```mermaid
stateDiagram-v2
  [*] --> Tốt: Nhập kho / Tạo mới
  Tốt --> Trầy_xước: Hao mòn
  Trầy_xước --> Tốt: Khắc phục
  Tốt --> Hỏng: Sự cố / Bàn giao
  Trầy_xước --> Hỏng: Sự cố / Bàn giao
  Hỏng --> Tốt: Sửa xong
  Tốt --> Đã_thanh_lý: Thanh lý
  Trầy_xước --> Đã_thanh_lý: Thanh lý
  Hỏng --> Đã_thanh_lý: Thanh lý
```

- Trên UI (bảng, bộ lọc, popup Sửa) chỉ có **1 trường `Trạng thái`** gồm 4 giá trị: `Tốt`, `Trầy xước`, `Hỏng`, `Đã thanh lý`.
- Backend (`updateAsset`) đồng bộ 2 cột DB (`condition` + `status`) trong **1 transaction duy nhất** (giữ nguyên tương thích 100% với `handovers` đọc `assets.condition` và `assets.status !== 'disposed'`):
  - `Tốt` → `condition = 'Tốt'`, `status = 'in_use'`
  - `Trầy xước` → `condition = 'Trầy xước'`, `status = 'in_use'`
  - `Hỏng` → `condition = 'Hư'`, `status = 'broken'`
  - `Đã thanh lý` → `status = 'disposed'` (ghi log di chuyển *"Thanh lý"*)

## 4. Tác động kỹ thuật & Phạm vi giữ nguyên

- **Schema & Migration:**
  - Gỡ 2 bảng legacy không còn dùng: `asset_purchases`, `asset_purchase_events` trong `src/db/schema/purchasing.ts`.
  - Rút `asset_categories.group` và `purchases.tracking_group` từ 3 giá trị (`room_asset | infrastructure | stock`) xuống 2 giá trị (`asset | stock`) kèm migration dữ liệu cũ (`room_asset` / `infrastructure` → `asset`).
- **Tối ưu truy vấn:**
  - Trang `src/app/(app)/assets/page.tsx`: bỏ fetch `purchases` và `contacts` không cần thiết.
  - Trang `src/app/(app)/assets/[id]/page.tsx`: bỏ vòng lặp N+1 `placeName()`, tra tên phòng/cơ sở từ `Map` đã tải sẵn.
- **Không ảnh hưởng các module khác:** Hợp đồng, Bàn giao (`handovers`), Sự cố (`incidents`), Bảo trì định kỳ (`maintenance_jobs.asset_id`), Thay thế tài sản (`replacedAssetId`), và Quỹ tiền mặt (`short_term_cash_transactions.purchase_id`).
