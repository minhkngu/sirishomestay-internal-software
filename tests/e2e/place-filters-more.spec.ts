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

test('Bảo trì định kỳ: ô vị trí khoá đến khi chọn toà, rồi lọc đúng việc của phòng', async ({ page }) => {
  test.setTimeout(150_000)
  await login(page)
  await page.goto('/maintenance')
  await page.waitForLoadState('networkidle')
  const room = page.getByRole('combobox', { name: 'Vị trí' })
  await expect(room).toBeDisabled()

  // Tự tạo hai việc ở hai phòng khác nhau để có dữ liệu thật mà lọc, xong thì xoá.
  const names = ['E2E lọc phòng 101', 'E2E lọc phòng 102']
  try {
    for (const [i, name] of names.entries()) {
      await page.getByRole('button', { name: 'Thêm việc định kỳ' }).click()
      await page.getByLabel('Tên việc').fill(name)
      await page.locator('#job-facility').click()
      await page.getByRole('option', { name: 'Bình Thạnh' }).click()
      await page.locator('#job-room').click()
      await page.getByRole('option', { name: `Phòng 10${i + 1}`, exact: true }).click()
      await page.getByRole('button', { name: 'Thêm việc', exact: true }).click()
      await expect(page.getByText(name)).toBeVisible()
    }
    await page.getByRole('combobox', { name: 'Toà' }).click()
    await page.getByRole('option', { name: 'Bình Thạnh' }).click()
    await expect(room).toBeEnabled()
    await room.click()
    await page.getByRole('option', { name: 'Phòng 101', exact: true }).click()
    await expect(page.getByText(names[0])).toBeVisible()
    await expect(page.getByText(names[1])).toHaveCount(0)
  } finally {
    await page.goto('/maintenance')
    await page.waitForLoadState('networkidle')
    for (const name of names) {
      const row = page.locator('li', { hasText: name }).first()
      if (!(await row.count())) continue
      await row
        .getByRole('button', { name: /Thao tác|Xoá/ })
        .first()
        .click()
      const del = page.getByRole('menuitem', { name: 'Xoá' })
      if (await del.count()) await del.click()
      await page.getByRole('button', { name: 'Xoá', exact: true }).last().click()
      await expect(page.getByText(name)).toHaveCount(0)
    }
  }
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
  // Bảng hiện phòng đang thuê đầu tiên; khách cũng có thể khớp nhờ phòng đang cọc ở toà khác.
  await expect(page.getByRole('link', { name: 'John Miller', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Emma Wilson', exact: true })).toBeVisible()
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
  await page.getByRole('option', { name: 'Thảo Điền' }).click()
  await expect(picker.getByRole('combobox', { name: 'Lọc theo phòng' })).toBeEnabled()
  await picker.getByRole('combobox', { name: 'Lọc theo phòng' }).click()
  await page.getByRole('option', { name: 'Phòng 101', exact: true }).click()
  const items = await picker.locator('ul li button[aria-pressed]').allInnerTexts()
  expect(items.length, 'có sự cố ở Thảo Điền phòng 101').toBeGreaterThan(0)
  for (const t of items) expect(t).toContain('Thảo Điền · Phòng 101')
  // Đổi sang phòng khác thì danh sách đổi theo.
  await picker.getByRole('combobox', { name: 'Lọc theo phòng' }).click()
  await page.getByRole('option', { name: 'Phòng 102', exact: true }).click()
  const other = await picker.locator('ul li button[aria-pressed]').allInnerTexts()
  for (const t of other) expect(t).toContain('Thảo Điền · Phòng 102')
})

test('đổi toà và bỏ phòng không thuộc toà trong cùng một lần cập nhật URL', async ({ page }) => {
  await login(page)
  await page.goto('/tenants?kiemtra=giu')
  await page.waitForLoadState('networkidle')
  await page.locator('summary', { hasText: 'Tất cả toà' }).click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.locator('summary', { hasText: 'Tất cả phòng' }).click()
  await page.getByRole('checkbox', { name: 'Phòng 101', exact: true }).click()
  await page.keyboard.press('Escape')
  const before = new URL(page.url())
  const oldRoom = before.searchParams.get('phong')
  expect(oldRoom).toBeTruthy()
  await page.locator('summary', { hasText: 'Toà (1)' }).click()
  await page.getByRole('checkbox', { name: 'Thảo Điền', exact: true }).click()
  await page.evaluate(() => {
    const original = history.replaceState.bind(history)
    ;(window as Window & { updates?: string[] }).updates = []
    history.replaceState = (data, unused, url) => {
      ;(window as Window & { updates?: string[] }).updates?.push(String(url))
      return original(data, unused, url)
    }
  })
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.get('phong')).toBeNull()
  const updates = await page.evaluate(() => (window as Window & { updates?: string[] }).updates ?? [])
  const selectedToa = new URL(page.url()).searchParams.get('toa')
  expect(updates.length).toBeGreaterThan(0)
  for (const update of updates) {
    const params = new URL(update, page.url()).searchParams
    expect(params.get('toa') === selectedToa && params.get('phong') === oldRoom).toBe(false)
  }
  expect(new URL(page.url()).searchParams.get('kiemtra')).toBe('giu')
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
})

test('link có phòng ngoài toà loại phòng và giữ các tham số khác', async ({ page }) => {
  await login(page)
  await page.goto('/tenants')
  await page.waitForLoadState('networkidle')
  await page.locator('summary', { hasText: 'Tất cả toà' }).click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.locator('summary', { hasText: 'Tất cả phòng' }).click()
  await page.getByRole('checkbox', { name: 'Phòng 101', exact: true }).click()
  await page.keyboard.press('Escape')
  const room = new URL(page.url()).searchParams.get('phong')
  await page.locator('summary', { hasText: 'Toà (1)' }).click()
  await page.getByRole('checkbox', { name: 'Thảo Điền', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).click()
  const toa = new URL(page.url()).searchParams.get('toa')
  expect(room).toBeTruthy()
  expect(toa).toBeTruthy()
  await page.goto(`/tenants?toa=${toa}&phong=${room}&kiemtra=giu`)
  await expect.poll(() => new URL(page.url()).searchParams.get('phong')).toBeNull()
  await expect(page.locator('summary', { hasText: 'Tất cả phòng' })).toBeVisible()
  expect(new URL(page.url()).searchParams.get('kiemtra')).toBe('giu')
})
