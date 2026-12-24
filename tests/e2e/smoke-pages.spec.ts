import { test, expect } from '@playwright/test'
import { NAV_ROUTES, SUB_ROUTES } from '../../src/components/app-shell/nav-routes'
import { signIn } from './helpers'

const NAV_ITEMS = [...NAV_ROUTES, ...SUB_ROUTES]

for (const { href, label } of NAV_ITEMS) {
  test(`mở ${label} (${href}) và trang chi tiết không gặp lỗi`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await signIn(page)
    await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
    await page.goto(href)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(/Application error|Trang này đang gặp lỗi/)).toHaveCount(0)
    const links = await page.locator('main a[href]').all()
    for (const link of links) {
      const target = await link.getAttribute('href')
      if (
        target &&
        /^\/[a-z-]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:[?#].*)?$/i.test(target)
      ) {
        await page.goto(target)
        await page.waitForLoadState('networkidle')
        await expect(page.getByText(/Application error|Trang này đang gặp lỗi/)).toHaveCount(0)
        break
      }
    }
    expect(errors).toEqual([])
  })
}

test('lọc hoá đơn theo toà được giữ sau khi tải lại', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  await page.goto('/invoices?view=all')
  await page.locator('summary').filter({ hasText: 'Tất cả toà' }).click()
  const box = page.locator('details').getByRole('checkbox').first()
  const label = await box.locator('..').textContent()
  // Trạng thái ô tick lấy từ URL nên đổi sau một nhịp: bấm rồi chờ URL, không dùng check() (kiểm tra đổi trạng thái ngay)
  await box.click()
  await expect(page).toHaveURL(/toa=/)
  await page.reload()
  await page.getByText('Toà (1)').click()
  await expect(page.getByRole('checkbox', { name: label?.trim() })).toBeChecked()
})
