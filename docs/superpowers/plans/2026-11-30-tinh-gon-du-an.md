# Tinh gọn Siris — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giảm số nơi phải sửa khi đổi quyền, cách hiển thị ảnh hoặc cách đọc số tiền hóa đơn, sau đó thu nhỏ từng dịch vụ và màn hình mà vẫn đối chiếu được hành vi trước và sau.

**Architecture:** Giữ ứng dụng Next.js dạng modular monolith, cùng hướng phụ thuộc và cổng công khai của các module. Thực hiện theo từng PR có thể đưa vào sử dụng và hoàn tác độc lập. Phần tính toán dùng chung thuộc module sở hữu dữ liệu; màn hình giữ quyết định hiển thị và phạm vi nghiệp vụ của mình.

**Tech Stack:** Next.js 16.4.6, React, TypeScript, Drizzle/Postgres, PGlite và Vitest, Playwright, các storage adapter hiện có.

**Spec:** [Hướng dẫn tinh gọn dự án Siris](../../huong-dan-tinh-gon-du-an.md). Mốc khảo sát là `697318af` cộng với thay đổi ảnh chưa commit trên `codex/hinh-anh`.

## Global Constraints

- Node.js >=20.9. Đọc hướng dẫn Next.js tương ứng trong `node_modules/next/dist/docs/` trước khi sửa route, cache hoặc server action.
- Giữ URL hiện có, nhãn tiếng Việt, quyền theo cơ sở, ranh giới giao dịch và cổng server/client. Giá và số dư trong kế hoạch tính bằng VND nguyên.
- Giữ 63 migration SQL đã có ở mốc khảo sát. Nếu cần đổi schema, dùng quy trình Drizzle của repo, xem diff migration, thử trên DB dựng riêng trước khi triển khai.
- Test tích hợp dùng PGlite. Test giao diện dùng tài khoản và ảnh mẫu trong môi trường demo. Trước khi mở PR, dùng các lệnh CI ở cuối kế hoạch; áp dụng quy ước chạy test trong `CLAUDE.md`.
- Số liệu và tên file bên dưới tính cả phần ảnh local. Trước khi giao sang worktree khác, xác nhận worktree có cả `attachment-photos.tsx`, bản sửa quyền Sự cố và test ảnh. HEAD đơn lẻ chưa chứa các thay đổi này.

## Review Focus

1. Người chỉ có quyền Xem hoặc được cấp quyền ở tòa A thực hiện thao tác trên ảnh của tòa B — kiểm tại API và giao diện ở việc 1.
2. Một hóa đơn có nhiều dòng và nhiều khoản thu, có thanh toán ví hoặc hóa đơn nháp — kiểm tổng gốc, trạng thái và phạm vi trong việc 3.
3. Hai thao tác hoàn tác hoặc thu tiền tác động cùng số dư — kiểm rollback và tính toàn vẹn ở việc 4–5.
4. Tiến trình mới nhận request đầu tiên vào route tệp, chưa có action nào nạp module — kiểm ở việc 9.
5. Kho ảnh xóa thành công ảnh chính rồi thất bại ở thumbnail — kiểm thử lại và nhật ký ở việc 10, kiểm khôi phục bản sao ở việc 12.

---

## Chia PR và quy tắc nghiệm thu

| Đợt | Việc | Phụ thuộc và điểm dừng |
|---|---|---|
| 1. Sự cố và giao diện | 1–2 | Có thể đưa việc 1 vào sử dụng trước. Đánh giá lại số điểm dựng ảnh sau khi trang và popup dùng chung. |
| 2. Tiền hóa đơn | 3 → 4 | Phải có kết quả đối chiếu của cả bốn nơi dùng trước khi tách dịch vụ ghi tiền. |
| 3. Tách nghiệp vụ | 5–8 | Mỗi nhóm quỹ, phụ lục, điện nước, hợp đồng là PR riêng. Tách UI khi phần dữ liệu mà nó dùng đã ổn định. |
| 4. Hạ tầng và vận hành | 9–12 | Việc 11 xét cổng import sau khi việc 9 kiểm được khởi động lạnh. Việc 12 có thể viết và diễn tập độc lập. |

