import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

test('điện thoại: nút + gom các việc thêm, bấm mới hiện menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  await page.goto('/invoices')

  const single = page.getByRole('link', { name: 'Tạo hoá đơn lẻ' })
  await expect(single).toBeHidden()
  const plus = page.getByRole('button', { name: 'Thêm mới' })
  await plus.click()
  await expect(single).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tạo hoá đơn hàng loạt' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(single).toBeHidden()
})
