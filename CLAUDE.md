# Siris — quản lý khách thuê dài hạn

## What this is
Web nội bộ cho nhân viên Siris quản lý cơ sở, phòng, khách thuê, hợp đồng, bàn giao, công tơ, phí, tài sản; nhắc việc (visa), nhập dữ liệu từ Excel, soạn mẫu hợp đồng, phụ lục, biên bản trong app và xuất PDF, Word. Phân quyền theo nhóm quyền và cơ sở. Giao diện và tài liệu bằng tiếng Việt.

## Stack
- Next.js 16 App Router (đọc `node_modules/next/dist/docs/` trước khi viết code — xem AGENTS.md), React 19, TypeScript
- Tailwind v4 + shadcn/ui (`@base-ui/react`), react-hook-form + zod, TanStack Query
- Drizzle ORM + Postgres (Supabase), Supabase Auth (`@supabase/ssr`)
- Lưu file: Cloudflare R2 / Supabase Storage (`STORAGE_DRIVER`); exceljs, `docx` (xuất Word)
- PDF dựng ngay trong app bằng `@react-pdf/renderer` (hoá đơn, phiếu thu, và hợp đồng, phụ lục, biên bản từ mẫu HTML soạn bằng TipTap), Word bằng `docx`, mã QR bằng `qrcode`; không dùng dịch vụ ngoài.
- Vitest + PGlite (unit/integration), Playwright (e2e); triển khai Vercel

## Commands
- Install: `npm install`, rồi `npm run db:migrate`
- Dev: `npm run dev`; dữ liệu mẫu: `npm run db:seed` (nạp thêm dần, không dùng `--reset` trừ khi cần)
- Build: `npm run build`
- Lint: `npm run lint` (kèm `eslint-plugin-boundaries` kiểm tra quy tắc import ở mục Architecture)
- Typecheck: `npm run typecheck`
- Test: `npm test`
- E2E: `E2E_BASE_URL=<môi trường thử có dữ liệu mẫu> DEMO_PASSWORD=<mật khẩu tài khoản mẫu> npm run test:e2e`; kiểm tra trước bằng `node scripts/e2e-preflight.mjs`. Ca ghi cô lập cần `E2E_ISOLATED=1` và `E2E_DATABASE_URL` trỏ PostgreSQL demo cục bộ.
- Dọn tệp chờ xóa: `npm run files:retry-deletions -- <id-quan-tri>` (xem `docs/van-hanh-xoa-tep.md`)
- Migration: sửa `src/db/schema/`, rồi `npm run db:generate` (không sửa tay file trong `drizzle/`)
- Định dạng: npm run format (CI chạy format:check)

## Architecture
- Style: Modular monolith; mỗi mảng có `domain/`, `server/`, `ui/` và cổng công khai. Đặt mã mới trong module sở hữu nghiệp vụ.
- Đọc [docs/architecture.md](docs/architecture.md) trước khi sửa: bản đồ module, tầng phụ thuộc, cách đăng ký và quy tắc nghiệp vụ. `MODULE_TIERS` trong `eslint.config.mjs` là nguồn thứ tự tầng cho công cụ kiểm.

## Conventions
- Service nhận `(db, ctx, input)`, `ctx` từ `getAccessContext()`; kiểm quyền bằng `can()` ở `src/domain/access.ts`.
- Server action bọc service bằng `toActionResult` rồi `revalidatePath`; input là `unknown`, parse bằng zod trong service.
- File có `register*(` cấp module phải được import trong `src/modules/registrations.ts`; mọi file `'use server'` `src/modules/*/server/**/actions.ts`, API `route.ts` và layout `(app)` import nó (sau `'use server'` nếu có); cổng `actions.ts` không import (test kiểm).
- Test ở `tests/unit`, `tests/integration` (PGlite, không cần Docker), `tests/e2e`.
- Commit, comment, chuỗi giao diện viết tiếng Việt; commit theo Conventional Commits: `feat:` `fix:` `docs:` `perf:` `refactor:` `test:` `chore:` `ci:`.
- Thao tác "thêm mới" luôn hiện popup, không điều hướng sang trang mới. Form cần dữ liệu từ server: làm trang `src/app/(app)/<mục>/new/page.tsx` với thân trang tách thành component dùng chung (`new-<mục>.tsx`), rồi thêm route chặn `src/app/(app)/@modal/(.)<mục>/new/page.tsx` bọc thân đó bằng `RouteModal` (`src/components/route-modal.tsx`). Form tự chứa: bọc bằng `FormDialog` (`src/components/form-dialog.tsx`). Liên kết "thêm" dùng `Link`, không dùng `<a>` (trừ khi cố ý tải trang đầy đủ). Sau khi tạo: `router.refresh()` để danh sách phía sau cập nhật. Phải kiểm tra: bấm từ danh sách ra popup, F5 hoặc mở thẳng ra trang đầy đủ, Esc quay về đúng URL cũ.
- Hằng số và nhãn: mỗi khái niệm một nguồn — một module dùng thì ở `src/modules/<m>/domain/`, nhiều module thì ở `src/domain/`; không viết lại giá trị đã có (`tests/unit/architecture/constants.test.ts` kiểm một số giá trị).
- Giao diện: theo [docs/front-end-design.md](docs/front-end-design.md) (bố cục danh sách, bộ lọc, bảng, hộp thoại, màu, ô tiền, điện thoại).

## Quy trình làm việc với Claude
- Chỉ chạy kiểm tra (unit, integration, e2e, lint, typecheck, format:check) khi chuẩn bị mở PR hoặc khi người dùng yêu cầu.
- Ngoài ra chỉ kiểm tra/test khi web báo lỗi; không tự chạy test, lint, typecheck hay format:check sau mỗi lần sửa.
- Khi người dùng yêu cầu thêm hoặc sửa chức năng trong phiên: vẫn cập nhật các test liên quan trong `tests/` (không chạy), để kiểm sau lúc chuẩn bị PR.
- Chỉ tạo nhánh, commit, push hoặc tạo PR khi người dùng yêu cầu rõ. Làm xong thì dừng và báo kết quả; không tự tạo nhánh, commit, đẩy nhánh hay mở PR, và không hỏi có nên làm không (người dùng cần thì tự bảo). Chọn một cách làm hay nói trước "sẽ mở PR" không có nghĩa là được làm.
- Không làm thêm việc nào người dùng chưa yêu cầu.
- Dữ liệu mẫu và kiểm thử: khi làm việc, sau khi tạo dữ liệu mẫu và test dữ liệu phải xoá sạch, không được cập nhật vào DB chính.
