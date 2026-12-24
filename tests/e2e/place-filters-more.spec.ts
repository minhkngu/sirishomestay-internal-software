import { expect, test, type Page } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')
test.use({ actionTimeout: 20_000 })
// Danh sách tải lại từ máy chủ sau khi đổi bộ lọc hoặc trạng thái; chờ rộng hơn mặc định để khỏi chập chờn.
expect.configure({ timeout: 15_000 })

// Bổ sung cho place-filters.spec.ts: các trang dùng ô chọn toà, vị trí riêng, chọn nhiều phòng, và popup chọn sự cố.

async function rowTexts(page: Page, sel: string): Promise<string[]> {
  const texts = await page.locator(sel).allInnerTexts()
  return texts.filter((t) => t.trim() && !/Không có|Chưa có/.test(t))
}

test('Tài sản: chọn toà rồi phòng thì chỉ còn tài sản của đúng phòng đó', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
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
    for (const t of rows)
      expect(t, `dòng phải thuộc phòng ${code}`).toMatch(new RegExp(`Phòng ${code}\\s*(·\\s*)?Bình Thạnh`))
  }
})

test('Vật tư: chọn toà rồi phòng thì chỉ còn vật tư của đúng phòng đó', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
  await page.goto('/assets')
  await page.waitForLoadState('networkidle')
  await page.getByRole('combobox', { name: 'Lọc kiểu quản lý' }).click()
  await page.getByRole('option', { name: 'Vật tư' }).click()
  await page.getByRole('combobox', { name: 'Lọc toà' }).click()
  await page.getByRole('option', { name: 'Bình Thạnh' }).click()
  await page.getByRole('combobox', { name: 'Lọc vị trí' }).click()
  await page.getByRole('option', { name: 'Phòng 101', exact: true }).click()
  await page.waitForTimeout(300)
  const rows = await rowTexts(page, 'tbody tr')
  expect(rows.length, 'có vật tư ở phòng 101').toBeGreaterThan(0)
  for (const t of rows) expect(t).toMatch(/Phòng 101\s*(·\s*)?Bình Thạnh/)
})

test('Phòng: chọn toà rồi phòng thì chỉ còn đúng các phòng đã chọn', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
  await page.goto('/rooms')
  await page.waitForLoadState('networkidle')
  const cards = page.locator('main a[href*="/rooms/"]')
  const all = await cards.count()
  await page
    .locator('summary', { hasText: /Tất cả toà|Toà \(\d+\)/ })
    .first()
    .click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).first().click()
  await page.keyboard.press('Escape')
  await expect.poll(() => cards.count()).toBeLessThan(all)
  await page
    .locator('summary', { hasText: /Tất cả phòng|Phòng \(\d+\)/ })
    .first()
    .click()
  for (const code of ['101', '102'])
    await page
      .getByRole('checkbox', { name: `Phòng ${code}`, exact: true })
      .first()
      .click()
  await page.keyboard.press('Escape')
  await expect.poll(() => cards.count()).toBe(2)
  const texts = await cards.allInnerTexts()
  expect(texts.map((t) => t.trim().split(/\s/)[0]).sort()).toEqual(['101', '102'])
})

test('Nhắc việc: chọn toà thì chỉ còn việc của toà đó, chọn thêm phòng thì thu hẹp tiếp', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
  await page.waitForLoadState('networkidle')
  // Việc gom theo loại: mở mọi nhóm và hiện hết rồi mới đếm dòng.
  const closed = page.locator('main section button[aria-expanded="false"]')
  while ((await closed.count()) > 0) await closed.first().click()
  const more = page.getByRole('button', { name: /Xem thêm \d+ việc/ })
  while ((await more.count()) > 0) await more.first().click()
  const rows = () => rowTexts(page, 'main ul.divide-y > li')
  const before = (await rows()).length
  await page
    .locator('summary', { hasText: /Tất cả toà|Toà \(\d+\)/ })
    .first()
    .click()
  await page.getByRole('checkbox', { name: 'Thảo Điền', exact: true }).first().click()
  await expect.poll(() => new URL(page.url()).searchParams.get('toa')).toBeTruthy()
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await rows()).filter((t) => t.includes('Bình Thạnh')).length).toBe(0)
  const byToa = await rows()
  expect(byToa.length, 'còn việc của Thảo Điền').toBeGreaterThan(0)
  expect(byToa.length).toBeLessThanOrEqual(before)
  for (const t of byToa) expect(t).toContain('Thảo Điền')
  await page
    .locator('summary', { hasText: /Tất cả phòng|Phòng \(\d+\)/ })
    .first()
    .click()
  await page.getByRole('checkbox', { name: 'Phòng 101', exact: true }).first().click()
  await expect.poll(() => new URL(page.url()).searchParams.get('phong')).toBeTruthy()
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await rows()).length).toBeGreaterThan(0)
  await expect.poll(async () => (await rows()).length).toBeLessThan(byToa.length)
  const byRoom = await rows()
  expect(byRoom.length, 'còn việc của phòng 101').toBeGreaterThan(0)
  // Dòng phụ ghi rõ phòng nên kiểm được từng dòng.
  for (const t of byRoom) {
    expect(t).toContain('Thảo Điền')
    // Thẻ việc ghi số phòng trên biển phòng, không kèm chữ "Phòng".
    expect(t).toMatch(/Phòng 101|(^|\n)101(\n|$)/)
  }
})

