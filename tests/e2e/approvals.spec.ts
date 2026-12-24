import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

// Yêu cầu ứng lương và trang Duyệt tập trung.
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

test('quản trị viên duyệt yêu cầu ứng lương ở trang Duyệt rồi chi ở Đề nghị chi', async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage()
  await sendRequest(staff, 'Việc gia đình (e2e duyệt)')

  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, 'admin')
  await admin.goto('/approvals')
  const row = admin.getByRole('row', { name: /Ứng lương/ }).filter({ hasText: 'Việc gia đình (e2e duyệt)' })
  await row.getByRole('button', { name: 'Duyệt', exact: true }).click()
  // Trang Duyệt chỉ duyệt: xong là rời danh sách, sang Lịch sử, không có nút Chi.
  await expect(row).toHaveCount(0)
  await admin.goto('/approvals?tab=history')
  await expect(row.getByText('Đã duyệt')).toBeVisible()
  await expect(row.getByRole('button', { name: 'Chi', exact: true })).toHaveCount(0)

  // Bảng ứng lương chỉ để xem; chi ở Đề nghị chi: chuyển khoản, không báo Telegram
  await admin.goto('/hr/advances')
  await expect(admin.getByRole('button', { name: 'Đã chi', exact: true })).toHaveCount(0)
  await admin.goto('/payments')
  await admin
    .getByRole('region', { name: /Ứng lương chờ chi/ })
    .getByRole('row')
    .filter({ hasText: '1.500.000' })
    .first()
    .getByRole('button', { name: 'Đã chi', exact: true })
    .click()
  const dialog = admin.getByRole('dialog')
  await dialog.getByLabel('Nguồn chi').click()
  await admin.getByRole('option', { name: 'Chuyển khoản' }).click()
  await dialog.getByRole('checkbox', { name: 'Báo vào nhóm Telegram' }).click()
  await dialog.getByRole('button', { name: 'Xác nhận đã chi' }).click()
  await expect(admin.getByText('Đã đánh dấu đã chi')).toBeVisible()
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
  await expect(admin.getByTitle('Vượt hạn mức tháng')).toBeVisible()
})

test('người gửi mở đơn thành popup tại trang Duyệt và rút đơn từ tab Tôi đã gửi', async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage()
  await sendRequest(staff, 'Đổi ý (e2e rút)')

  await staff.goto('/approvals?tab=sent')
  const row = staff.getByRole('row', { name: /Ứng lương/ }).filter({ hasText: 'Đổi ý (e2e rút)' })
  await row.getByRole('link').click()
  await expect(staff.getByRole('dialog')).toContainText('Đổi ý (e2e rút)')
  await staff.keyboard.press('Escape')
  await expect(staff).toHaveURL(/\/approvals\?tab=sent$/)

  await row.getByRole('button', { name: 'Rút đơn' }).click()
  await staff.getByRole('button', { name: 'Rút đơn' }).last().click()
  await expect(row).toHaveCount(0)
})

test('Đề nghị chi chỉ có khoản chờ chi và đã chi; phiếu chưa duyệt có đường sang trang Duyệt', async ({ page }) => {
  await signIn(page, 'admin')
  await page.goto('/payments')
  await expect(page.getByRole('button', { name: 'Duyệt', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Chờ duyệt|Từ chối/ })).toHaveCount(0)
  await page.getByRole('link', { name: /phiếu chờ bạn duyệt/ }).click()
  await expect(page).toHaveURL(/\/approvals\?tab=todo&kind=payment$/)
})

test('nhân viên được báo rõ ở Đề nghị chi: không sửa ở đây, sửa ở trang Duyệt', async ({ page }) => {
  await signIn(page, 'staff')
  await page.goto('/payments')
  await expect(page.getByText('Trang này không sửa phiếu.', { exact: false })).toBeVisible()
})
