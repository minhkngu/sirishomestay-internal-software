# Xem thử quyền (sandbox) — thiết kế

Trạng thái: đã duyệt (21/12/2026). Ngày: 21/12/2026. Nhánh: `feat/quyen-tai-chinh`.

## 1. Mục đích

Admin muốn biết từng tài khoản thấy và làm được gì mà không phải đăng nhập lại hay đổi mật khẩu, và không sợ làm hỏng dữ liệu thật. Vì vậy cần một chế độ **Xem thử quyền**: admin chọn một tài khoản, cả app chạy với quyền và cơ sở của tài khoản đó, thao tác chạy thật nhưng không lưu gì vào DB.

Nguồn: yêu cầu của người dùng trong phiên (xem nhanh quyền của mọi tài khoản, đổi nhanh, chỉ admin, mọi thay đổi không lưu DB). Đã chọn hướng "chạy thật rồi rollback".

## 2. Mục tiêu, không phải mục tiêu, điều không được xảy ra

**Mục tiêu**
- Chỉ admin thật dùng được; vào, đổi tài khoản, thoát chỉ vài cú bấm.
- Xem toàn bộ app (menu, trang, nút, lỗi "không đủ quyền") đúng như tài khoản đó.
- Thao tác ghi chạy trọn qua service và kiểm quyền thật, giao diện báo thành công như thật, nhưng không để lại gì.
- Chỉnh tạm các ô quyền và cơ sở của tài khoản đang xem để thử "nếu thêm quyền X thì sao", không lưu.

**Không phải mục tiêu**
- Không đăng nhập thay người khác: phiên Supabase của admin giữ nguyên.
- Không theo được chuỗi nhiều bước (lập phiếu xong rồi duyệt đúng phiếu đó), vì mỗi thao tác bị huỷ riêng.
- Không áp dụng cho Telegram Mini App, API route và tác vụ hẹn giờ.
- Không ghi nhật ký các thao tác trong lúc thử (chúng bị huỷ cùng giao dịch).

**Điều không được xảy ra (dù tính năng vẫn chạy)**
- Một dòng ghi nào đi vào DB thật khi đang xem thử.
- Một tin Telegram, tệp tải lên, đổi mật khẩu, khoá hay tạo tài khoản thật phát sinh khi đang xem thử.
- Người không phải admin kích hoạt được chế độ này.

## 3. Cách tiếp cận đã cân nhắc

| Cách | Ưu | Nhược | Kết quả |
|---|---|---|---|
| 1. Chạy thật rồi rollback | Thử trọn một thao tác, thấy màn hình sau khi lưu, thấy đúng lỗi kiểm quyền của service | Không theo được chuỗi nhiều bước; cần chặn tác dụng phụ ngoài DB | **Đã chọn** |
| 2. Chặn ghi, báo "đã qua kiểm quyền, không lưu" | Đơn giản, ít rủi ro lỗi | Không thấy màn hình sau khi lưu | Không chọn |
| 3. DB sao chép riêng cho sandbox | Theo được chuỗi nhiều bước | Nặng, dữ liệu lệch với bản thật, tốn vận hành | Không chọn |

Cập nhật 22/12/2026 (người dùng chốt lại): bấm nút **Xem thử quyền** (cạnh nút **Thêm người dùng**) trong mục **Người dùng** là vào thẳng xem thử; đổi tài khoản và chỉnh quyền bằng dropdown ngay trên thanh xem thử, không có trang bảng riêng.

## 4. Thiết kế

### 4.1 Giao diện

- Mục **Người dùng** có thêm nút **Xem thử quyền** (cạnh **Thêm người dùng**), chỉ admin thấy. Bấm nút là vào xem thử ngay như tài khoản đầu danh sách đang hoạt động (không phải bản thân admin), không chuyển trang.
- Chỉnh tạm quyền ở ô **Quyền** trên thanh: mở ra một dropdown gồm ô chọn **vai trò mẫu**, nút bật tắt từng **cơ sở**, và **bảng quyền mặc định** (`permission-grid.tsx`: cột Xem, Sửa, Xoá, tick là xong). Đổi gì cũng áp dụng ngay, có nút **Về quyền gốc**. Admin đích có toàn quyền nên không chỉnh được.
- Khi đang xem thử, mọi trang hiện một **thanh xem thử** ở trên cùng: "Xem thử: [dropdown tài khoản] [Quyền ▾] [Thoát]". Dropdown tài khoản liệt kê mọi tài khoản đang hoạt động (trừ admin đang đăng nhập); chọn là đổi ngay và ở nguyên trang đang xem. Thanh có ở mọi trang nên admin vẫn đổi người, thoát được dù tài khoản đang xem không có quyền Người dùng.
- Danh sách tài khoản, vai trò và cơ sở của thanh, cùng các thao tác vào, đổi, thoát, luôn đọc và kiểm bằng **quyền thật** của admin, không dùng quyền đang giả lập.

### 4.2 Trạng thái và ngữ cảnh quyền