Mỗi việc bắt đầu bằng một ví dụ có thể tái hiện. Khi sửa lỗi, chạy ví dụ trên bản cũ để thấy lỗi, sau đó chạy lại trên bản mới. Khi chỉ di chuyển code, bài kiểm mô tả hành vi phải xanh **cả trước và sau**. Ghi số liệu, lệnh và kết quả trong mô tả PR. Tách commit bổ sung test khỏi commit di chuyển khi cần giúp người review theo dõi. Quay lại bằng cách revert từng PR; riêng việc thay đổi vòng đời tệp có quy trình chuyển tiếp ở việc 10.

## Việc 1 — Quyền tệp và ảnh sự cố trên trang, thẻ, dòng và popup

**Files.** Sửa `src/modules/platform/server/files/{owners,service}.ts`, `src/modules/platform/ui/attachment-photos.tsx`, `src/app/(app)/incidents/[id]/page.tsx`, `src/modules/leasing/ui/incidents/incident-dialog.tsx` và action đang trả chi tiết popup. Kiểm các nơi gọi ở `incident-board.tsx`, `incident-rows.tsx` cùng thư mục. Test ở `tests/integration/files.test.ts` và `tests/e2e/incidents.spec.ts`.

**Interfaces.** Dùng `AccessContext`, `UsePermission`, `facilityKey`, `fileAccessPermission` và quyền đã được resolver xác định. Đề xuất kết quả trả cho UI là `{ canView: boolean; canUpload: boolean; canDelete: boolean }`. Server tính lại quyền ở thời điểm xử lý từng request. Giữ `deleteFileAction(fileId, revalidate?)`. Gallery nhận ảnh gồm ID và tên, cùng khả năng xóa; popup tự nạp chi tiết cần tải lại chính dữ liệu popup sau khi xóa.

- [ ] Lập bảng cho ảnh sự cố, khách thuê, khách ngắn hạn, hợp đồng, bàn giao và bảo trì. Mỗi dòng ghi quyền đọc, thêm, xóa, cơ sở lấy từ đâu và trạng thái khóa. Đối chiếu cả đường tải qua API, danh sách tệp, server action và nút trên giao diện. Ví dụ bắt buộc: `incidents_view` chỉ đọc, `incidents` được sửa và xóa ảnh sự cố trong phạm vi, hợp đồng dùng quyền xóa riêng.
- [ ] Trong `files.test.ts`, thêm các ca đọc ảnh bằng quyền chỉ xem, từ chối ghi/xóa với cùng tài khoản, từ chối ngoài phạm vi và cho phép người có quyền sửa xóa ảnh sự cố. Với bàn giao đã hoàn tất, thử trực tiếp action bằng ID ảnh để kiểm khóa nghiệp vụ. Khi từ chối phải giữ cả bản ghi và hai khóa storage.
- [ ] Tách việc tìm chủ sở hữu và kiểm phạm vi khỏi việc yêu cầu quyền ghi nếu đường đọc đang đi qua kiểm quyền ghi. Duy trì các kiểm tra riêng cho giấy tờ định danh, receipt và bản xuất cũ. Áp dụng cùng quyết định khi dựng props trang và trả dữ liệu popup.
- [ ] Thay hai đoạn dựng ảnh ở chế độ xem/sửa của `incident-dialog.tsx` bằng gallery. Giữ bố cục thẻ và dòng, cùng mở đúng ID và giữ bộ lọc sau khi đóng. Trong popup kiểm việc đóng ảnh lớn bằng Esc chỉ đóng lớp trên cùng.
- [ ] Mở rộng ca Playwright: tạo sự cố, bấm **Xem**, tải ảnh mẫu, kiểm thumbnail 300 px; mở lại sự cố qua thẻ và dòng. Kiểm cùng ảnh lớn, hủy xóa, xác nhận xóa, mở popup lần nữa và F5 trang trực tiếp. Mỗi lần thử dùng ảnh vừa tạo. Kiểm nhóm khách ngắn hạn cả ở trang xem và form sửa; bảo trì vẫn chuyển được ảnh trước/sau.
- [ ] Chạy `npm test -- tests/integration/files.test.ts tests/integration/handovers.test.ts` và `npm run test:e2e -- tests/e2e/incidents.spec.ts` trên demo. Hoàn tất khi đúng phạm vi quyền ở cả UI/API, không còn hai cách dựng bộ ảnh sự cố. Commit đề nghị: `fix: thống nhất quyền và ảnh ở chi tiết sự cố`.

