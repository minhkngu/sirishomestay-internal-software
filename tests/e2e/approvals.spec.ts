import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

// Yêu cầu ứng lương và trang Duyệt tập trung (docs/superpowers/specs/2026-12-22-duyet-ung-luong-design.md).
// Ca ghi dữ liệu nên chỉ chạy trên PostgreSQL demo cô lập; tài khoản `staff` cần có hồ sơ nhân viên.
// Chưa chạy ở phiên viết: nhãn cần xem lại khi chạy lần đầu.
test.skip(process.env.E2E_ISOLATED !== '1' || !process.env.E2E_DATABASE_URL, 'Cần PostgreSQL demo cô lập')

async function sendRequest(page: import('@playwright/test').Page, reason: string) {
  await signIn(page, 'staff')
  await page.goto('/my-advances')
  await page.getByRole('button', { name: 'Yêu cầu ứng' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Số tiền').fill('1500000')
  await dialog.getByLabel('Lý do').fill(reason)
  await dialog.getByRole('button', { name: 'Gửi yêu cầu' }).click()
  await expect(page.getByText('Chờ duyệt').first()).toBeVisible()
}

test('quản trị viên duyệt yêu cầu ứng lương ngay tại dòng ở trang Duyệt, dòng chuyển sang Chờ chi', async ({
  browser,
}) => {
  const staff = await (await browser.newContext()).newPage()
  await sendRequest(staff, 'Việc gia đình (e2e duyệt)')

  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, 'admin')
  await admin.goto('/approvals')
  const row = admin.getByRole('row', { name: /Ứng lương/ }).filter({ hasText: 'Việc gia đình (e2e duyệt)' })
  await row.getByRole('button', { name: 'Duyệt', exact: true }).click()
  await expect(row.getByText('Chờ chi')).toBeVisible()
})

test('từ chối yêu cầu ứng lương cần lý do và hiện ở Lịch sử kèm lý do', async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage()
  await sendRequest(staff, 'Mua xe (e2e từ chối)')

  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, 'admin')
  await admin.goto('/approvals')
  const row = admin.getByRole('row', { name: /Ứng lương/ }).filter({ hasText: 'Mua xe (e2e từ chối)' })
  await row.getByRole('button', { name: 'Từ chối', exact: true }).click()
  const dialog = admin.getByRole('dialog')
  // Lý do rỗng thì nút Từ chối trong hộp thoại bị khoá
  await expect(dialog.getByRole('button', { name: 'Từ chối', exact: true })).toBeDisabled()
  await dialog.getByLabel('Lý do từ chối').fill('Vượt hạn mức tháng')
  await dialog.getByRole('button', { name: 'Từ chối', exact: true }).click()

  await admin.goto('/approvals?tab=history')
  await expect(admin.getByText('Lý do: Vượt hạn mức tháng')).toBeVisible()
})
