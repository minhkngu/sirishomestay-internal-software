import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần môi trường demo cô lập')

test('thêm lô mua hàng và đặt cọc từ Quỹ tiền mặt tại toà', async ({ page }) => {
  await signIn(page)
  await page.goto('/purchasing')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Thêm lô mua hàng' }).click()
  const form = page.getByRole('dialog').first()
  await form.getByRole('button', { name: 'Chọn sản phẩm cần mua' }).click()
  await page.getByRole('option').first().click()
  await form.getByLabel('Số lượng', { exact: true }).fill('1')
  await form.getByRole('button', { name: 'Theo tổng giá' }).click()
  await form.getByLabel('Tổng giá').fill('12000000')
  const note = `Lô E2E ${Date.now()}`
  await form.getByLabel('Ghi chú').fill(note)
  await form.getByRole('button', { name: 'Tạo lô' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page
    .getByRole('button', { name: /^Chi tiền / })
    .first()
    .click()
  const spend = page.getByRole('dialog')
  await spend.getByRole('button', { name: 'Đặt cọc', exact: true }).click()
  await spend.getByLabel('Số tiền').fill('5000000')
  await expect(spend.getByRole('button', { name: 'Ngoài quỹ' })).toHaveCount(0)
  await spend.getByRole('button', { name: 'Chi tiền', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