## Việc 2 — Bộ lọc tòa/phòng và hành vi quay lại

**Files.** `src/components/list/{facility-filter,room-filter}.tsx` và `src/components/list/use-list-params.ts`; các trang thực tế được hai bài `tests/e2e/place-filters.spec.ts` và `place-filters-more.spec.ts` bao phủ. **Interface.** Giữ tên query parameter và lựa chọn mặc định của từng trang. Lấy URL làm nguồn dữ liệu cho lựa chọn có thể chia sẻ.

- [ ] Dùng dữ liệu 2 tòa A/B, mỗi tòa có một phòng. Ghi kết quả hiện tại khi mở link trực tiếp, chọn tòa mới, xóa tòa và bấm Back. Ghi riêng trang có quy tắc phải chọn tòa trước.
- [ ] Trong hai spec hiện có, bổ sung đúng đường còn thiếu: chọn A/phòng A1, chuyển B, xác nhận URL và danh sách không còn A1. Bấm Back phải trở lại trạng thái trước theo lịch sử điều hướng của trang. Mở URL với phòng ngoài tòa và kiểm kết quả đã thống nhất.
- [ ] Đưa thao tác đổi tòa và bỏ phòng cũ vào cùng một lần cập nhật URL tại hook chung. Chỉ thay các chỗ dựng lại cùng quy tắc. Giữ tham số tìm kiếm và trạng thái khác; kiểm lại phân trang khi đổi bộ lọc.
- [ ] Chạy `npm run test:e2e -- tests/e2e/place-filters.spec.ts tests/e2e/place-filters-more.spec.ts`. Ghi số trang còn tự viết quy tắc trước/sau. Commit `refactor: dùng chung thao tác đổi tòa và phòng`.

## Việc 3 — Một phép tổng hợp tiền cho bốn nơi đọc

**Files.** Tạo `src/modules/leasing/server/invoices/amounts.ts` và `tests/integration/invoice-amounts.test.ts`. Sửa `src/modules/leasing/index.ts`, `leasing/server/invoices/service.ts`, `leasing/server/addenda/finalize.ts`, `cashbook/server/cashbook/service.ts`, `dashboard/server/dashboard/service.ts` (bốn đường dẫn cuối tính từ `src/modules/`).

**Interface mới.** `readInvoiceAmounts(db: Pick<DB, 'select'>, invoiceIds: readonly string[]): Promise<Map<string, {total: number; paid: number}>>`. Đây là phép đọc nội bộ trên ID mà caller đã lọc quyền và cơ sở. Với mỗi ID đầu vào phải có một kết quả, mặc định từng tổng bằng 0. Truyền được transaction hiện tại.

- [ ] Trước khi thay, lập bảng theo bốn caller: ai chọn ID, trạng thái, ngày hạn, hóa đơn thanh lý, phạm vi cơ sở, khoản thanh toán và cách xử lý số âm. Chẳng hạn dashboard lọc đã duyệt và quá hạn; kiểm chặn thanh lý tách riêng danh sách bản nháp và loại hóa đơn thanh lý. Ghi kết quả của từng caller bằng fixture cố định.
- [ ] Tạo fixture có hai dòng 700.000 + 300.000, hai khoản thu 200.000 + 100.000. Mong đợi đúng `{total: 1000000, paid: 300000}`. Thêm ID không có dòng, ID lặp, danh sách rỗng và khoản thu dùng ví. Kiểm bản nháp hoặc hóa đơn ở tòa ngoài phạm vi bị loại bởi caller theo quy tắc cũ.
- [ ] Tính tổng dòng và tổng thu theo hai nhóm độc lập, tránh nhân đôi số tiền khi nối nhiều dòng với nhiều khoản thu. Trả ngay khi danh sách rỗng. Kiểm số truy vấn tổng hợp không tăng theo số hóa đơn; với implementation hai truy vấn, 1 và 50 hóa đơn đều dùng hai truy vấn.
- [ ] Chuyển lần lượt phần đọc trong hóa đơn → kiểm thanh lý → sổ quỹ → dashboard. So kết quả từng nơi sau mỗi lần chuyển. Các truy vấn riêng về dòng tiền thực, ngày chốt hoặc phân trang chỉ chuyển khi có cùng ngữ nghĩa và chi phí đọc phù hợp.
- [ ] Chạy `npm test -- tests/integration/invoice-amounts.test.ts tests/integration/invoices.test.ts tests/integration/addenda.test.ts tests/integration/cashbook.test.ts tests/integration/dashboard.test.ts tests/integration/wallet.test.ts`. Commit `refactor: đọc tổng hóa đơn và khoản đã thu theo lô`.

