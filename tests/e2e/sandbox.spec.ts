import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

// Xem thử quyền (docs/superpowers/specs/2026-12-21-xem-thu-quyen-design.md). Ca này chỉ đổi cookie và ghi một dòng
// nhật ký "xem thử" (không đụng dữ liệu nghiệp vụ). Việc "thao tác ghi không để lại gì" được kiểm ở
// tests/integration/sandbox-rollback.test.ts, vì ca giao diện cần dữ liệu cô lập riêng.

test('admin vào xem thử từ nút, đổi người bằng dropdown trên thanh, menu thu gọn, thoát', async ({ page }) => {
  await signIn(page, 'admin')
  await page.goto('/users')
  await page.getByRole('button', { name: 'Xem thử quyền', exact: true }).click()

  const banner = page.locator('[data-sandbox-banner]')
  await expect(banner).toBeVisible()

  // Đổi sang nhân viên lễ tân ngay trên thanh, ở nguyên trang đang xem
  await banner.getByRole('combobox', { name: 'Xem như tài khoản' }).click()
  await page.getByRole('option', { name: /^Vy/ }).click()
  await expect(banner.getByRole('combobox', { name: 'Xem như tài khoản' })).toContainText('Vy')
  await expect(page.getByRole('link', { name: 'Người dùng', exact: true })).toHaveCount(0)

  // Dropdown Quyền mở ra bảng quyền mặc định (Xem, Sửa, Xoá) để tick ngay trên thanh
  await banner.getByRole('button', { name: 'Chỉnh tạm quyền' }).click()
  await expect(page.getByRole('dialog').getByRole('checkbox').first()).toBeVisible()
  await page.keyboard.press('Escape')

  await banner.getByRole('button', { name: 'Thoát' }).click()
  await expect(banner).toHaveCount(0)
})

test('người không phải admin không thấy lối vào xem thử quyền', async ({ page }) => {
  await signIn(page, 'vy')
  await page.goto('/users')
  await expect(page.getByRole('button', { name: 'Xem thử quyền', exact: true })).toHaveCount(0)
  await expect(page.locator('[data-sandbox-banner]')).toHaveCount(0)
})
