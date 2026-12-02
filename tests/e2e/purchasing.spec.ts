import { expect, test } from '@playwright/test'

test('thêm món cần mua và chi cọc từ quỹ', async ({ page }) => {
  await page.goto('/purchasing')
  await page.getByRole('button', { name: 'Thêm món cần mua' }).click()
  await page.getByLabel('Tên món hàng').fill('Máy lạnh Daikin')
  await page.getByLabel('Giá dự kiến').fill('12000000')
  await page.getByRole('button', { name: 'Thêm món' }).click()
  await expect(page.getByText('Máy lạnh Daikin')).toBeVisible()
  await page.getByRole('button', { name: 'Chi tiền' }).first().click()
  await page.getByLabel('Số tiền').fill('5000000')
  await page.getByRole('button', { name: 'Chi tiền' }).last().click()
  await expect(page.getByText('5.000.000 / 12.000.000')).toBeVisible()
})
