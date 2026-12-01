# Biên bản diễn tập phục hồi cục bộ — 01/12/2026

- Nguồn và đích: dữ liệu demo, PostgreSQL 17.12 native và Supabase Storage cục bộ; đích là database mới tạo từ `template0` và bucket riêng ban đầu rỗng. Không dùng Docker.
- Bản DB: `pg_dump` 17.12 định dạng custom, schema `public` và `auth`; phục hồi bằng `pg_restore` 17.12 với `--exit-on-error`.
- Thời gian phục hồi DB và chép hai object vào đích trống: **1,368 giây** trên máy cục bộ; thời gian này không bao gồm sao lưu nguồn, khởi động ứng dụng hoặc xác minh. Không dùng số này làm cam kết khôi phục production.
- Tệp tổng hợp: ID `8c1bcbf3-be46-4a6a-950a-d36c9a452621`; owner `incident_photo` / `ae163130-6a9e-47ce-8883-424416fed96a`; cơ sở `6d6f8185-b8bf-4817-84bb-f730aec41739`.
- Bản gốc `recovery-drill/1796137785553/main.png`: 2.203 byte, SHA-256 `5486507052712fc907daa0c38ad4767953f02792e53972e5f738f23152b80c48`.
- Thumbnail `recovery-drill/1796137785553/thumb.png`: 1.012 byte, SHA-256 `711da02193e657932704d4779b13cf67160345b2058d9c75f50a5ecb2c1f48c4`.
- Kết quả: metadata có trong database đích; hai object tải qua API ứng dụng có số byte và hash khớp; giao diện mở thumbnail 120 px và ảnh lớn 400 px. Tài khoản có quyền xem nhưng sai cơ sở nhận HTTP 404. Xóa thử thumbnail tại đích được phát hiện bằng kiểm tra object; sau đó thumbnail được phục hồi và hash khớp. Chạy `verify-file-backup.mjs` với bản sao đủ thành công, với bản thiếu thumbnail trả lỗi.

Đích dùng cùng máy chủ PostgreSQL và cùng dịch vụ Storage native với nguồn, nhưng khác database và bucket; proxy cục bộ chuyển yêu cầu Storage của ứng dụng sang bucket thử. Dịch vụ Auth vẫn dùng phiên demo của nguồn. Diễn tập này kiểm tra phục hồi metadata, object và quyền trong ứng dụng; **chưa kiểm tra phục hồi một project Supabase độc lập, đăng nhập bằng Auth phục hồi, bản backup Drive thực tế hoặc bản sao object production**.