test('Chỉ số: chọn toà rồi phòng thì mọi lần chốt đều của phòng đó', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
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
    .poll(
      async () => (await rowTexts(page, 'tbody tr')).filter((t) => !/Phòng 101\s*(·\s*)?Bình Thạnh/.test(t)).length,
      {
        timeout: 15_000,
      },
    )
    .toBe(0)
  expect((await rowTexts(page, 'tbody tr')).length, 'có lần chốt của phòng 101').toBeGreaterThan(0)
})

test('Bảo trì định kỳ: ô vị trí khoá đến khi chọn toà, rồi lọc đúng việc của phòng', async ({ page }) => {
  test.setTimeout(150_000)
  await signIn(page)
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
      await page
        .getByRole('dialog')
        .getByRole('checkbox', { name: `Phòng 10${i + 1}`, exact: true })
        .click()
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
    // Cùng bộ lọc áp ở các tab khác: "Tất cả" vẫn chỉ có việc phòng 101, "Đã tắt" không có việc nào của ta.
    await page.getByRole('tab', { name: 'Tất cả' }).click()
    await expect(page.getByText(names[0])).toBeVisible()
    await expect(page.getByText(names[1])).toHaveCount(0)
    await page.getByRole('tab', { name: 'Đã tắt' }).click()
    await expect(page.getByText(names[0])).toHaveCount(0)

    // Tắt hẳn việc phòng 101 rồi lọc trong tab "Đã tắt".
    await page.getByRole('tab', { name: 'Tất cả' }).click()
    await page.getByRole('button', { name: names[0] }).first().click()
    await page.getByRole('button', { name: 'Tắt việc' }).click()
    await expect(page.getByRole('button', { name: 'Bật lại' })).toBeVisible()
    await page.goto('/maintenance')
    await page.waitForLoadState('networkidle')
    await page.getByRole('tab', { name: 'Đã tắt' }).click()
    await expect(page.getByText(names[0])).toBeVisible()
    await expect(page.getByText(names[1])).toHaveCount(0)
    await page.getByRole('combobox', { name: 'Toà' }).click()
    await page.getByRole('option', { name: 'Bình Thạnh' }).click()
    await page.getByRole('combobox', { name: 'Vị trí' }).click()
    await page.getByRole('option', { name: 'Phòng 102', exact: true }).click()
    await expect(page.getByText(names[0])).toHaveCount(0)
    await page.getByRole('combobox', { name: 'Vị trí' }).click()
    await page.getByRole('option', { name: 'Phòng 101', exact: true }).click()
    await expect(page.getByText(names[0])).toBeVisible()
  } finally {
    await page.goto('/maintenance')
    await page.waitForLoadState('networkidle')
    // Việc đã tắt chỉ hiện ở tab "Tất cả".
    await page.getByRole('tab', { name: 'Tất cả' }).click()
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

test('chọn nhiều phòng thì chỉ còn các phòng đã chọn (Khách hàng)', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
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
  await signIn(page)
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
  await expect(page.locator('summary', { hasText: /Tất cả phòng|Phòng \(\d+\)|Chọn toà trước/ })).toHaveCount(0)
  expect(page.url()).not.toContain('phong=')
})

test('popup chọn sự cố ở khoản chi: ô phòng khoá đến khi chọn toà', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page)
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
  await signIn(page)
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
  await signIn(page)
  await page.goto('/tenants')
  await page.waitForLoadState('networkidle')
  await page.locator('summary', { hasText: 'Tất cả toà' }).click()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.locator('summary', { hasText: 'Tất cả phòng' }).click()
  await page.getByRole('checkbox', { name: 'Phòng 101', exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.get('phong')).toBeTruthy()
  await page.keyboard.press('Escape')
  const room = new URL(page.url()).searchParams.get('phong')
  await page.locator('summary', { hasText: 'Toà (1)' }).click()
  await page.getByRole('checkbox', { name: 'Thảo Điền', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Thảo Điền', exact: true })).toBeChecked()
  await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true })).not.toBeChecked()
  const toa = new URL(page.url()).searchParams.get('toa')
  expect(room).toBeTruthy()
  expect(toa).toBeTruthy()
  await page.goto(`/tenants?toa=${toa}&phong=${room}&kiemtra=giu`)
  await expect.poll(() => new URL(page.url()).searchParams.get('phong')).toBeNull()
  await expect(page.locator('summary', { hasText: 'Tất cả phòng' })).toBeVisible()
  expect(new URL(page.url()).searchParams.get('kiemtra')).toBe('giu')
})

