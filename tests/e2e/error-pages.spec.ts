import { test, expect } from '@playwright/test'
import { signIn } from './helpers'

test('mở phòng không tồn tại → báo "Không tìm thấy", menu vẫn còn', async ({ page }) => {
  await signIn(page)
  await page.goto('/rooms/00000000-0000-0000-0000-000000000000')
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang này' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Hoá đơn' })).toBeVisible()
  await expect(page.getByText('Application error')).toHaveCount(0)
})
