# Chấm công theo vị trí

## Mục tiêu
Nhân viên bấm **Vào ca** và **Ra ca** ngay trên web hoặc mini app Telegram. App lấy vị trí GPS, đối chiếu với toạ độ cơ sở và ca đã xếp, rồi **tự ghi giờ vào, giờ ra** vào bảng công (`hr_attendance`). Không có bước duyệt.

## Không làm
- Duyệt phiếu qua Telegram hoặc web: người dùng đã bỏ, giờ ghi thẳng vào công.
- Chấm công không theo ca: đã bỏ, chưa có ca thì nhân viên phải chọn một mẫu ca.
- Theo dõi vị trí liên tục: chỉ lấy một lần khi bấm.

## Luồng
1. Nhân viên mở **Lịch & chấm công của tôi** (`/my-schedule`); thẻ chấm công nằm trên cùng.
2. Thẻ hiện ca đang áp dụng (giờ ca, tên ca) và nút **Vào ca**. Bấm thì trình duyệt xin vị trí.
3. Server kiểm: hồ sơ nhân sự, ca trong khung giờ cho phép, vị trí trong bán kính của một cơ sở nhân viên được phân công. Hợp lệ thì tạo bản ghi công `kind = shift`, `shiftId`, `actualStart = bây giờ`, `source = checkin`, kèm vị trí.
4. Có bản ghi mở (đã vào, chưa ra) thì nút thành **Ra ca**; cùng cách kiểm vị trí; ghi `actualEnd`.
5. Không có ca trong khung: thẻ liệt kê các mẫu ca đang dùng mà khung chấm công đang mở (ca của hôm nay, hoặc ca qua đêm của hôm qua). Nhân viên bắt buộc chọn một mẫu rồi mới bấm **Vào ca**; hệ thống tạo ca từ mẫu đó (ghi chú "Nhân viên tự chọn ca khi chấm công", có ghi nhật ký) và chấm công như ca đã xếp. Sau khi vào ca nhân viên không đổi được ca, chỉ quản trị viên (quyền lịch ca) sửa. Mẫu ngoài khung hoặc đã ngừng dùng bị từ chối; không có mẫu nào trong khung thì thẻ báo "Chưa có ca để chấm công" và không có nút Vào ca, nhân viên báo quản trị xếp ca.

## Quy tắc
- **Khung giờ** (chỉnh ở Cài đặt → Nhân sự → Chấm công theo vị trí): bấm Vào ca được từ `X` phút trước giờ bắt đầu ca đến `Y` phút sau giờ kết thúc ca. Mặc định X = 120, Y = 240. Ra ca cũng trong khung `Y` sau giờ kết thúc; quá khung mà chưa ra ca thì bản ghi giữ nguyên, nhân viên báo quản trị sửa giờ ở bảng công.
- **Bán kính**: mỗi cơ sở có toạ độ và bán kính riêng (mét). Bỏ trống bán kính thì dùng bán kính mặc định trong Cài đặt (100 m). Cơ sở chưa có toạ độ thì không dùng để chấm.
- **Phạm vi cơ sở**: nhân viên chỉ chấm ở cơ sở mình được phân công; quản trị viên chấm ở mọi cơ sở.
- **Ngoài vị trí hoặc GPS kém** (sai số trên 150 m): từ chối, nêu rõ khoảng cách tới cơ sở gần nhất. Đây là lựa chọn của tôi; nới sau bằng cách sửa giờ tay ở bảng công.
- Đang làm một bản ghi (có ca hoặc không ca) thì phải Ra ca trước khi Vào ca mới. Ca đã có bản ghi công (nhập tay hoặc đã chấm) thì không Vào ca lần nữa. Ca có giờ vào nhập tay nhưng chưa có giờ ra thì Ra ca được.
- Kỳ lương đã chốt: từ chối như mọi ghi công khác (dùng `lockPayroll`).
- Không cần quyền `hr_attendance`; chỉ cần tài khoản liên kết hồ sơ nhân sự còn hiệu lực.

## Dữ liệu
- `facilities`: thêm `latitude`, `longitude` (numeric 9,6, cùng có hoặc cùng trống), `checkin_radius_m` (integer, 20 đến 2000, trống = mặc định).
- `hr_attendance`: thêm `checkin_place`, `checkout_place` (jsonb `{ lat, lng, accuracy, facilityId, distanceM }`, trống với bản ghi nhập tay).
- Cài đặt lưu ở `app_settings` khoá `hrCheckin`: `{ earlyMinutes, lateMinutes, defaultRadiusM }`.

## Giao diện
- Thẻ chấm công ở `/my-schedule` (cùng chạy được trong mini app).
- Cài đặt → Nhân sự: ô số phút trước, phút sau, bán kính mặc định.
- Trang cơ sở: mục "Vị trí chấm công" cho người có quyền Cài đặt: toạ độ, bán kính, nút "Lấy vị trí hiện tại".
- Bảng công và ô công hiện giờ vào ra như cũ; bản ghi chấm bằng app có chú thích nguồn và khoảng cách.

## Các phương án đã cân nhắc
1. **Ghi thẳng vào `hr_attendance` (chọn)**: một nguồn dữ liệu, bảng lương đọc ngay. Giá của nó: phải tin vị trí do trình duyệt báo, nên chặn ngoài bán kính.
2. Bảng phiếu chấm công riêng rồi duyệt mới ghi: bị loại vì người dùng không muốn duyệt.
3. Chỉ ghi giờ, không kiểm vị trí: bỏ vì mất ý nghĩa "dựa trên vị trí".

## Phần để người làm quyết
Cách hiện vị trí trên bảng công, và nơi đặt chú thích nguồn.
