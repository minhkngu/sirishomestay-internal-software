import { expect, test, type Page } from '@playwright/test'
import { pickDate, pickTime, signIn } from './helpers'
import postgres from 'postgres'

/** Điền thời gian ca: ngày chọn bằng lịch của app, giờ nhập dạng 24 giờ. */
async function fillShift(page: Page, start: [string, string], end: [string, string]) {
  for (const [label, [day, time]] of [
    ['bắt đầu', start],
    ['kết thúc', end],
  ] as const) {
    await pickDate(page, `Ngày ${label} ca`, day)
    await pickTime(page, `Giờ ${label} ca`, time)
  }
}

test.describe('lịch nhân sự', () => {
  test.skip(
    !process.env.E2E_BASE_URL || process.env.E2E_ISOLATED !== '1' || !process.env.E2E_DATABASE_URL,
    'Cần môi trường demo và PostgreSQL cục bộ cô lập',
  )
  const a = crypto.randomUUID(),
    b = crypto.randomUUID()
  const nameA = `Nhân sự A ${a.slice(0, 8)}`,
    nameB = `Nhân sự B ${b.slice(0, 8)}`
  let sql: ReturnType<typeof postgres>
  let payrollFixture = false
  let viewerId = ''
  let viewerPermissionAdded = false
  const termId = crypto.randomUUID()
  test.beforeAll(async () => {
    const url = new URL(process.env.E2E_DATABASE_URL!)
    if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname))
      throw new Error('Chỉ cho phép PostgreSQL demo trên máy cục bộ')
    sql = postgres(process.env.E2E_DATABASE_URL!, { prepare: false })
    const [admin] =
      await sql`select id from user_profiles where is_admin = true and is_demo = true and is_active = true and not exists (select 1 from hr_employees where user_profile_id = user_profiles.id) order by full_name limit 1`
    if (!admin) throw new Error('Cần tài khoản admin demo chưa liên kết hồ sơ nhân sự')
    const [staff] =
      await sql`select id from user_profiles where email = 'lan@siris.demo' and is_demo = true and not exists (select 1 from hr_employees where user_profile_id = user_profiles.id)`
    const [viewer] = await sql`select id from user_profiles where email = 'minh@siris.demo' and is_demo = true`
    if (!staff || !viewer) throw new Error('Cần tài khoản demo Lan và Minh; Lan chưa liên kết hồ sơ nhân sự')
    viewerId = viewer.id
    const existing =
      await sql`select 1 from user_permissions where user_id = ${viewerId} and permission = 'hr_schedule_view'`
    if (!existing.length) {
      await sql`insert into user_permissions (user_id, permission) values (${viewerId}, 'hr_schedule_view')`
      viewerPermissionAdded = true
    }
    await sql`insert into hr_employees (id, full_name, "group", start_date, user_profile_id) values (${a}, ${nameA}, 'customer_service', '2032-01-01', ${admin.id})`
    await sql`insert into hr_employees (id, full_name, "group", start_date, user_profile_id) values (${b}, ${nameB}, 'customer_service', '2032-01-01', ${staff.id})`
  })
  test.afterAll(async () => {
    if (!sql) return
    const shifts = await sql`select id from hr_shifts where employee_id in (${a}, ${b})`
    const records = await sql`select id from hr_attendance where employee_id in (${a}, ${b})`
    const advances = await sql`select id from hr_salary_advances where employee_id in (${a}, ${b})`
    const versions = payrollFixture ? await sql`select id from hr_payroll_versions where month = '2032-01'` : []
    for (const row of [...shifts, ...records, ...advances, ...versions, { id: termId }])
      await sql`delete from audit_logs where entity_id = ${row.id}`
    for (const version of versions) await sql`delete from hr_advance_recoveries where version_id = ${version.id}`
    for (const version of versions) await sql`delete from hr_payroll_versions where id = ${version.id}`
    await sql`delete from hr_attendance where employee_id in (${a}, ${b})`
    await sql`delete from hr_salary_advances where employee_id in (${a}, ${b})`
    await sql`delete from hr_employment_terms where id = ${termId}`
    if (payrollFixture) await sql`delete from hr_holidays where day = '2032-01-06'`
    await sql`delete from hr_shifts where employee_id in (${a}, ${b})`
    await sql`delete from hr_employees where id in (${a}, ${b})`
    if (viewerPermissionAdded)
      await sql`delete from user_permissions where user_id = ${viewerId} and permission = 'hr_schedule_view'`
    await sql.end()
  })
  test('thêm, sửa, chuyển và xóa ca; lịch cá nhân tự cập nhật', async ({ page, browser }) => {
    await signIn(page)
    await page.waitForURL('**/')
    await page.goto('/hr/schedule?month=2032-01')
    await expect(page).toHaveURL(/\/hr\/timesheet\?month=2032-01$/)
    await expect(page.getByText('Tháng 1/2032')).toBeVisible()
    const menu = page.getByRole('navigation', { name: 'Menu chính' })
    await expect(menu.getByRole('link', { name: 'Nhân viên', exact: true })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Lịch & công', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(menu.getByRole('link', { name: 'Lương', exact: true })).toBeVisible()
    const space = page.getByRole('navigation', { name: 'Lịch & công' })
    await expect(space.getByRole('link', { name: 'Ngày nghỉ', exact: true })).toBeVisible()
    await expect(space.getByRole('link', { name: 'Tăng ca', exact: true })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Nhân viên', exact: true })).not.toHaveAttribute('aria-current', 'page')
    const dialog = page.locator('[data-slot="dialog-content"]') // popover lịch cũng có vai trò dialog
    // Lịch mới: mỗi ca là một thẻ; bấm vào mở popup nhỏ sửa ca và công
    const cell = (name: string) => page.getByRole('button', { name: new RegExp(`^Ca ${name} ngày 05/01/2032`) })
    await page.getByRole('button', { name: 'Thêm ca làm việc' }).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameA }).click()
    await fillShift(page, ['2032-01-05', '22:00'], ['2032-01-06', '06:00'])
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    await page.goto('/my-schedule?month=2032-01')
    await expect(page.getByText(/22:00/).first()).toBeVisible()
    await page.goto('/hr/timesheet?month=2032-01')
    await cell(nameA).click()
    await pickTime(page, 'Kết thúc ca', '07:00')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    await expect(cell(nameA)).toHaveAccessibleName(/22:00–07:00/)
    await page.goto('/my-schedule?month=2032-01')
    await expect(page.getByText(/07:00/).first()).toBeVisible()
    await page.goto('/hr/timesheet?month=2032-01')
    await cell(nameA).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameB }).click()
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(cell(nameB)).toBeVisible()
    await expect(cell(nameA)).toHaveCount(0)
    await page.goto('/my-schedule?month=2032-01')
    await expect(page.getByText(/07:00/)).toHaveCount(0)
    const staffContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
    const staffPage = await staffContext.newPage()
    await signIn(staffPage, 'lan')
    await staffPage.goto('/my-schedule?month=2032-01')
    await expect(staffPage.getByText(/07:00/).first()).toBeVisible()
    // Trang có khung chờ nên mã trạng thái luôn là 200: kiểm nội dung trang
    await staffPage.goto('/hr/timesheet')
    await expect(staffPage.getByText('Không tìm thấy trang này')).toBeVisible()
    await staffContext.close()
    const viewerContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
    const viewerPage = await viewerContext.newPage()
    await signIn(viewerPage, 'minh')
    await viewerPage.goto('/hr/timesheet?month=2032-01')
    await expect(viewerPage.getByRole('button', { name: new RegExp(`^Ca ${nameB} ngày 05/01/2032`) })).toBeVisible()
    await expect(viewerPage.getByRole('button', { name: 'Thêm ca làm việc' })).toHaveCount(0)
    await viewerContext.close()
    await page.goto('/hr/timesheet?month=2032-01')
    await cell(nameB).click()
    await dialog.getByRole('button', { name: 'Xoá ca' }).click()
    await page
      .getByRole('dialog', { name: 'Xoá ca làm việc này?' })
      .getByRole('button', { name: 'Xoá', exact: true })
      .click()
    // Chờ hai popup đóng hẳn: khi popup còn mở, nền bị ẩn nên đếm thẻ ca luôn ra 0
    await expect(dialog).toHaveCount(0)
    await expect(cell(nameB)).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 844 })
    // Điện thoại: chọn ngày trên dải ngày rồi thêm ca cho ngày đó
    await page.getByRole('button', { name: '05/01/2032', exact: true }).click()
    await page.getByRole('button', { name: 'Thêm ca ngày này' }).click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
  test('chấm công ca đêm qua ngày lễ, trừ ứng lương và giữ số sau tải lại', async ({ page, browser }) => {
    const [state] =
      await sql`select (select count(*) from hr_employees where id not in (${a}, ${b}))::int as others, (select count(*) from hr_payroll_versions)::int as versions, (select count(*) from hr_holidays where day = '2032-01-06')::int as holidays`
    test.skip(
      state.others !== 0 || state.versions !== 0 || state.holidays !== 0,
      'Cần cơ sở dữ liệu nhân sự demo trống để chốt kỳ và dọn dữ liệu an toàn',
    )
    payrollFixture = true
    await sql`insert into hr_employment_terms (id, employee_id, effective_date, hourly_rate) values (${termId}, ${a}, '2032-01-01', 40000)`
    await sql`insert into hr_holidays (day, name, multiplier) values ('2032-01-06', 'Ngày lễ kiểm thử', 3)`
    await signIn(page)
    await page.waitForURL('**/')
    await page.goto('/hr/timesheet?month=2032-01')
    const dialog = page.locator('[data-slot="dialog-content"]') // popover lịch cũng có vai trò dialog
    await page.getByRole('button', { name: 'Thêm ca làm việc' }).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameA }).click()
    await fillShift(page, ['2032-01-05', '22:00'], ['2032-01-06', '06:00'])
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    const shiftCard = page.getByRole('button', { name: new RegExp(`^Ca ${nameA} ngày 05/01/2032`) })
    await shiftCard.click()
    await pickTime(page, 'Giờ vào', '22:15')
    await pickTime(page, 'Giờ ra', '05:40')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    await expect(shiftCard).toHaveAccessibleName(/công /)
    await page.goto('/hr/payroll?month=2032-01')
    await expect(page.getByText('720.000').first()).toBeVisible()
    await page.goto('/payments/new')
    await page.getByRole('button', { name: 'Ứng lương', exact: true }).click()
    await dialog.getByLabel('Bộ phận').click()
    await page.getByRole('option', { name: 'Chăm sóc khách hàng' }).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameA }).click()
    await pickDate(page, 'Ngày phát sinh', '2032-01-01')
    await dialog.getByLabel('Số tiền').fill('100000')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    // Lương chỉ trừ khoản đã chi.
    await page.goto('/payments')
    await page
      .getByRole('region', { name: /Ứng lương chờ chi/ })
      .getByRole('row')
      .filter({ hasText: nameA })
      .getByRole('button', { name: 'Đã chi', exact: true })
      .click()
    await dialog.getByLabel('Nguồn chi').click()
    await page.getByRole('option', { name: 'Chuyển khoản' }).click()
    await dialog.getByRole('button', { name: 'Xác nhận đã chi' }).click()
    await expect(dialog).toBeHidden()
    await page.goto('/hr/payroll?month=2032-01')
    await expect(page.getByText('620.000').first()).toBeVisible()
    await page.reload()
    await expect(page.getByText('620.000').first()).toBeVisible()
    const staffContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
    const staffPage = await staffContext.newPage()
    await signIn(staffPage, 'lan')
    await staffPage.waitForURL('**/')
    await staffPage.goto(`/my-payroll?month=2032-01&employeeId=${a}`)
    await expect(staffPage.getByText(/620\.000/)).toHaveCount(0)
    await staffPage.goto(`/my-schedule?month=2032-01&employeeId=${a}`)
    await expect(staffPage.getByText(/Chấm công \d{2}:\d{2}/)).toHaveCount(0)
    await staffPage.goto('/hr/payroll?month=2032-01')
    await expect(staffPage.getByText('Không tìm thấy trang này')).toBeVisible()
    await staffPage.goto('/hr/timesheet?month=2032-01')
    await expect(staffPage.getByText('Không tìm thấy trang này')).toBeVisible()
    await staffContext.close()
  })
})
