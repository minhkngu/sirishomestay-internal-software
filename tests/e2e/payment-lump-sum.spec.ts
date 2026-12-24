import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

// Phiếu chỉ có tổng và khoản chi chung (docs/superpowers/specs/2026-12-22-phieu-chi-chi-co-tong-design.md).
// Ca ghi dữ liệu nên chỉ chạy trên PostgreSQL demo cô lập. Chưa chạy được ở phiên viết: cần xem lại nhãn khi chạy lần đầu.
test.skip(process.env.E2E_ISOLATED !== '1' || !process.env.E2E_DATABASE_URL, 'Cần PostgreSQL demo cô lập')

test('quản trị viên lập phiếu khoản Khác bằng một tổng, không chọn cơ sở', async ({ page }) => {
  await signIn(page, 'admin')
  await page.goto('/payments/new')

  // Loại Khác mở sẵn một khoản nhập tay; cơ sở để trống (khoản chung)
  await page.getByRole('button', { name: /^Khác/ }).click()
  await page.getByLabel('Nội dung chi').fill('Phí tư vấn pháp lý')
  await expect(page.getByText('Cơ sở (tuỳ chọn)')).toBeVisible()
  await page.getByLabel('Người nhận tiền').fill('Văn phòng Luật A')

  // Đợt một khoản chưa có công tắc; thêm khoản thứ hai mới nhập tổng chung được
  await expect(page.getByRole('checkbox', { name: 'Chỉ nhập tổng' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Thêm khoản chi' }).click()
  await page.getByLabel('Nội dung chi').last().fill('Phí công chứng')

  // Chỉ nhập tổng: ô tiền từng khoản biến mất, chân form có ô Tổng
  await page.getByRole('checkbox', { name: 'Chỉ nhập tổng' }).click()
  await expect(page.getByLabel(/^Số tiền /)).toHaveCount(0)
  await page.getByLabel('Tổng số tiền').fill('3500000')
  await page.getByRole('button', { name: 'Lập phiếu', exact: true }).click()

  // Chi tiết phiếu hiện dòng Tổng, không có số tiền từng khoản
  await page.waitForURL(/\/payments\/[0-9a-f-]+$/)
  await expect(page.getByText('Tổng', { exact: true })).toBeVisible()
  await expect(page.getByText('3.500.000')).toBeVisible()
})