## Việc 4 — Tách đọc hóa đơn, sau đó tách thanh toán

**Files.** Nguồn `src/modules/leasing/server/invoices/service.ts`. Đích cùng thư mục: `queries.ts`, rồi `payments.ts`. Kiểm `actions.ts`, `src/modules/leasing/index.ts` và các nơi import trực tiếp. **Interfaces.** Giữ nguyên chữ ký và kiểu trả về của `listInvoices`, `getInvoiceDetail`, `addPayment`, `recordLeasePayment`, `updatePayment`, `previewPaymentRemoval`, `removePayment`. Dùng hàm tổng hợp ở việc 3 cho tập ID tương thích.

- [ ] PR đọc: ghi đầu ra danh sách và chi tiết cùng một hóa đơn có giảm trừ và thu một phần. So thứ tự dòng, tổng, ngày hạn, quyền xem và trường hợp không tìm thấy. Chuyển hai hàm đọc cùng helper riêng sang `queries.ts`; service chỉ tái xuất khi còn caller đang dùng. Kiểm không tạo vòng import ngược về service.
- [ ] PR thanh toán: ghi fixture trước/sau cho thu thiếu, thu dư, chuyển ví, gỡ phiếu và hoàn tác. Khi ghi nhiều bảng, chèn lỗi trước commit và xác nhận số dư, phiếu thu và nhật ký cùng rollback. Hai lần gỡ cùng phiếu phải cho một hiệu ứng nghiệp vụ.
- [ ] Di chuyển toàn bộ thao tác và helper riêng vào `payments.ts`, truyền tiếp transaction khi có sẵn. Giữ các quy tắc trong module ví. Bất kỳ thay đổi kết quả tiền nào phải được giải thích và tách ra khỏi PR di chuyển.
- [ ] Chạy `npm test -- tests/integration/invoices.test.ts tests/integration/wallet.test.ts tests/integration/invoice-unapprove.test.ts tests/integration/contract-restore-concurrency.test.ts` và typecheck. Hai commit theo ranh giới PR: `refactor: tách truy vấn hóa đơn`, `refactor: gom nghiệp vụ phiếu thu`.

## Việc 5 — Quỹ ngắn hạn theo ba nhóm công việc

**Files.** `src/modules/short-term/server/cash-fund/service.ts` → `overview.ts`, `guest-credits.ts` cùng thư mục. UI ở `src/modules/short-term/ui/cash-fund/cash-fund-page.tsx` và các dialog hiện có. **Interfaces.** Giữ `listCashFundOverview` và kiểu `CashFundOverview`; giữ nguyên chữ ký `listGuestCredits`, `createGuestCredit`, `updateGuestCredit`, `applyGuestCredit`, `deleteGuestCreditUsage`, `deleteGuestCredit`.

