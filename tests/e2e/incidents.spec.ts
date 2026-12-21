import { test, expect } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')
test('xem ảnh thu nhỏ, phóng to và xoá ảnh sự cố', async ({ page }) => {
  await signIn(page)
  await page.goto('/incidents/new')
  const title = `Ảnh sự cố thử ${Date.now()}`
  await page.getByLabel('Tiêu đề').fill(title)
  await page.getByRole('button', { name: 'Báo sự cố', exact: true }).click()
  await page.getByRole('button', { name: 'Xem', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Chụp ảnh' })).toBeVisible()
  const name = 'anh-su-co.png'
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 360
    canvas.getContext('2d')!.fillRect(0, 0, 400, 360)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const thumbnail = page.getByRole('img', { name, exact: true })
  await expect(thumbnail).toHaveJSProperty('naturalWidth', 300)
  await page.getByRole('button', { name: `Phóng to ${name}`, exact: true }).click()
  const preview = page.getByRole('dialog', { name })
  await expect(preview.getByRole('img', { name, exact: true })).toHaveJSProperty('naturalWidth', 400)
  await preview.getByRole('button', { name: 'Đóng', exact: true }).click()

  const detailUrl = page.url()
  await page.goto('/incidents')
  await page.getByLabel('Tìm sự cố').fill(title)
  await page.getByRole('button', { name: title, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog.getByRole('img', { name, exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: `Phóng to ${name}` }).click()
  await expect(page.getByRole('dialog', { name })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name })).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
  await expect(page.getByLabel('Tìm sự cố')).toHaveValue(title)
  await page.getByRole('button', { name: 'Dạng dòng', exact: true }).click()
  await page.getByRole('button', { name: title, exact: true }).click()
  const rowDialog = page.getByRole('dialog', { name: title })
  await expect(rowDialog.getByRole('img', { name, exact: true })).toBeVisible()
  const remove = rowDialog.getByRole('button', { name: `Xoá ảnh ${name}`, exact: true })
  await remove.click()
  await page.getByRole('button', { name: 'Huỷ', exact: true }).click()
  await expect(rowDialog.getByRole('img', { name, exact: true })).toBeVisible()
  await remove.click()
  await page.getByRole('dialog', { name: 'Xoá ảnh?' }).getByRole('button', { name: 'Xoá ảnh', exact: true }).click()
  await expect(rowDialog.getByRole('img', { name, exact: true })).toHaveCount(0)
  await rowDialog.getByRole('button', { name: 'Đóng', exact: true }).click()
  await page.getByRole('button', { name: title, exact: true }).click()
  await expect(page.getByRole('dialog', { name: title }).getByRole('img', { name, exact: true })).toHaveCount(0)
  await page.goto(detailUrl)
  await page.reload()
  await expect(page.getByRole('img', { name, exact: true })).toHaveCount(0)
})

test('báo sự cố từ trang phòng, chuyển sang Xong', async ({ page }) => {
  await signIn(page)
  await page.goto('/facilities')
  await page
    .getByRole('link', { name: /Bình Thạnh/ })
    .first()
    .click()
  await page.locator('a[href^="/rooms/"]').first().click()
  await page.getByRole('link', { name: 'Báo sự cố' }).click()
  await page.waitForLoadState('networkidle')
  const title = `Sự cố thử ${Date.now()}`
  await page.getByLabel('Tiêu đề').fill(title)
  await page.getByRole('button', { name: 'Báo sự cố' }).click()
  // Báo xong không chuyển sang trang chi tiết: popup đóng, hiện thông báo
  await expect(page.getByText('Đã báo sự cố')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto('/incidents')
  const card = page
    .locator('div')
    .filter({ hasText: title })
    .filter({ has: page.getByRole('button', { name: 'Giao xử lý' }) })
    .last()
  await card.getByRole('button', { name: 'Giao xử lý' }).click()
  const receive = page.getByRole('dialog', { name: 'Giao xử lý sự cố' })
  await receive.getByRole('combobox').click()
  await page.getByRole('option', { name: /Hùng/ }).click()
  await receive.getByRole('button', { name: 'Giao xử lý' }).click()
  await expect(page.getByRole('heading', { name: /Đang xử lý/ })).toBeVisible()
  const inProgress = page.locator('section').filter({ has: page.getByRole('heading', { name: /Đang xử lý/ }) })
  await expect(inProgress.getByText(title)).toBeVisible()
  await inProgress
    .locator('div')
    .filter({ hasText: title })
    .filter({ has: page.getByRole('button', { name: 'Hoàn tất' }) })
    .last()
    .getByRole('button', { name: 'Hoàn tất' })
    .click()
  await expect(
    page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: /^Xong/ }) })
      .getByText(title),
  ).toBeVisible()
})

test('đính ảnh ngay lúc báo sự cố, xem trước, bỏ bớt và ảnh còn lại nằm ở chi tiết', async ({ page }) => {
  await signIn(page)
  await page.goto('/incidents/new')
  const title = `Báo kèm ảnh ${Date.now()}`
  await page.getByLabel('Tiêu đề').fill(title)
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = 160
    canvas.getContext('2d')!.fillRect(0, 0, 200, 160)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const file = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.getByLabel('Chọn ảnh sự cố').setInputFiles([file('hong-1.png'), file('hong-2.png')])
  await expect(page.getByRole('img', { name: 'hong-1.png', exact: true })).toBeVisible()
  await expect(page.getByText('· 2/10')).toBeVisible()
  await page.getByRole('button', { name: 'Bỏ ảnh hong-2.png' }).click()
  await expect(page.getByText('· 1/10')).toBeVisible()

  await page.getByRole('button', { name: 'Báo sự cố', exact: true }).click()
  await page.getByRole('button', { name: 'Xem', exact: true }).click()
  await expect(page.getByRole('img', { name: 'hong-1.png', exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'hong-2.png', exact: true })).toHaveCount(0)
})
