# Kiểm tra cổng hợp đồng và ranh giới module

Ngày kiểm tra: 01/12/2026.

Cổng `leasing/server/contracts/service.ts` chỉ tái xuất; đã bỏ cổng và chuyển caller đến file sở hữu. Trước khi bỏ, cổng được dùng bởi `leasing/index.ts`, giao diện danh sách hợp đồng, actions hợp đồng, `registrations.ts` và 12 tệp kiểm thử tích hợp. `lifecycle.ts` vẫn được điểm ghép nạp trực tiếp để đăng ký loader và owner; kiểm tra khởi động lạnh sau thay đổi vẫn trả ảnh và URL upload đúng phạm vi, chặn tòa khác.

| File sở hữu | Export trước đây qua cổng | Consumer ngoài module |
| --- | --- | --- |
| `shared.ts` | `Lease`, `DepositContract`, `SignStatus` | Không qua cổng công khai |
| `deposits.ts` | `createDepositContract`, `cancelDepositContract`, `updateDepositContract`, `listDepositContracts`, `getDepositContract`, `getPendingDepositContract`, `DepositInput`, `DepositListItem` | Ba hàm đọc và `DepositListItem` qua `leasing/index.ts` |
| `lease-queries.ts` | `nextLeaseCode`, `listLeases`, `listLeaseOccupants`, `getLease`, `LeaseListItem`, `LeaseDetail` | Bốn hàm đọc và `LeaseListItem` qua `leasing/index.ts` |
| `leases.ts` | `createLease`, `convertDepositToLease`, `updateLease`, `updateLeaseAssets`, `updateLeaseOccupants`, `LeaseAssetChanges` | Không qua cổng công khai |
| `lease-types.ts` | `LeaseFeeInput`, `LeaseInput`, `LeaseCreated`, `LeaseEditInput` | Không qua cổng công khai |
| `lifecycle.ts` | `deleteContract`, `cleanupPendingContractFiles`, `setSignStatus`, `exportContract` | Không qua cổng công khai; được điểm ghép khởi tạo trực tiếp |

Các file kiểm thử tích hợp import trực tiếp file sở hữu và nạp điểm ghép đăng ký khi cần tương đương ứng dụng. Đường import công khai của module khác vẫn giữ nguyên.

Đã chạy fixture vi phạm riêng cho từng cơ chế. ESLint `boundaries/dependencies` bắt import từ module tầng thấp lên tầng cao và import module từ `src/lib`; bài kiểm đồ thị cũng bắt hai trường hợp đó. Với file `use client` trong `src/app` import giá trị từ cổng server của module, ESLint hiện cho phép nhưng bài kiểm đồ thị bắt được. Do đó giữ kiểm tra đồ thị và fixture của nó; không xóa toàn bộ bài kiểm chỉ vì một phần trùng với lint.