// Quét mọi tab của các trang có phòng, toà (Liên hệ không gắn phòng; biên bản bàn giao nằm trong Hợp đồng, không có trang riêng): tab nào cũng phải có đủ hai bộ lọc.
const TOA = /Tất cả toà|Toà \(\d+\)|Mọi toà|Tất cả cơ sở|^Toà$/m
const PHONG = /Tất cả phòng|Phòng \(\d+\)|Mọi phòng|Mọi vị trí|Tất cả vị trí|Chọn toà trước|^Phòng$/m
const SWEEP = [
  '/',
  '/assets',
  '/maintenance',
  '/short-term-cash',
  '/housekeeping',
  '/incidents?view=list',
  '/incidents?view=board',
]

test('mọi tab của các trang có phòng, toà đều có đủ bộ lọc toà và phòng', async ({ page }) => {
  test.setTimeout(240_000)
  await signIn(page)
  const missing: string[] = []
  for (const url of SWEEP) {
    await page.goto(url)
    await page.waitForLoadState('networkidle')
    const tabs = (await page.getByRole('tab').allInnerTexts()).map((t) => t.split('\n')[0].trim())
    for (const tab of tabs.length ? tabs : ['']) {
      if (tab) await page.getByRole('tab', { name: tab }).first().click()
      await page.waitForTimeout(400)
      let text = await page.locator('main, body').first().innerText()
      const label = `${url}${tab ? ` [${tab}]` : ''}`
      if (!TOA.test(text)) missing.push(`${label}: thiếu toà`)
      if (!PHONG.test(text) && (await page.locator('summary', { hasText: /Tất cả toà/ }).count()) > 0) {
        await page
          .locator('summary', { hasText: /Tất cả toà/ })
          .first()
          .click()
        await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).first().click()
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
        text = await page.locator('main, body').first().innerText()
      }
      if (!PHONG.test(text)) missing.push(`${label}: thiếu phòng`)
    }
  }
  expect(missing).toEqual([])
})

// Không dựa vào danh sách tự liệt kê: đi theo mọi liên kết ở thanh bên, mọi tab; trang nào có nhắc tới phòng cụ thể
// (ví dụ "Phòng 101") thì phải có đủ lọc toà và phòng.
test('quét thanh bên: trang nào hiện dữ liệu phòng đều có đủ bộ lọc toà và phòng', async ({ page }) => {
  test.setTimeout(400_000)
  await signIn(page)
  const hrefs = await page
    .locator('nav a[href^="/"]')
    .evaluateAll((els) => [...new Set(els.map((e) => (e as HTMLAnchorElement).getAttribute('href') ?? ''))])
  expect(hrefs.length, 'tìm thấy các mục ở thanh bên').toBeGreaterThan(10)
  const visited: string[] = []
  const missing: string[] = []
  for (const url of hrefs) {
    await page.goto(url)
    await page.waitForLoadState('networkidle')
    const tabs = (await page.getByRole('tab').allInnerTexts()).map((t) => t.split('\n')[0].trim())
    for (const tab of tabs.length ? tabs : ['']) {
      if (tab) await page.getByRole('tab', { name: tab }).first().click()
      await page.waitForTimeout(300)
      const text = await page.locator('main, body').first().innerText()
      const label = `${url}${tab ? ` [${tab}]` : ''}`
      visited.push(label)
      // Số ngay sau "/" hay "." là ngày, số tiền ("12/2026 · ", "53.637.306 · "), không phải mã phòng.
      if (!/Phòng \d+|Phòng [A-Z]\d*|(?<![\d./])\d{3,4} · /.test(text)) continue
      if (!TOA.test(text)) missing.push(`${label}: thiếu toà`)
      if (!PHONG.test(text) && (await page.locator('summary', { hasText: /Tất cả toà/ }).count()) > 0) {
        await page
          .locator('summary', { hasText: /Tất cả toà/ })
          .first()
          .click()
        await page.getByRole('checkbox', { name: 'Bình Thạnh', exact: true }).first().click()
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
        const afterText = await page.locator('main, body').first().innerText()
        if (!PHONG.test(afterText)) missing.push(`${label}: thiếu phòng`)
      } else if (!PHONG.test(text)) {
        missing.push(`${label}: thiếu phòng`)
      }
    }
  }
  console.log(`Đã quét ${visited.length} trang, tab: ${visited.join(', ')}`)
  expect(missing).toEqual([])
})
