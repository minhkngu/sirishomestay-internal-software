# Sao lưu và khôi phục

## Nguồn dữ liệu và giới hạn

| Thành phần | Nguồn hoặc bản sao | Trạng thái đã kiểm tra ngày 01/12/2026 |
| --- | --- | --- |
| PostgreSQL | Workflow `.github/workflows/backup.yml` dùng `pg_dump` 17, xuất schema `public` và `auth` lên bucket R2 riêng tư dành cho sao lưu, giữ 30 bản gần nhất | Có cấu hình workflow (cần các secret `BACKUP_DATABASE_URL`, `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_R2_BUCKET`). Chạy tay ngày 19/12/2026 thành công (lần chạy 50457758069): cả 7 bước đạt, `rclone lsf` đọc lại được `siris-backup-2026-12-19.dump` trong bucket. Chưa thử phục hồi từ bản này, chưa kiểm tra lần chạy theo lịch 02:00 và chưa đo dung lượng file |
| Supabase Storage | Bucket riêng tư `siris`; bản sao object phải được lưu độc lập với database | Production và preview đặt `STORAGE_DRIVER=supabase`; có cấu hình URL và service role. Chưa tìm thấy quy trình sao lưu object trong repo và chưa xác minh được bản sao ngoài repo |
| R2 | Chỉ dùng khi `STORAGE_DRIVER=r2`; cần bản sao object riêng của bucket tương ứng | Không thấy biến R2 trong cấu hình project Vercel đã kiểm tra; chưa xác minh có bản sao R2 ở nơi khác |

`files.storage_key` và `files.thumb_key` là metadata, không chứa nội dung ảnh. Dump PostgreSQL không khôi phục hai object. Không coi việc phục hồi DB là đã khôi phục ảnh. Thiết lập backup object độc lập, kiểm tra định kỳ và nơi lưu là công việc riêng chưa được thực hiện bởi workflow hiện tại.

Môi trường local `.env.local` cũng đặt driver Supabase và có các biến kết nối cần thiết. Môi trường diễn tập dưới đây dùng Supabase native cục bộ, không dùng cấu hình hoặc dữ liệu production. Nếu thay môi trường đích, kiểm tra `STORAGE_DRIVER`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` và, khi dùng R2, các biến `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`; chỉ ghi tên và trạng thái đã đặt, không ghi giá trị khóa vào biên bản. `src/lib/env.ts` rơi về bộ nhớ nếu thiếu cấu hình Supabase, không phải kho bền vững.

## Kiểm tra bản sao trước khi phục hồi

Chọn bản DB và bản sao object tương ứng cùng thời điểm. Với mỗi ảnh mẫu, ghi ID tệp, owner, cơ sở, `storage_key`, `thumb_key`, số byte và SHA-256 của từng object. Có thể đặt hai bản sao vào một thư mục cùng `manifest.json`:

```json
{
  "main": { "file": "main.png", "bytes": 2203, "sha256": "<sha256-ban-goc>" },
  "thumbnail": { "file": "thumb.png", "bytes": 1012, "sha256": "<sha256-thumbnail>" }
}
```

Thay kích thước và hash bằng số thực tế, rồi chạy:

```sh
node scripts/verify-file-backup.mjs <duong-dan>/manifest.json
```

Lệnh trả mã khác 0 nếu thiếu tệp, sai kích thước, sai hash hoặc manifest không hợp lệ. Với tệp không có thumbnail, lập quy trình kiểm tra riêng theo metadata thay vì khai một bản thumbnail giả.

## Phục hồi vào môi trường trống

1. Xác nhận đích thử hoàn toàn tách khỏi production, chọn bản dump và bản sao object phù hợp. Dùng `pg_restore` cùng hoặc mới hơn major của nguồn; kiểm tra version và các extension/role mà đích yêu cầu.
2. Khôi phục dump vào database thử. `--clean` xóa object ở **đích**, vì vậy chỉ dùng trên đích thử đã xác định chính xác:

   ```sh
   pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
     --dbname "$RESTORE_DATABASE_URL" siris-backup-YYYY-MM-DD.dump
   ```

   Kiểm tra lỗi và quyền/extension; không mặc định bỏ qua cảnh báo. So số bản ghi quan trọng, gồm `auth.users`, và xác nhận migration/schema phù hợp với phiên bản ứng dụng.
3. Phục hồi cả `storage_key` và `thumb_key` từ bản sao vào bucket thử đúng driver. Kiểm lại số byte và hash của các object tải về; chỉ chuyển ứng dụng thử sang đích sau khi dữ liệu và cấu hình đã sẵn sàng. Với Supabase, adapter của ứng dụng dùng bucket `siris`; với R2, tên bucket lấy từ `R2_BUCKET`.
4. Mở ảnh gốc và thumbnail trong ứng dụng thử. Tài khoản chỉ xem cùng cơ sở phải đọc được; tài khoản có quyền tương ứng ở cơ sở khác phải bị từ chối. Cố ý bỏ một thumbnail ở đích thử và xác nhận kiểm tra phát hiện thiếu, rồi khôi phục lại.
5. Ghi driver, phiên bản, thời gian, bản sao, số byte/hash và kết quả vào biên bản. Dọn đích thử khi xong. Chỉ thay cấu hình môi trường thật theo quy trình chuyển đổi riêng sau khi xác minh đầy đủ.

Xem [biên bản diễn tập cục bộ 01/12/2026](restore-drill-2026-12-01.md) và [xử lý tệp chờ xóa](../van-hanh-xoa-tep.md). Thực hiện lại sau thay đổi phiên bản hoặc quy trình sao lưu.
