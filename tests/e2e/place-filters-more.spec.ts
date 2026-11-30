import { expect, test, type Page } from '@playwright/test'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

// Bổ sung cho place-filters.spec.ts: các trang dùng ô chọn toà, vị trí riêng, chọn nhiều phòng, và popup chọn sự cố.

async function login(page: Page) {
  await page.goto('/login')
  await page.getByRole('button', { name: /^Admin/ }).click()
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
}

async function rowTexts(page: Page, sel: string): Promise<string[]> {
  const texts = await page.locator(sel).allInnerTexts()
  return texts.filter((t) => t.trim() && !/Không có|Chưa có/.test(t))
}

test('Tài sản: chọn toà rồi phòng thì chỉ còn tài sản của đúng phòng đó', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/assets')
  await page.waitForLoadState('networkidle')
  // Chưa chọn toà: menu vị trí không liệt kê phòng.
  await page.getByRole('combobox', { name: 'Lọc vị trí' }).click()
  await expect(page.getByRole('option', { name: /^Phòng 101/ })).toHaveCount(0)
  await page.getByRole('option', { name: 'Tất cả vị trí' }).click()

  await page.getByRole('combobox', { name: 'Lọc toà' }).click()
  await page.getByRole('option', { name: 'Bình Thạnh' }).click()
  for (const code of ['101', '102']) {
    await page.getByRole('combobox', { name: 'Lọc vị trí' }).click()
    await page.getByRole('option', { name: `Phòng ${code}`, exact: true }).click()
    await page.waitForTimeout(300)
    const rows = await rowTexts(page, 'tbody tr')
    expect(rows.length, `có tài sản ở phòng ${code}`).toBeGreaterThan(0)
    for (const t of rows) expect(t, `dòng phải thuộc phòng ${code}`).toContain(`Phòng ${code} · Bình Thạnh`)
  }
})

test('Chỉ số: chọn toà rồi phòng thì mọi lần chốt đều của phòng đó', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/meters')
  await page.waitForLoadState('networkidle')
  await page.getByRole('combobox', { name: 'Toà' }).click()
  await page.getByRole('option', { name: 'Bình Thạnh' }).click()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Phòng', exact: true }).click()
  await page.getByPlaceholder('Tìm phòng…').fill('101')
  await page.getByRole('option', { name: '101', exact: true }).first().click()
  await page.waitForURL(/room=/)
  // Danh sách tải lại từ máy chủ sau khi đổi bộ lọc.
  await expect
    .poll(async () => (await rowTexts(page, 'tbody tr')).filter((t) => !t.includes('Phòng 101 · Bình Thạnh')).length, {
      timeout: 15_000,
    })
    .toBe(0)
  expect((await rowTexts(page, 'tbody tr')).length, 'có lần chốt của phòng 101').toBeGreaterThan(0)
})

test('Bảo trì định kỳ: ô vị trí khoá đến khi chọn toà, rồi chỉ liệt kê phòng của toà', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/maintenance')
  await page.waitForLoadState('networkidle')
  const room = page.getByRole('combobox', { name: 'Vị trí' })
  await expect(room).toBeDisabled()
  await page.getByRole('combobox', { name: 'Toà' }).click()
  await page.getByRole('option', { name: 'Bình Thạnh' }).click()
  await expect(room).toBeEnabled()
  await room.click()
  const options = await page.getByRole('option').allInnerTexts()
  expect(options.filter((o) => /^Phòng/.test(o)).length, 'có phòng của toà để chọn').toBeGreaterThan(0)
  await page.getByRole('option', { name: 'Phòng 101', exact: true }).click()
  await page.waitForTimeout(300)
  const rows = await rowTexts(page, 'ul[class*="divide-y"] > li')
  for (const t of rows) expect(t, 'việc còn lại phải thuộc phòng 101').toContain('101')
})

test('chọn nhiều phòng thì chỉ còn các phòng đã chọn (Khách thuê)', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/tenants')
  await page.waitForLoadState('networkidle')
  const toa = page.locator('summary', { hasText: /Tất cả toà|Toà \(\d+\)/ }).first()
  await toa.click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).first().click()
  await page.keyboard.press('Escape')
  const phong = () => page.locator('summary', { hasText: /Tất cả phòng|Phòng \(\d+\)/ }).first()
  await phong().click()
  await page.getByRole('checkbox', { name: 'Phòng 101', exact: true }).first().click()
  await page.waitForTimeout(300)
  const one = (await rowTexts(page, 'tbody tr')).length
  await page.getByRole('checkbox', { name: 'Phòng 102', exact: true }).first().click()
  await expect(page.locator('summary', { hasText: 'Phòng (2)' }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const rows = await rowTexts(page, 'tbody tr')
  expect(rows.length).toBeGreaterThanOrEqual(one)
  for (const t of rows) expect(/101|102/.test(t)).toBe(true)
})

test('bỏ chọn toà thì phòng đã chọn cũng bỏ theo', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/tenants')
  await page.waitForLoadState('networkidle')
  await page
    .locator('summary', { hasText: /Tất cả toà|Toà \(\d+\)/ })
    .first()
    .click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).first().click()
  await page.keyboard.press('Escape')
  await page
    .locator('summary', { hasText: /Tất cả phòng|Phòng \(\d+\)/ })
    .first()
    .click()
  await page.getByRole('checkbox', { name: 'Phòng 101', exact: true }).first().click()
  await expect(page.locator('summary', { hasText: 'Phòng (1)' }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('summary', { hasText: 'Toà (1)' }).first().click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).first().click()
  await page.keyboard.press('Escape')
  await expect(page.locator('summary', { hasText: 'Chọn toà trước' }).first()).toBeVisible()
  expect(page.url()).not.toContain('phong=')
})

test('popup chọn sự cố ở khoản chi: ô phòng khoá đến khi chọn toà', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/short-term-cash')
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Chi tiền mặt' }).click()
  await page.getByRole('combobox', { name: 'Nội dung chi' }).click()
  await page.getByRole('option', { name: 'Sửa chữa' }).click()
  await page.locator('#cash-incident').click()
  const picker = page.getByRole('dialog').last()
  await expect(picker.getByRole('combobox', { name: 'Lọc theo phòng' })).toBeDisabled()
  await picker.getByRole('combobox', { name: 'Lọc theo toà' }).click()
  await page.getByRole('option', { name: 'Bình Thạnh' }).click()
  await expect(picker.getByRole('combobox', { name: 'Lọc theo phòng' })).toBeEnabled()
})
