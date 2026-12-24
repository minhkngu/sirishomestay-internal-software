# Tra nhật ký, lần gửi Telegram và việc cần làm khi phát hành

## Đường vào, quyền và nơi ghi đã đổi

| Việc | Đường vào mới | Ai làm được | Nơi ghi |
|---|---|---|---|
| Thêm, sửa khách | Khách hàng (`/tenants`), nút Thêm khách; link khách ngắn hạn cũ tự chuyển về hồ sơ | Khách hàng (`tenants`) | `tenants` |
| Chi khoản ứng lương | Duyệt (`/approvals`) hoặc Lương → Ứng lương | Chi tiền hoặc Bảng lương | khoản ứng; chọn Quỹ kế toán thì thêm dòng trừ quỹ cùng lúc |
| Chi phiếu đề nghị chi | Đề nghị chi | Chi tiền | Thu chi; tiền mặt trừ Quỹ kế toán |
| Lịch, công, lương | Menu Lịch & công, Lương; trang cá nhân gộp theo tab | như trước | như trước |
| Danh mục tài sản | Tài sản → Mẫu (`/assets?tab=models`) | như trước | như trước |

## Tra phản ánh "đã trừ tiền nhưng chưa nhận tin"

1. Mở Nhật ký (`/audit`), tìm thao tác theo người, thời gian hoặc mã bản ghi. Có dòng nhật ký nghĩa là giao dịch đã ghi xong.
2. Chép mã ở cột **Mã thao tác** vào ô tìm mã. Bảng **Lần gửi Telegram** bên dưới hiện các lần gửi của đúng thao tác đó, số nơi nhận được và lỗi.
3. Gửi lại tin bằng nút gửi của màn nguồn. Không nhập lại giao dịch tiền: gửi lại chỉ thêm một lần gửi mới.

Giới hạn: tin theo lịch, tin thử và chia sẻ tay chưa có trong bảng lần gửi; thao tác ghi trước đợt này không có mã.

## Đối soát ba sổ quỹ (chỉ đọc)

```
npm run funds:reconcile -- --actor=<id-quản-trị> --from=2026-12-01 --to=2026-12-31
```

Cần Node 22.15 trở lên. Báo cáo in đầu kỳ, vào, ra, cuối kỳ của sổ giao dịch theo hợp đồng, Quỹ kế toán và Quỹ tiền mặt; mỗi chênh lệch có số tiền, lý do và bộ phận xử lý. Lệnh thoát mã 2 khi có chênh lệch. Báo cáo không sửa và không gộp sổ nào.

## Khi phát hành nhánh này

1. Sao lưu cơ sở dữ liệu (xem `backup-restore.md`).
2. Chạy `npm run db:migrate` (migration `0106` đến `0121`).
3. Nếu còn dòng khách ngắn hạn chưa nối hồ sơ: chạy `npm run customers:backfill -- --actor=<id-quản-trị>` để xem trước (không ghi gì). Đọc số liệu, diễn tập trên bản sao cô lập, rồi mới ghi thật bằng `--apply` kèm biến `ALLOW_CUSTOMER_BACKFILL_WRITE=1`.

## Khi có lỗi

| Hiện tượng | Xử lý |
|---|---|
| Sai quyền | Dừng mở rộng, đối chiếu bảng quyền đã kiểm |
| Sai điều hướng | Trở về menu của phiên bản trước |
| Sai bút toán | Dừng thao tác liên quan, đối chiếu chứng từ, đảo bằng nghiệp vụ có nhật ký |

Trở về phiên bản giao diện trước không tự hoàn tác giao dịch đã ghi.
