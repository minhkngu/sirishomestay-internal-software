# Khởi tạo module: kiểm tra ảnh sự cố

Ngày kiểm tra: 01/12/2026. Trước thay đổi, `registrations.ts` nạp 10 file bằng import có tác dụng phụ, và có 32 điểm vào nạp `registrations` (action, API, layout). Sau thí điểm, 9 file vẫn được import bằng tác dụng phụ và file sự cố được import có tên; vẫn có 32 điểm vào. Tổng số file được nạp không giảm: service sự cố còn đăng ký bộ giải liên kết liên hệ khi import. Không bỏ import tại entry point vì mỗi bundle của Next.js có thể được khởi tạo độc lập.

| Loại đăng ký | Nơi đăng ký | Bên sử dụng | Đăng ký lại |
| --- | --- | --- | --- |
| Owner tệp | Hợp đồng, phụ lục, bàn giao, sự cố, khách ngắn hạn, bảo trì | Các đường tệp và tải lên | Cùng loại thay resolver cũ |
| Owner bản xuất | Hợp đồng, phụ lục, bàn giao, hóa đơn | Tệp bản xuất | Thêm vào danh sách; gọi lặp tạo mục trùng |
| Loader tài liệu | Hợp đồng, phụ lục, bàn giao | Xuất tài liệu | Cùng loại thay loader cũ |
| Loader PDF | Hóa đơn và phiếu thu | Xuất PDF | Cùng loại thay loader cũ |
| Hook tạo phòng | Đồng hồ | Tạo phòng | Cùng tên thay hook cũ |
| Resolver liên hệ | Sự cố, mua hàng, bảo trì | Thông tin liên kết liên hệ | Cùng loại thay resolver cũ |

`registerIncidentFileOwner()` được gọi tại điểm ghép `registrations.ts`. Gọi hai lần cho cùng resolver vẫn trả đúng cơ sở; `platform` không phụ thuộc ngược vào `leasing`. Đây là thí điểm, chưa chuyển các resolver khác vì số file và entry point cần nạp chưa giảm.

Kiểm tra trên hai lần khởi động ứng dụng demo cục bộ độc lập, với phiên lấy trước: GET ảnh là request nghiệp vụ đầu tiên trả 200 cho ảnh trong tòa và 404 ngoài tòa. Ở lần khởi động khác, action xin upload là request nghiệp vụ đầu tiên: có URL ký trong tòa và bị từ chối ngoài tòa. Quyền sửa cấp tạm cho tài khoản thử được thu hồi sau kiểm tra.

Sau việc 11, bỏ import cổng hợp đồng chỉ tái xuất: còn 8 import có tác dụng phụ và một import có tên trong `registrations.ts`. `lifecycle.ts` vẫn được nạp trực tiếp; số entry point import điểm ghép vẫn là 32.
