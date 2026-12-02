import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'
import { chooseSelectOption, fillMeterReadings, meterValue, pickDate, pickTerm } from './helpers'

test.skip(!process.env.E2E_BASE_URL, 'Cần E2E_BASE_URL trỏ tới môi trường thử có dữ liệu mẫu')
async function login(page: Page, name: RegExp) {
  await page.goto('/login')
  await page.getByRole('button', { name }).click()
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
}

async function selectMonth(page: Page, year: number, month: number) {
  await page.getByLabel('Tháng', { exact: true }).click()
  const yearLabel = page.getByLabel('Năm trước').locator('..').locator('span')
  let shownYear = Number(await yearLabel.innerText())
  while (shownYear !== year) {
    await page.getByLabel(shownYear < year ? 'Năm sau' : 'Năm trước').click()
    shownYear += shownYear < year ? 1 : -1
  }
  await page.getByRole('button', { name: `Thg ${month}`, exact: true }).click()
}

test('tạo hoá đơn hàng loạt → sửa kỳ → duyệt → thu một phần', async ({ page }) => {
  await login(page, /^Admin/)
  await page.goto('/invoices?view=draft')
  await page.waitForLoadState('networkidle')
  if (await page.getByText('Không có hoá đơn nào').isVisible()) {
    await page.goto('/invoices/generate')
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Xem trước' }).click()
    const create = page.getByRole('button', { name: /^Tạo \d+ hoá đơn nháp$/ })
    await expect(create).toBeVisible()
    await expect(create).toBeEnabled()
    await create.click()
    await expect(page).toHaveURL(/view=draft/)
  }
  await page.locator('a[href^="/invoices/"]').filter({ hasNotText: 'Tạo' }).first().click()
  await page.waitForLoadState('networkidle')
  await expect(page.getByText('Nháp').first()).toBeVisible()
  await page.getByRole('button', { name: 'Duyệt hoá đơn' }).click()
  await expect(page.getByText('Chưa thu').first()).toBeVisible()
  // Ghi thu theo hợp đồng ở danh sách hoá đơn: icon thu tiền mở popup, mặc định điền tổng dư nợ
  await page.goto('/invoices')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Số dòng').click()
  await page.getByRole('option', { name: '100' }).click()
  await page.getByRole('button', { name: 'Thu tiền', exact: true }).first().click()
  await expect(page.getByLabel('Số tiền thu')).not.toHaveValue('')
  await page.getByLabel('Số tiền thu').fill('1000000')
  await page.getByRole('button', { name: 'Ghi thu', exact: true }).click()
  await expect(page.getByText('Đã ghi thu')).toBeVisible()
})