- [ ] Ghi số tổng quan theo tòa/tháng, tiền thực trong quỹ, ứng nhân viên, tiền chờ thối và tiền có của khách cho một fixture. Chạy lại sau khi chuyển phần đọc tổng quan sang `overview.ts`.
- [ ] Tách tiền có của khách thành PR riêng. Fixture có 500.000, dùng 150.000 thì còn 350.000; gỡ lần dùng thì trở về 500.000. Kiểm dùng quá số dư, hai giao dịch cùng dùng số dư và lỗi giữa lúc ghi. Chuyển cả tạo/sử dụng/gỡ vào cùng file để giữ khóa và transaction hiện có.
- [ ] UI: tách riêng khối danh sách tiền có và trạng thái mở dialog của nó sang `guest-credits-section.tsx`. Dùng `GuestCreditItem[]` thực tế từ trang, giữ các dialog đang có. Mở bản ghi A, đóng, mở B phải hiện dữ liệu B; đổi tháng và quay lại không để lẫn giao dịch tháng cũ.
- [ ] Chạy `npm test -- tests/integration/short-term-cash.test.ts tests/integration/cash-asset-purchase.test.ts`. Kiểm UI trên dữ liệu demo khi chuẩn bị PR. Tách commit phần đọc, phần ghi, giao diện.

## Việc 6 — Phụ lục và lịch sử đồng hồ, hai PR độc lập

**Files.** Từ `src/modules/leasing/server/addenda/service.ts` sang `queries.ts` cùng thư mục. Từ `src/modules/meters/server/meters/service.ts` sang `history.ts` cùng thư mục. **Interfaces.** Giữ `addendumFormData(db, ctx, leaseId)`, `previewAddendum`, `listReadingHistory`, `roomMeterHistory` với toàn bộ kiểu tham số và kết quả hiện hành.

- [ ] Phụ lục: ghi đầu ra xem trước gia hạn, chuyển phòng và thanh lý với cùng dữ liệu đã lưu. Xem trước phải giữ nguyên số bản ghi ví, cọc, hóa đơn. Di chuyển phần đọc; giữ transaction chốt trong `finalize.ts`, và luồng hai bước trong `room-change.ts`. Chạy `npm test -- tests/integration/addenda.test.ts tests/integration/contract-assignment.test.ts`. Commit phần phụ lục riêng.
- [ ] Đồng hồ: dùng một phòng có đồng hồ thay giữa hai kỳ và có mốc đầu hợp đồng. Kiểm thứ tự lịch sử, ID đồng hồ và phạm vi tòa trước/sau di chuyển. Đặt hai hàm đọc trong `history.ts`. Giữ kiểm chuỗi chỉ số ở các đường ghi; dùng bài sửa chỉ số từ hóa đơn để bắt đường gọi gián tiếp.
- [ ] Chạy `npm test -- tests/integration/meters.test.ts tests/integration/invoice-meter-edit.test.ts tests/integration/fee-meter-concurrency.test.ts`. Chấp nhận khi lịch sử theo phòng và kiểm soát ghi đồng thời đều giữ kết quả. Commit phần đồng hồ riêng.

## Việc 7 — Trình sửa hóa đơn và dữ liệu loại phí

**Files.** `src/modules/leasing/ui/invoices/invoice-editor.tsx`, tạo `meter-readings-panel.tsx` cùng thư mục; hai caller `src/app/(app)/invoices/[id]/page.tsx`, `src/app/(app)/invoices/new/new-invoice.tsx`. **Interfaces.** Giữ props của `InvoiceEditor` và `MeterReadingsPanel`; bộ chuyển đổi chung nhận danh mục phí, bảng tên đơn vị và giá theo tòa, trả các trường `id, name, unit, defaultPrice, prices, billing, quantityFrom` như hai caller đang dùng.

- [ ] Với danh mục có phí theo đồng hồ và phí thường, xác nhận loại theo đồng hồ được lọc khỏi lựa chọn thêm phí thường. Phí có giá hiện tại 150.000 nhưng dòng hóa đơn cũ ghi 120.000 phải vẫn hiển thị 120.000 khi mở lại.
- [ ] Gom phép ánh xạ thuần vào `src/modules/leasing/domain/invoice-fee-options.ts`. Đặt ca trên vào `tests/unit/domain/invoice-fee-options.test.ts`. Caller giữ danh sách phí đã dùng, cơ sở, dữ liệu snapshot và các khác biệt giữa tạo mới và sửa.
- [ ] Chuyển bảng chỉ số kèm trạng thái nhập, lưu và báo lỗi sang file riêng. Kiểm mở hóa đơn A rồi B, nhập chỉ số lỗi, sửa lại và lưu, sau đó lưu ghi chú khi đang có dòng phí chưa lưu. Dữ liệu đang sửa chỉ thay đổi theo hành động tương ứng.
- [ ] Chạy `npm test -- tests/unit/domain/invoice-fee-options.test.ts tests/integration/invoice-meter-edit.test.ts` và `npm run test:e2e -- tests/e2e/invoices.spec.ts`. Kiểm lần cuối giá cũ trong bản lưu. Commit dữ liệu lựa chọn và giao diện riêng.

