import { expect, test } from '@playwright/test'
import { loginAdmin } from './helpers'

test('thêm liên hệ bằng popup và thấy trong danh sách', async ({ page }) => {
  await loginAdmin(page)
  await page.goto('/contacts')
  await page.getByRole('button', { name: 'Thêm liên hệ' }).click()
  await page.getByLabel('Tên', { exact: true }).fill('Anh Tư thợ điện')
  await page.getByLabel('Số điện thoại').fill('0903112233')
  await page.getByRole('button', { name: 'Thêm liên hệ' }).last().click()
  await expect(page.getByText('Anh Tư thợ điện')).toBeVisible()
  await page.getByText('Anh Tư thợ điện').click()
  await expect(page.getByRole('tab', { name: 'Lịch sử' })).toBeVisible()
})
