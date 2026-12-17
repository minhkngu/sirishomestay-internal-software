import { expect, test, type Page } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần môi trường có dữ liệu mẫu')

async function openLoadingContract(page: Page) {
  await signIn(page)
  await page.goto('/contracts')
  await page.waitForLoadState('networkidle')
  await page.locator('tbody tr a[href^="/contracts/"]').first().click()
  return page.getByRole('dialog', { name: 'Chi tiết hợp đồng' })
}

/** Chờ chi tiết tải xong để chắc không còn lần điều hướng nào đang chạy. */
const settle = (page: Page) => page.waitForTimeout(3000)

test('bấm Đóng khi popup chi tiết đang tải chỉ lùi một bước', async ({ page }) => {
  const popup = await openLoadingContract(page)
  await popup.getByRole('button', { name: 'Đóng' }).click()
  await settle(page)
  await expect(page).toHaveURL(/\/contracts$/)
})

test('bấm vào trong popup đang tải không làm popup đóng', async ({ page }) => {
  const popup = await openLoadingContract(page)
  await popup.getByRole('heading', { name: 'Chi tiết hợp đồng' }).click()
  await settle(page)
  await expect(popup).toBeVisible()
  await expect(page).toHaveURL(/\/contracts\/[0-9a-f-]{36}$/)
})