## Việc 8 — Chi tiết hợp đồng và thao tác sửa

**Files.** `src/app/(app)/contracts/contract-detail.tsx` → `deposit-contract-detail.tsx` và `lease-contract-detail.tsx` cùng thư mục. `src/modules/leasing/ui/contracts/contract-edit-actions.tsx` giữ vai trò mở thao tác. **Interfaces.** Route nhận `{id: string}` như hiện tại; phần vẽ nhận dữ liệu đã kiểm quyền của đúng loại. Giữ chữ ký action, đường dẫn mở trực tiếp và cách quay lại từ popup.

- [ ] Ghi hợp đồng cọc, thuê đang hiệu lực, thuê đã kết thúc và ID không tồn tại thành bốn ví dụ. Kiểm tiêu đề, danh sách thao tác, thông tin bị giới hạn theo quyền và trạng thái 404 hiện tại.
- [ ] Chuyển nhánh hợp đồng cọc trước, sau đó chuyển nhánh thuê. Bao phần tải dữ liệu phải dùng riêng vào đúng nhánh. Với ID cọc, kiểm đường chạy không nạp danh sách hóa đơn, chỉ số hoặc phụ lục dành riêng cho hợp đồng thuê.
- [ ] PR sau mới tách thao tác sửa phí khỏi `contract-edit-actions.tsx`. Giữ `FeeData`, `FeeSource`, callback tạo phí và trạng thái draft đi cùng hộp thoại. Bấm hủy sau khi sửa phải giữ dữ liệu cũ; khi lưu thành công mở lại phải nhận giá mới.
- [ ] Chạy `npm run test:e2e -- tests/e2e/contract-quick-actions.spec.ts tests/e2e/contract-edit-fees.spec.ts` trong môi trường đáp ứng điều kiện ghi ở đầu mỗi spec. Nếu spec báo skip, ghi là chưa xác minh và chuẩn bị môi trường demo cô lập trước khi nghiệm thu.

## Việc 9 — Khởi tạo module từ tiến trình mới

**Files.** `src/modules/registrations.ts`, `src/modules/platform/server/files/owners.ts`, nơi đăng ký `incident_photo` trong `src/modules/leasing/server/incidents/service.ts`, `tests/integration/registrations.test.ts`, `tests/unit/architecture/registrations.test.ts`. **Interface thí điểm.** Hàm riêng của server `registerIncidentFileOwner(): void` đăng ký đúng resolver tại điểm ghép. Giữ `resolveOwner(db, type, ownerId)` và cơ chế đăng ký riêng của export.

- [ ] Dùng `rg -n 'registerOwnerResolver|registerExportOwnerResolver|modules/registrations' src` và thống kê thêm hook/loader trong các file được import. Lập bảng: loại đăng ký, nơi sở hữu, entry point phụ thuộc, có cho đăng ký lại không. Chụp số ban đầu 10 file nạp bằng side effect và 32 điểm import.
- [ ] Thí điểm riêng ảnh sự cố. Gọi khởi tạo tường minh từ composition root; kiểm gọi hai lần cho cùng kết quả. Giữ đồ thị tầng: `platform` không import ngược `leasing`.
- [ ] Chạy hai lần khởi động độc lập trên demo: request nghiệp vụ đầu tiên là GET ảnh có phiên hợp lệ; lần khác bắt đầu bằng action xin upload. Kiểm đúng tòa trả ảnh hoặc URL ký, sai phạm vi bị chặn. Không làm nóng bằng cách vào dashboard trước.
- [ ] Chạy `npm test -- tests/integration/registrations.test.ts tests/unit/architecture/registrations.test.ts tests/unit/architecture/modules.test.ts`. Chỉ chuyển các owner còn lại khi thí điểm giảm phụ thuộc thực tế. Nếu vẫn cần import để mỗi bundle tự khởi tạo, giữ import ở entry point và ghi lý do.

