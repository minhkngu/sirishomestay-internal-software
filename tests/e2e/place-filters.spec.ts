import { expect, test, type Page } from '@playwright/test'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

// Mọi trang (và tab) có dữ liệu gắn với toà, phòng đều có đủ hai bộ lọc: toà và phòng.
const TOA = /Tất cả toà|Toà \(\d+\)|Mọi toà|Tất cả cơ sở|^Toà$/m
const PHONG = /Tất cả phòng|Phòng \(\d+\)|Mọi phòng|Mọi vị trí|Tất cả vị trí|Chọn toà trước|^Phòng$/m

const PAGES: { url: string; tab?: string }[] = [
  { url: '/' },
  { url: '/tenants' },
  { url: '/contracts' },
  { url: '/invoices' },
  { url: '/cashbook' },
  { url: '/rooms' },
  { url: '/assets' },
  { url: '/incidents' },
  { url: '/purchasing' },
  { url: '/maintenance' },
  { url: '/meters' },
  { url: '/short-term-guests' },
  { url: '/short-term-cash', tab: 'Chờ xử lý' },
  { url: '/short-term-cash', tab: 'Nhân viên ứng' },
  { url: '/short-term-cash', tab: 'Tiền dư khách' },
  { url: '/housekeeping', tab: 'Lịch dọn ngày mai' },
  { url: '/housekeeping' },
]

async function hasFilters(page: Page) {
  const body = page.locator('main, body').first()
  const text = await body.innerText()
  return { toa: TOA.test(text), phong: PHONG.test(text) }
}

test('mọi trang gắn với toà, phòng đều có bộ lọc toà và phòng', async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto('/login')
  await page.getByRole('button', { name: /^Admin/ }).click()
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  const missing: string[] = []
  for (const { url, tab } of PAGES) {
    await page.goto(url)
    await page.waitForLoadState('networkidle')
    if (tab) await page.getByRole('tab', { name: new RegExp(tab) }).click()
    // Quỹ tiền mặt chỉ hiện bộ lọc phòng sau khi chọn toà.
    if (url === '/short-term-cash') await pickToa(page, 'Bình Thạnh')
    const f = await hasFilters(page)
    if (!f.toa || !f.phong)
      missing.push(`${url}${tab ? ` [${tab}]` : ''}: ${!f.toa ? 'thiếu toà ' : ''}${!f.phong ? 'thiếu phòng' : ''}`)
  }
  expect(missing).toEqual([])
})

async function pickToa(page: Page, name: string) {
  await page
    .locator('summary', { hasText: /Tất cả toà|Toà \(\d+\)/ })
    .first()
    .click()
  await page.getByRole('checkbox', { name, exact: true }).first().click()
  await page.keyboard.press('Escape')
}

// Bộ lọc phải lọc thật: chọn "Phòng 101" thì mọi dòng còn lại thuộc phòng 101 (hoặc ít dòng hơn khi trang không hiện mã phòng).
type Case = {
  url: string
  tab?: string
  rows: string
  mustContain?: string | RegExp
  /** Phòng chọn trong bộ lọc; mặc định Phòng 101 ở Bình Thạnh (toà đầu danh sách). */
  room?: string
  /** Trang dùng ô chọn một phòng thay vì bộ lọc nhiều phòng. */
  select?: boolean
  /** Trang chỉ lọc theo toà (Mua hàng). */
  noRoom?: boolean
}
const CASES: Case[] = [
  { url: '/', rows: 'main table tbody tr' },
  { url: '/tenants', rows: 'tbody tr' },
  { url: '/contracts', rows: 'tbody tr', mustContain: 'Phòng 101' },
  { url: '/invoices', rows: 'tbody tr', mustContain: '101' },
  // Sổ quỹ mặc định chỉ hiện tháng hiện tại; xem tất cả tháng để ca không phụ thuộc ngày chạy.
  { url: '/cashbook?month=all', rows: 'tbody tr', mustContain: 'Phòng 101' },
  {
    url: '/incidents?view=list',
    rows: 'ul[class*="divide-y"] > li',
    mustContain: 'Phòng 101',
    room: 'Phòng 101 · Thảo Điền',
  },
  { url: '/purchasing', rows: 'ul[class*="divide-y"] > li', select: true, noRoom: true },
  { url: '/short-term-guests', rows: 'tbody tr' },
  { url: '/short-term-cash', rows: 'tbody tr' },
  { url: '/short-term-cash', tab: 'Chờ xử lý', rows: 'tbody tr' },
  { url: '/short-term-cash', tab: 'Nhân viên ứng', rows: '[data-slot=tabs-content] ul[aria-label] > li' },
  { url: '/short-term-cash', tab: 'Tiền dư khách', rows: 'tbody tr' },
  { url: '/housekeeping', rows: '[data-slot=tabs-content] .group.relative' },
  {
    url: '/housekeeping',
    tab: 'Lịch dọn ngày mai',
    rows: '[data-slot=tabs-content] li, [data-slot=tabs-content] tbody tr',
  },
]