- Trạng thái nằm trong cookie httpOnly của admin: `{ targetUserId, permissions?, facilityIds? }` (hai trường sau có khi admin đã chỉnh tạm). Không lưu DB.
- `getAccessContext()` đọc phiên thật trước. Chỉ khi người thật là admin và cookie hợp lệ mới trả ngữ cảnh giả lập; còn lại bỏ qua cookie. Cookie hỏng hoặc trỏ tới tài khoản không còn dùng được thì bỏ qua và dùng quyền thật (Next không cho sửa cookie lúc dựng trang, nên cookie cũ để nguyên, vô hại, và bị xoá khi Thoát hoặc ghi đè ở lần Xem như kế tiếp).
- Ngữ cảnh giả lập: `userId`, `email`, `fullName`, `isAdmin` của tài khoản đích (để "phiếu của tôi", "lịch của tôi" hiện dữ liệu của họ); `permissions`, `facilityIds` lấy của tài khoản đích hoặc bản chỉnh tạm. Thêm trường tuỳ chọn `sandbox: { realUserId, realName }` vào `AccessContext` để giao diện và các điểm chặn nhận biết.
- Xem như một tài khoản admin thì vẫn là admin (đúng với tài khoản đó).
- Mỗi lần bắt đầu xem thử ghi một dòng nhật ký thật ("A xem thử như B"); đây là lựa chọn của tôi, vì admin đang đọc dữ liệu theo danh nghĩa người khác.

### 4.3 Rollback

- Thêm một `AsyncLocalStorage` giữ giao dịch hiện hành. Proxy `db` trong `src/db/client.ts`: nếu đang có giao dịch thì trả về giao dịch, không thì dùng kết nối chung. Mọi file đã import `db` (khoảng 230 file) tự chạy theo, không cần sửa. Giao dịch lồng bên trong service thành savepoint.
- Chỗ bọc: `toActionResult` (`src/lib/action-result.ts`); cả 44 file `actions.ts` đều dùng nó. Khi đang xem thử: mở giao dịch, chạy `fn`, giữ kết quả, rồi ném một lỗi riêng để rollback, bắt lại và trả kết quả bình thường. Lỗi nghiệp vụ (không đủ quyền, dữ liệu sai) vẫn đi qua đường cũ.
- `src/lib` không import ngược module `platform`: nối bằng cơ chế đăng ký sẵn có (`register*` trong `src/modules/registrations.ts`).
- Chạy trên Supabase pooler dạng transaction: một giao dịch giữ một kết nối trong suốt thao tác, chấp nhận được với `max: 3`.
- Hệ quả đã biết: số thứ tự tự tăng (sequence) vẫn nhảy, không ảnh hưởng dữ liệu.

### 4.4 Chặn tác dụng phụ ngoài DB (rollback không cứu được)

| Điểm | Khi đang xem thử |
|---|---|
| Gửi Telegram (3 chỗ gọi `api.telegram.org` trong `telegram-notifications.ts`) | Bỏ qua, coi như đã gửi |
| Lưu trữ tệp (`getStorage()` trong `platform/server/storage`) | Ghi, xoá, chép thành thao tác rỗng; đọc vẫn đọc thật |
| Tạo tài khoản, đặt mật khẩu, xoá tài khoản (`users/server/users/actions.ts`, gọi `auth.admin`) | Từ chối: "Không dùng được khi đang xem thử" |

Tin Telegram xếp hàng trong DB (bảng, pg_cron) an toàn vì nằm trong giao dịch bị huỷ.

### 4.5 Kiểm thử (viết, chưa chạy, theo quy trình repo)

- Unit: dựng ngữ cảnh giả lập từ cookie; cookie của người không phải admin bị bỏ qua; chỉnh tạm không ảnh hưởng quyền gốc.
- Integration (PGlite): thao tác ghi qua `toActionResult` khi xem thử trả thành công nhưng bảng không đổi; lỗi nghiệp vụ vẫn trả đúng thông báo; nhánh chặn Telegram, tệp, tài khoản.
- Ca e2e cho luồng admin vào, đổi, thoát nằm trong danh sách ca cần làm; chỉ chạy khi chuẩn bị PR.

## 5. Phần để người làm quyết

- Giao diện của `StorageAdapter` (để đặt lớp bọc "ghi rỗng").
- Có action nào gọi `toActionResult` mà không gọi `getAccessContext()` trước không (cần để xác định đang xem thử); nếu có thì lấy trạng thái xem thử qua một hàm riêng có cache theo request.
- Rà các trang có **ghi khi render** (cập nhật "đã xem", đồng bộ tên Telegram...). Những chỗ này nằm ngoài `toActionResult` nên sẽ ghi thật. Phải chặn chúng khi đang xem thử và kể ra danh sách.
- Vị trí đặt mã theo `docs/architecture.md`: trạng thái xem thử, rollback và chặn tác dụng phụ ở `platform` (tầng 1); thanh xem thử, nút vào xem thử và thao tác vào, đổi, thoát ở `users` (tầng 2). Hỏi lại nếu phải vượt ranh giới module.
- Tên route, cách đặt tên cookie, thông điệp và nhãn giao diện (tiếng Việt).

## 6. Rủi ro

- Một đường ghi mà tôi chưa thấy (render-time, API route do admin gọi) sẽ lưu thật. Biện pháp: rà trước khi làm (mục 5) và thử bằng cách chạy mọi thao tác chính ở chế độ xem thử rồi so DB trước và sau.
- Người dùng tưởng chuỗi nhiều bước dùng được. Biện pháp: ghi rõ ở ô **Quyền** trên thanh xem thử: "Mỗi thao tác được huỷ riêng; không dùng để thử chuỗi nhiều bước".
