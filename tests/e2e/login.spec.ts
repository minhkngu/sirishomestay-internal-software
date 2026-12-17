import { expect, test, type Page } from '@playwright/test'

test.skip(!process.env.E2E_BASE_URL, 'Cần môi trường có dữ liệu mẫu')

async function submit(page: Page, password: string) {
  await page.getByLabel('Mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
}

async function openLogin(page: Page) {
  await page.goto('/login')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Email').fill('admin@siris.demo')
}

/** Cookie của phiên đăng nhập; `expires` bằng -1 là hết khi đóng trình duyệt. */
const authCookies = async (page: Page) => (await page.context().cookies()).filter((c) => c.name.startsWith('sb-'))

test('sai mật khẩu vẫn giữ email và lựa chọn ghi nhớ', async ({ page }) => {
  await openLogin(page)
  const remember = page.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' })
  await expect(remember).toBeChecked()
  await remember.click()
  await submit(page, 'sai-mat-khau')
  await expect(page.getByRole('alert').filter({ hasText: 'Email hoặc mật khẩu không đúng' })).toBeVisible()
  await expect(page.getByLabel('Email')).toHaveValue('admin@siris.demo')
  await expect(page.getByLabel('Mật khẩu')).toHaveValue('')
  await expect(remember).not.toBeChecked()
})

for (const remember of [true, false]) {
  test(`${remember ? 'ghi nhớ' : 'không ghi nhớ'} đăng nhập thì cookie phiên ${remember ? 'có' : 'không có'} hạn dùng`, async ({
    page,
  }) => {
    await openLogin(page)
    if (!remember) await page.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' }).click()
    await submit(page, process.env.DEMO_PASSWORD!)
    await page.waitForURL((url) => url.pathname === '/')
    // Tải thêm một trang để chắc proxy không đặt lại hạn dùng
    await page.goto('/tenants')
    const cookies = await authCookies(page)
    expect(cookies.length).toBeGreaterThan(0)
    for (const cookie of cookies) expect(cookie.expires > 0).toBe(remember)
  })
}