async function rowTexts(page: Page, sel: string): Promise<string[]> {
  const texts = await page.locator(sel).allInnerTexts()
  return texts.filter((t) => t.trim() && !/Không có|Chưa có/.test(t))
}

for (const c of CASES) {
  test(`chọn phòng thì lọc thật: ${c.url}${c.tab ? ` [${c.tab}]` : ''}`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('/login')
    await page.getByRole('button', { name: /^Admin/ }).click()
    await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
    await page.goto(c.url)
    await page.waitForLoadState('networkidle')
    if (c.tab) await page.getByRole('tab', { name: new RegExp(c.tab) }).click()
    const before = (await rowTexts(page, c.rows)).length
    const toaName = (c.room ?? 'Phòng 101 · Bình Thạnh').split(' · ')[1]
    if (c.noRoom) {
      await page.getByRole('combobox', { name: 'Toà' }).click()
      await page.getByRole('option', { name: toaName }).click()
      await expect(page.getByRole('combobox', { name: 'Phòng' })).toHaveCount(0)
    } else if (c.select) {
      // Chưa chọn toà thì ô phòng bị khoá.
      await expect(page.getByRole('combobox', { name: 'Phòng' })).toBeDisabled()
      await page.getByRole('combobox', { name: 'Toà' }).click()
      await page.getByRole('option', { name: toaName }).click()
      await page.getByRole('combobox', { name: 'Phòng' }).click()
      await page
        .getByRole('option', { name: /^Phòng/ })
        .first()
        .click()
    } else {
      // Chưa chọn toà thì bộ lọc phòng bị khoá; riêng Quỹ tiền mặt thì chưa hiện.
      if (c.url === '/short-term-cash')
        await expect(page.locator('summary', { hasText: /phòng|Chọn toà trước/ })).toHaveCount(0)
      else await expect(page.locator('summary', { hasText: 'Chọn toà trước' }).first()).toBeVisible()
      await pickToa(page, toaName)
      await page
        .locator('summary', { hasText: /Tất cả phòng|Phòng \(\d+\)/ })
        .first()
        .click()
      await page.getByLabel('Tìm phòng').first().fill('101')
      await page
        // Đã chọn một toà thì nhãn phòng không còn ghi tên toà.
        .getByRole('checkbox', { name: 'Phòng 101', exact: true })
        .first()
        .click()
      await expect(page.locator('summary', { hasText: 'Phòng (1)' }).first()).toBeVisible()
      await page.keyboard.press('Escape')
    }
    await page.waitForTimeout(300)
    const after = await rowTexts(page, c.rows)
    expect(after.length, 'sau lọc không được nhiều dòng hơn').toBeLessThanOrEqual(before)
    if (c.url === '/tenants') await expect(page.getByRole('link', { name: 'John Miller', exact: true })).toBeVisible()
    if (c.mustContain) {
      expect(after.length, 'có dữ liệu phòng 101 thì phải còn dòng').toBeGreaterThan(0)
      for (const t of after)
        expect(c.mustContain instanceof RegExp ? c.mustContain.test(t) : t.includes(c.mustContain)).toBe(true)
    }
  })
}

test('điện thoại: thanh lọc toà, phòng không tràn ngang', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/login')
  await page.getByRole('button', { name: /^Admin/ }).click()
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  const overflow: string[] = []
  for (const url of [
    '/',
    '/tenants',
    '/contracts',
    '/invoices',
    '/cashbook',
    '/incidents',
    '/short-term-guests',
    '/short-term-cash',
    '/housekeeping',
  ]) {
    await page.goto(url)
    await page.waitForLoadState('networkidle')
    const { toa, phong } = await hasFilters(page)
    if (!toa || (!phong && url !== '/short-term-cash')) overflow.push(`${url}: thiếu bộ lọc`)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (wide > 2) {
      // Chỉ tính phần tử rộng quá khung mà không nằm trong vùng tự cuộn ngang (bảng có overflow-x-auto thì cuộn riêng, không làm tràn trang)
      const culprits = await page.evaluate(() => {
        const vw = window.innerWidth
        const out: string[] = []
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect()
          if (!r.width || r.right <= vw + 2) continue
          let p = el.parentElement
          let scroller = false
          while (p) {
            const o = getComputedStyle(p).overflowX
            if (o === 'auto' || o === 'scroll' || o === 'hidden') {
              scroller = true
              break
            }
            p = p.parentElement
          }
          if (!scroller) out.push(`${el.tagName}.${String(el.className).slice(0, 50)} → ${Math.round(r.right)}px`)
        }
        return out.slice(0, 3)
      })
      overflow.push(`${url}: tràn ngang ${wide}px, thủ phạm: ${culprits.join(' | ') || '(không rõ)'}`)
    }
  }
  expect(overflow).toEqual([])
})
