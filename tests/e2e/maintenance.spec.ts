import { expect, test } from '@playwright/test'
import { loginAdmin } from './helpers'

test('thêm việc định kỳ và ghi đã làm', async ({ page }) => {
  await loginAdmin(page)
  await page.goto('/maintenance')
  await page.getByRole('button', { name: 'Thêm việc định kỳ' }).click()
  await page.getByLabel('Tên việc').fill('Vệ sinh máy lạnh')
  await page.getByRole('button', { name: 'Thêm việc' }).click()
  await expect(page.getByText('Vệ sinh máy lạnh')).toBeVisible()
  await page.getByRole('button', { name: 'Ghi đã làm' }).first().click()
  await expect(page.getByText('Hạn kế tiếp:')).toBeVisible()
  await page.getByRole('button', { name: 'Ghi đã làm' }).last().click()
  await expect(page.getByText('Cập nhật gần nhất').first()).toBeVisible()
})