## Việc 10 — Xóa tệp có thể tiếp tục sau sự cố

**Files.** `src/modules/platform/server/files/{service,actions}.ts`, `src/db/schema/files.ts`, `src/modules/platform/server/storage/types.ts`, `tests/integration/files.test.ts`. Đối chiếu `src/modules/leasing/server/contracts/restore.ts` và `tests/integration/contract-pending-files.test.ts`. **Interface.** Giữ `deleteFile(db, ctx, storage, fileId): Promise<void>`; bước dọn riêng nhận ID và khóa tệp từ DB. Đây là một PR về tính nhất quán của dữ liệu.

- [ ] Dùng adapter thử lưu cả hai khóa. Lần đầu xóa ảnh chính thành công, xóa thumbnail ném lỗi. Khẳng định trạng thái còn đủ owner, cơ sở, ID, hai khóa để tiếp tục; ảnh đang xóa bị ẩn ở list và từ chối URL mới. Lần hai cả hai khóa biến mất và chỉ có một sự kiện xóa hoàn tất. Thêm tệp chỉ có khóa chính và hai yêu cầu cùng xóa một ID.
- [ ] Chọn trạng thái riêng `deletionRequestedAt` nullable trên bản ghi nếu cơ chế chờ hiện có chỉ dành cho xóa/khôi phục hợp đồng. Giữ nguyên owner để còn kiểm quyền. Sinh migration bổ sung theo repo, kiểm bản ghi cũ mặc định null. Ghi yêu cầu xóa trong transaction ngắn và chỉ tiến hành sau khi đã kiểm quyền.
- [ ] Dọn object bên ngoài transaction. Adapter coi khóa đã mất là đã dọn, vẫn phân biệt lỗi quyền và lỗi mạng. Khi cả hai đã dọn, hoàn tất bằng thao tác DB có điều kiện và ghi audit trong cùng transaction. Chỉ tiến trình thực sự hoàn tất mới ghi audit. Có lối chạy lại cho tệp đang chờ ngay cả khi UI đã ẩn nó; dùng một lệnh vận hành đọc theo lô nếu repo chưa có tác vụ dọn phù hợp.
- [ ] Deploy schema bổ sung trước phiên bản đọc/ghi trạng thái. Khi rollback phần app, xử lý hết bản ghi đang chờ trước khi dùng phiên bản cũ vì phiên bản cũ có thể hiển thị lại chúng. Chạy `npm test -- tests/integration/files.test.ts tests/integration/contract-pending-files.test.ts tests/integration/contract-restore.test.ts` cùng một lượt thử lỗi trên kho demo. Kiểm mọi đường cấp URL, kể cả thumbnail.

## Việc 11 — Bỏ cổng chuyển tiếp và kiểm tra thực sự trùng

**Files.** `src/modules/leasing/server/contracts/service.ts`, `src/modules/leasing/index.ts`, `eslint.config.mjs`, `tests/unit/architecture/{modules.test,import-graph}.ts`, fixture `tests/fixtures/import-graph/`. **Interface.** Giữ đường import công khai của các module khác và danh sách hành vi bị chặn trong CI.

- [ ] Lập danh sách nơi import service hợp đồng, gồm cả import chỉ để đăng ký. Với mỗi export, ghi file sở hữu và có consumer ngoài module hay không. Chuyển caller nội bộ tới file sở hữu. Kiểm đường khởi động ở việc 9 trước khi bỏ cổng cuối cùng.
- [ ] Với từng luật trùng giữa ESLint và test, tạo hoặc dùng fixture vi phạm: import vượt tầng, client kéo runtime server, dùng chung import module. Chạy riêng từng cơ chế và ghi cái nào thật sự bắt được. Giữ bài kiểm đồ thị nếu lint không phân biệt được trường hợp đó.
- [ ] Xóa từng lớp chuyển tiếp hoặc assertion trùng đã chứng minh, chạy `npm run lint`, `npm run typecheck` và `npm test -- tests/unit/architecture/modules.test.ts tests/unit/architecture/registrations.test.ts`. Commit phải giải thích được đã bỏ vị trí bảo trì nào và vi phạm vẫn được bắt ở đâu.

