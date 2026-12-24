import { test, expect } from '@playwright/test'
import { chooseSelectOption, signIn } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')

test.describe('hồ sơ khách dùng chung (10A)', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page)
  })

  test('một danh sách Khách hàng, không chia tab; việc phụ nằm trong ⋯ và Bộ lọc đóng sẵn (P09B)', async ({ page }) => {
    await page.goto('/tenants')
    await expect(page.getByRole('heading', { name: 'Khách hàng' })).toBeVisible()
    // đúng một mục menu cho mỗi nhóm
    const nav = page.getByRole('navigation')
    await expect(nav.getByRole('link', { name: 'Khách hàng' })).toHaveCount(1)
    await expect(nav.getByRole('link', { name: 'Lượt ở ngắn hạn' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Thêm khách' })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(0)
    // không còn bộ lọc phân nhóm theo lịch sử thuê hay ô chọn Lưu trữ ngoài hàng công cụ
    await expect(page.getByLabel('Lịch sử ở')).toHaveCount(0)
    await expect(page.getByLabel('Lưu trữ', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Bộ lọc/ })).toBeVisible()
  })

  test('⋯ của danh sách: Cần đối chiếu và Xem khách đã lưu trữ, giữ nguyên ô tìm kiếm', async ({ page }) => {
    await page.goto('/tenants?q=a')
    await page.getByRole('button', { name: 'Thao tác khác của danh sách' }).click()
    await page.getByRole('menuitem', { name: 'Xem khách đã lưu trữ' }).click()
    await expect(page).toHaveURL(/archived=1/)
    await expect(page).toHaveURL(/q=a/)
    await page.getByRole('button', { name: 'Quay lại danh sách đang dùng' }).click()
    await expect(page).not.toHaveURL(/archived=1/)
    await page.getByRole('button', { name: 'Thao tác khác của danh sách' }).click()
    await page.getByRole('menuitem', { name: /Cần đối chiếu/ }).click()
    await expect(page).toHaveURL(/\/tenants\/review$/)
    await expect(page.getByRole('heading', { name: /Cần đối chiếu/ })).toBeVisible()
    await page.getByRole('link', { name: 'Về danh sách khách' }).click()
    await expect(page).toHaveURL(/\/tenants$/)
  })

  test('chỉ một nút Thêm khách mở popup, Esc về đúng URL cũ; không còn đăng ký lượt ở', async ({ page }) => {
    await page.goto('/tenants?q=a')
    await expect(page.getByRole('link', { name: 'Đăng ký ở ngắn hạn' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Thêm khách' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/tenants\?q=a$/)
  })

  test('đường cũ /short-term-guests chuyển sang Khách hàng, giữ bộ lọc', async ({ page }) => {
    await page.goto('/short-term-guests?q=a&tt=living')
    await expect(page).toHaveURL(/\/tenants\?q=a&tt=living$/)
    await expect(page.getByRole('heading', { name: 'Khách hàng' })).toBeVisible()
  })

  test('đường cũ đăng ký ở ngắn hạn mở form thêm khách', async ({ page }) => {
    await page.goto('/short-term-guests/new')
    await expect(page).toHaveURL(/\/tenants\/new$/)
  })

  test('form cọc: ô Bên thuê có ô tìm khách có hồ sơ ở nơi khác và Esc đóng ô chọn', async ({ page }) => {
    await page.goto('/contracts')
    await page.goto('/contracts/new?kind=deposit')
    await chooseSelectOption(page, 'Toà', 'Bình Thạnh')
    await page.getByRole('button', { name: 'Bên thuê' }).click()
    await expect(page.getByLabel('Tìm khách có sẵn')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByLabel('Tìm khách có sẵn')).toHaveCount(0)
  })

  test('tạo lịch dọn và ghi tiền dư chọn khách từ danh bạ, không còn ô lượt ở (P09C.3)', async ({ page }) => {
    await page.goto('/housekeeping')
    await page.getByRole('button', { name: 'Tạo lịch tự động' }).click()
    await expect(page.getByRole('dialog').getByLabel('Tìm khách có sẵn')).toBeVisible()
    await expect(page.getByRole('dialog').getByText('lượt ở', { exact: false })).toHaveCount(0)
    await page.goto('/short-term-cash')
    await page.getByRole('tab', { name: 'Tiền dư khách' }).click()
    await page.getByRole('button', { name: 'Ghi nhận tiền dư' }).click()
    await expect(page.getByRole('dialog').getByLabel('Tìm khách có sẵn')).toBeVisible()
    await expect(page.getByRole('dialog').getByLabel('Tên khách')).toBeVisible()
  })
})
