import { expect, test, type Page } from '@playwright/test'
import { signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

// Kiểm giao diện thật của nút thao tác trên dòng (xem docs/front-end-design.md, mục "Nút thao tác trên dòng"):
// Sửa và Xoá là biểu tượng 32×32, nằm nửa phải của dòng, thứ tự [việc chính] → [RowMoreMenu ⋯] → Sửa → Xoá → [RowExtrasMenu ⋯].

const PAGES = [
  '/tenants',
  '/contracts',
  '/invoices',
  '/payments',
  '/cashbook',
  '/finance-cash',
  '/users',
  '/facilities',
  '/assets',
  '/incidents',
  '/incidents?view=list',
  '/purchasing',
  '/maintenance',
  '/contacts',
  '/meters',
  '/short-term-guests',
  '/short-term-cash',
  '/templates',
]

const LEFT_ACTION_PAGES = new Set([
  '/tenants',
  '/contracts',
  '/invoices',
  '/payments',
  '/cashbook',
  '/purchasing',
  '/short-term-cash',
])

async function audit(page: Page, allowLeft = false) {
  return page.evaluate((leftOk) => {
    const vis = [...document.querySelectorAll<HTMLElement>('button,a')].filter((b) => b.offsetParent !== null)
    const rowOf = (b: HTMLElement) => b.closest('tr,li')
    const isEdit = (b: HTMLElement) =>
      ['Sửa', 'Đổi tên', 'Soạn lại', 'Sửa ghi chú', 'Xem'].includes(b.title) && !!b.querySelector('svg')
    const isDel = (b: HTMLElement) => b.title === 'Xoá' || /không xoá|Còn khoản/.test(b.title || '')
    const isRowExtras = (b: HTMLElement) =>
      b.hasAttribute('data-row-extras') && b.getAttribute('data-row-extras') !== 'more'
    const isMore = (b: HTMLElement) => b.title === 'Thao tác khác' && !isRowExtras(b)
    const issues: string[] = []
    const rows = new Map<Element, HTMLElement[]>()
    for (const b of vis.filter((x) => isEdit(x) || isDel(x) || isMore(x) || isRowExtras(x))) {
      const r = rowOf(b)
      if (!r) continue
      rows.set(r, [...(rows.get(r) ?? []), b])
      const box = b.getBoundingClientRect()
      if (Math.round(box.width) !== 32 || Math.round(box.height) !== 32)
        issues.push(`cỡ ${box.width}x${box.height}: ${b.getAttribute('aria-label')}`)
      const rb = r.getBoundingClientRect()
      if (!leftOk && box.left < rb.left + rb.width * 0.5) issues.push(`nằm nửa trái: ${b.getAttribute('aria-label')}`)
    }
    for (const list of rows.values()) {
      const rank = (b: HTMLElement) => (isMore(b) ? 0 : isEdit(b) ? 1 : isDel(b) ? 2 : 3)
      const ranks = list.map(rank)
      if (ranks.join() !== [...ranks].sort().join())
        issues.push(`sai thứ tự: ${list.map((b) => b.getAttribute('aria-label')).join(' | ')}`)
    }
    // Không còn nút chữ Sửa/Xoá tự dựng trong dòng (trừ RowPrimaryButton của /payments khi chỉ còn 1 thao tác)
    for (const b of vis) {
      if (
        /^(Sửa|Xoá)$/.test((b.textContent || '').trim()) &&
        !b.closest('[role=dialog]') &&
        !b.className.includes('border-primary') &&
        b.closest('table,ul,li,tr')
      )
        issues.push(`nút chữ ${b.textContent?.trim()} trong dòng`)
    }
    return { issues, controls: [...rows.values()].reduce((n, l) => n + l.length, 0) }
  }, allowLeft)
}

test('nút thao tác trên dòng đồng bộ ở mọi danh sách', async ({ page }) => {
  test.setTimeout(300_000)
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  const report: Record<string, string[]> = {}
  let total = 0
  for (const url of PAGES) {
    await page.goto(url)
    await page.waitForLoadState('networkidle')
    const { issues, controls } = await audit(page, LEFT_ACTION_PAGES.has(url))
    total += controls
    if (issues.length) report[url] = issues
  }
  expect(report).toEqual({})
  expect(total).toBeGreaterThan(50)
})

test('Cài đặt: dòng phí có ⋯, Sửa, Xoá đúng thứ tự', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  await page.goto('/settings')
  await page.getByText('Phí dịch vụ', { exact: true }).first().click()
  await page.waitForLoadState('networkidle')
  const { issues, controls } = await audit(page)
  expect(issues).toEqual([])
  expect(controls).toBeGreaterThan(10)
})

test('Tài sản: menu ⋯ của dòng có "Sao chép link" ra link riêng của dòng', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  await page.goto('/assets')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    const w = window as unknown as { __copied?: string }
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => void (w.__copied = t) },
      configurable: true,
    })
  })
  await page.getByRole('button', { name: 'Thao tác khác' }).first().click()
  await page.getByRole('menuitem', { name: 'Sao chép link' }).click()
  const copied = await page.evaluate(() => (window as unknown as { __copied?: string }).__copied)
  expect(copied).toMatch(/\/assets\/[0-9a-f-]{36}$/)
})

test('Dòng không có trang chi tiết: link riêng #dong= mở ra cuộn tới và nháy sáng đúng dòng đó', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  await page.goto('/meters')
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    const w = window as unknown as { __copied?: string }
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => void (w.__copied = t) },
      configurable: true,
    })
  })
  const row = page.locator('main tbody tr').nth(2)
  const text = (await row.innerText()).replace(/\s+/g, ' ').trim()
  await row.getByRole('button', { name: 'Thao tác khác' }).click()
  await page.getByRole('menuitem', { name: 'Sao chép link' }).click()
  const copied = await page.evaluate(() => (window as unknown as { __copied?: string }).__copied)
  expect(copied).toMatch(/\/meters#dong=[\w.]+$/)

  await page.goto(copied!)
  const flashed = page.locator('main tbody tr.outline-primary\\/50')
  await expect(flashed).toHaveCount(1)
  expect((await flashed.innerText()).replace(/\s+/g, ' ').trim()).toBe(text)
})