## Việc 12 — Tài liệu kiến trúc, sao lưu và diễn tập phục hồi

**Files.** `CLAUDE.md`, `docs/architecture.md`, `docs/operations/backup-restore.md`. Đối chiếu `.github/workflows/ai-rules-sync.yml`, `.github/workflows/backup.yml`, `src/lib/env.ts` và các adapter. **Đầu ra.** Một bản đồ module chuẩn; hướng dẫn khôi phục metadata và object của đúng driver; bằng chứng diễn tập từ môi trường riêng.

- [ ] Giữ lệnh và quy ước làm việc trong CLAUDE.md. Chuyển chi tiết tầng module về tài liệu kiến trúc, kiểm cơ chế đồng bộ hướng dẫn trước khi sửa phần được sinh. Đối chiếu bản đồ với `MODULE_TIERS`.
- [ ] Ghi bảng nguồn khôi phục cho PostgreSQL, Supabase Storage và R2. Xác định driver trên môi trường đích bằng tên cấu hình và trạng thái đã đặt; không đưa khóa vào tài liệu. Workflow hiện có lưu DB; kiểm riêng nơi giữ bản sao object. Nếu môi trường chưa có bản sao object, ghi rõ khoảng trống và tách công việc thiết lập backup khỏi PR tài liệu.
- [ ] Diễn tập trên DB và bucket thử: chọn ảnh tổng hợp, ghi ID, owner, hai khóa, số byte và SHA-256; tạo bản sao DB và hai object, rồi phục hồi vào đích trống. Mở ảnh bằng app, kiểm hash cả hai bản và tài khoản sai cơ sở bị chặn. Với môi trường đã phục hồi, thử mất một thumbnail để bảo đảm runbook phát hiện bản sao thiếu.
- [ ] Ghi ngày, driver, phiên bản, thời gian khôi phục và kết quả vào biên bản diễn tập. Chỉ công bố mức phục hồi thật sự đã kiểm. Commit `docs: thống nhất bản đồ module và hướng dẫn khôi phục tệp`.

## Trước khi nhập từng PR

- [ ] Đối chiếu diff với đúng việc đang làm. Với refactor thuần, chụp kết quả bằng cùng fixture ở commit cha và commit mới. Với lỗi hành vi, ghi lại lần lỗi trước sửa và lần đạt sau sửa.
- [ ] Chạy các spec được nêu theo phạm vi. Playwright cần `E2E_BASE_URL` trỏ môi trường demo và `node scripts/e2e-preflight.mjs` thành công. Kết quả mong đợi là các ca mục tiêu **passed**, không tính ca skip là đã đạt.
- [ ] Chạy kiểm tra CI theo repo: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, kiểm migration theo workflow và `npm run build`. Với phần tài chính, ghi số tiền trước/sau; với ảnh ghi quyền, số object và kết quả tải lại trang.
- [ ] Ghi ba số trước/sau trong mô tả PR: số nơi sửa cùng hành vi, số cách thực hiện cùng quy tắc, số ca hồi quy tái hiện còn lỗi. Nếu refactor làm tăng số nơi phải sửa, thu hẹp lại trước khi chuyển sang việc kế tiếp.

**Đối chiếu với bản rà soát:** mục 1 → việc 1; mục 2 → việc 3; mục 3 → việc 4–8; mục 4 → việc 1, 2, 7, 8; mục 5 → việc 9–10; mục 6 → việc 11–12. Việc tách file chỉ bắt đầu sau khi có hành vi hoặc bộ số liệu đối chiếu. Các việc về vận hành chỉ được đánh dấu hoàn thành sau khi có kết quả diễn tập.