test('luồng xuyên suốt: tạo khách → cọc → hợp đồng thuê → check-in → hoá đơn đầu tiên nháp', async ({ page }) => {
  test.setTimeout(300_000) // luồng dài nhiều trang, môi trường thử chậm
  await login(page, /^Admin/)
  const name = `Khách luồng ${Date.now()}`
  await page.goto('/tenants/new')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Họ tên', { exact: true }).fill(name)
  await page.getByLabel('Quốc tịch').fill('Mỹ')
  await page.getByLabel('Số passport').fill(`FLOW${Date.now()}`)
  await page.getByLabel('Số điện thoại', { exact: true }).fill(`+1${String(Date.now()).slice(-10)}`)
  await page.getByRole('button', { name: 'Tạo khách' }).click()
  await expect(page).toHaveURL(/\/tenants\/[a-f0-9-]+$/)

  await page.goto('/contracts/new?kind=deposit')
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Toà', { exact: true }).click()
  await page
    .getByRole('option', { name: /Bình Thạnh/ })
    .first()
    .click()
  await page.getByLabel('Phòng', { exact: true }).click()
  const roomOption = page.getByRole('option').filter({ hasText: 'Trống' }).first()
  await expect(roomOption).toBeVisible()
  const facilityName = 'Bình Thạnh'
  await roomOption.click()
  await page.getByLabel('Bên thuê', { exact: true }).click()
  await page.getByPlaceholder('Tìm theo tên hoặc số điện thoại…').fill(name)
  await page.getByRole('option').filter({ hasText: name }).first().click()
  await page.getByLabel('Tiền cọc giữ chỗ (VND)').fill('5000000')
  await page.getByLabel('Giá thuê thoả thuận (VND/tháng)').fill('9000000')
  await pickDate(page, 'Ngày vào ở dự kiến', '2026-12-01')
  await page.getByRole('button', { name: 'Tạo hợp đồng cọc' }).click()
  await expect(page).toHaveURL(/\/contracts\/[a-f0-9-]+$/)
  await page.getByRole('link', { name: 'Chuyển thành hợp đồng thuê' }).click()
  await pickTerm(page, 12)
  await fillMeterReadings(page)
  await page.getByRole('button', { name: 'Tạo hợp đồng thuê' }).click()
  await expect(page).toHaveURL(/\/contracts\/[a-f0-9-]+$/, { timeout: 60_000 })
  const leaseUrl = page.url()

  await page.getByRole('link', { name: 'Sửa Biên bản check-in' }).click()
  await expect(page).toHaveURL(/\/handovers\//)
  await page.getByRole('button', { name: 'Hoàn tất' }).click()
  await expect(page.getByText('Đã hoàn tất biên bản')).toBeVisible()

  // Hợp đồng không tự sinh hoá đơn: tạo hàng loạt cho cơ sở của phòng, kỳ 12/2026 (tháng bắt đầu hợp đồng)
  await page.goto('/invoices/generate')
  await chooseSelectOption(page, 'Toà', facilityName)
  await selectMonth(page, 2026, 12)
  await page.getByRole('button', { name: 'Xem trước' }).click()
  const createDrafts = page.getByRole('button', { name: /^Tạo \d+ hoá đơn nháp$/ })
  await expect(createDrafts).toBeEnabled()
  await createDrafts.click()
  await expect(page).toHaveURL(/view=draft/)
  await page.getByLabel('Số dòng').click()
  await page.getByRole('option', { name: '100' }).click()
  await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible()

  // thanh lý hợp đồng vừa tạo: hoá đơn thanh lý nháp, duyệt xong hợp đồng kết thúc
  await page.goto('/contracts')
  await page.waitForLoadState('networkidle')
  await page.getByPlaceholder('Tìm mã hợp đồng, khách thuê, phòng…').fill(name)
  await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Thao tác khác' }).click()
  await page.getByRole('menuitem', { name: 'Thanh lý hợp đồng' }).click()
  await pickDate(page, 'Ngày trả phòng', '2026-12-10')
  for (const input of await page
    .getByText('Chỉ số tại ngày trả phòng')
    .locator('xpath=..')
    .locator('input[type=number]')
    .all())
    await input.fill(String(meterValue()))
  await page.getByRole('button', { name: 'Xác nhận thanh lý' }).click()
  await expect(page.getByText('Đã thanh lý hợp đồng')).toBeVisible()
  await page.goto('/invoices?view=draft')
  await page
    .getByRole('row')
    .filter({ hasText: name })
    .filter({ hasText: /10\/12\/2026/ })
    .getByRole('link')
    .click()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Duyệt hoá đơn' }).click()
  await expect(page.getByText(/Chưa thu|Chờ hoàn khách/).first()).toBeVisible()
  await page.goto(leaseUrl)
  await expect(page.getByText('Đã kết thúc').first()).toBeVisible()
})

test('bấm mã hoá đơn xem PDF, tải ảnh ngay trong popup; trang chi tiết không còn khối xuất', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: /^Admin/ }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/invoices')
  const code = page.locator('main button[title="Xem bản PDF"]').first()
  await expect(code).toBeVisible()
  await code.click()
  const dialog = page.getByRole('dialog', { name: /^Hoá đơn / })
  await expect(dialog).toBeVisible()
  const previewUrl = await dialog.locator('iframe').getAttribute('src')
  expect(previewUrl).toMatch(/^\/api\/files\/[^?]+\?inline=1$/)
  const pdf = await page.request.get(previewUrl!)
  expect(pdf.ok()).toBe(true)
  expect(pdf.headers()['content-type']).toContain('application/pdf')
  const download = page.waitForEvent('download', { predicate: (file) => /\.png$/i.test(file.suggestedFilename()) })
  await dialog.getByRole('button', { name: 'Tải ảnh' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.png$/i)
  await page.keyboard.press('Escape')
  await page.locator('main a[href^="/invoices/"]').filter({ hasNotText: 'Tạo' }).first().click()
  await expect(page.getByRole('button', { name: 'Xem PDF' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Chi tiết hoá đơn' })).toBeVisible()
})

test('tạo hoá đơn lẻ từ popup: toà → phòng → tháng → xem trước chưa lưu → lưu thay đổi mới tạo', async ({ page }) => {
  const databaseUrl = process.env.E2E_DATABASE_URL
  if (
    process.env.E2E_ISOLATED !== '1' ||
    !databaseUrl ||
    !['localhost', '127.0.0.1'].includes(new URL(databaseUrl).hostname)
  )
    throw new Error('Ca này cần E2E_ISOLATED=1 và E2E_DATABASE_URL trỏ PostgreSQL demo cục bộ')
  const sql = postgres(databaseUrl, { prepare: false })
  const suffix = crypto.randomUUID().slice(0, 8)
  let roomId = '',
    tenantId = '',
    leaseId = ''
  try {
    const [facility] = await sql`select id from facilities where code='BT' and is_demo=true limit 1`
    if (!facility) throw new Error('Cần cơ sở demo Bình Thạnh')
    const [room] =
      await sql`insert into rooms (facility_id,code,is_demo) values (${facility.id}, ${'E2E-' + suffix},true) returning id`
    roomId = room.id
    const [tenant] =
      await sql`insert into tenants (home_facility_id,kind,full_name,phone,id_number,is_demo) values (${facility.id},'vietnamese',${'Khách hóa đơn ' + suffix},${'E2E-' + suffix},${'E2E-' + suffix},true) returning id`
    tenantId = tenant.id
    const [lease] =
      await sql`insert into leases (code,room_id,tenant_id,start_date,end_date,monthly_rent,deposit_amount,is_demo) values (${'E2E-' + suffix},${roomId},${tenantId},'2026-01-01','2027-12-31',1000000,0,true) returning id`
    leaseId = lease.id
    await login(page, /^Admin/)
    await page.goto('/invoices')
    await page.waitForLoadState('networkidle')
    await page.getByRole('link', { name: 'Tạo hoá đơn lẻ' }).click()
    await page.getByLabel('Toà', { exact: true }).click()
    await page
      .getByRole('option', { name: /Bình Thạnh/ })
      .first()
      .click()
    await page.waitForLoadState('networkidle')
    await page.getByLabel('Phòng', { exact: true }).click()
    await page.getByRole('option', { name: new RegExp(suffix) }).click()
    await expect(page).toHaveURL(/lease=/)
    // Chọn xong tháng chỉ hiện bản xem trước; chưa tạo hoá đơn khi chưa bấm Lưu.
    await selectMonth(page, 2027, 1)
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeVisible()
    await expect(page.getByText('Chưa lưu').first()).toBeVisible()
    const [{ count }] = await sql`select count(*)::int as count from invoices where lease_id=${leaseId}`
    expect(count).toBe(0)
  } finally {
    if (leaseId) await sql`delete from leases where id=${leaseId}`
    if (tenantId) await sql`delete from tenants where id=${tenantId}`
    if (roomId) await sql`delete from rooms where id=${roomId}`
    await sql.end()
  }
})

test('thêm phí ngoài vào hoá đơn nháp bằng hộp thoại chọn phí giống màn hợp đồng', async ({ page }) => {
  await login(page, /^Admin/)
  await page.goto('/invoices?view=draft')
  await page.waitForLoadState('networkidle')
  await page.locator('a[href^="/invoices/"]').filter({ hasNotText: 'Tạo' }).first().click()
  await page.waitForLoadState('networkidle')
  // Đợi trình sửa hoá đơn hiện đủ dòng rồi mới đếm (máy chủ dev tải trang chậm)
  await expect(page.getByRole('button', { name: 'Thêm phí' })).toBeVisible()
  await expect(page.getByTitle('Xoá dòng').first()).toBeAttached()
  const before = await page.getByTitle('Xoá dòng').count()
  await page.getByRole('button', { name: 'Thêm phí' }).click()
  await expect(page.getByRole('heading', { name: 'Chọn phí dịch vụ' })).toBeVisible()
  await page.getByRole('button', { name: 'Thêm', exact: true }).first().click()
  await page.getByRole('button', { name: 'Xong' }).click()
  await expect(page.getByTitle('Xoá dòng')).toHaveCount(before + 1)
})

test('tạo hoá đơn hàng loạt mở popup từ danh sách, Esc về lại danh sách', async ({ page }) => {
  await login(page, /^Admin/)
  await page.goto('/invoices')
  await page.getByRole('link', { name: 'Tạo hoá đơn hàng loạt' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tạo hoá đơn hàng loạt' })
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(/\/invoices\/generate$/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/invoices$/)
  await page.goto('/invoices/generate')
  await expect(page.getByRole('heading', { name: 'Tạo hoá đơn hàng loạt' })).toBeVisible()
})
