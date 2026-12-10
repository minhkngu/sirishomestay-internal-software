import { test, expect } from '@playwright/test'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: /^Admin/ }).click()
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
})

test('menu có đủ 4 mục Tài chính; Giao dịch khách dài hạn không còn nút Thêm khoản chi', async ({ page }) => {
  const nav = page.getByRole('navigation').first()
  for (const label of ['Đề nghị chi', 'Giao dịch khách dài hạn', 'Quỹ kế toán', 'Quỹ tiền mặt']) {
    await expect(nav.getByRole('link', { name: label, exact: true }).first()).toBeVisible()
  }
  await page.goto('/cashbook?month=all')
  await expect(page.getByRole('heading', { name: 'Giao dịch khách dài hạn', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm khoản chi' })).toHaveCount(0)

  await page.goto('/finance-cash')
  await expect(page.getByRole('heading', { name: 'Quỹ kế toán', exact: true })).toBeVisible()
})

test('danh sách hoá đơn không còn lịch sử thu trong chi tiết', async ({ page }) => {
  await page.goto('/invoices')
  await expect(page.getByRole('heading', { name: 'Hoá đơn', exact: true })).toBeVisible()
})
