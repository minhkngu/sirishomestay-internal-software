import { expect, test } from '@playwright/test'
import postgres from 'postgres'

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
    await page.goto('/login')
    await page
      .getByRole('button', { name: /^Admin/ })
      .first()
      .click()
    await page.goto('/hr/schedule?month=2032-01')
    await expect(page).toHaveURL(/\/hr\/timesheet\?month=2032-01$/)
    await expect(page.getByText('Tháng 1/2032')).toBeVisible()
    const menu = page.getByRole('navigation', { name: 'Menu chính' })
    await expect(menu.getByRole('link', { name: 'Nhân viên', exact: true })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Lịch & chấm công' })).toHaveAttribute('aria-current', 'page')
    await expect(menu.getByRole('link', { name: 'Bảng lương' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Ứng lương' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Vi phạm' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Tăng ca' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Ngày nghỉ buồng phòng' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Nhân viên', exact: true })).not.toHaveAttribute('aria-current', 'page')
    const dialog = page.getByRole('dialog')
    const cell = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}, .* 05/01`) })
    await page.getByRole('button', { name: 'Thêm ca', exact: true }).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameA }).click()
    await dialog.getByLabel('Bắt đầu').fill('2032-01-05T22:00')
    await dialog.getByLabel('Kết thúc').fill('2032-01-06T06:00')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    await page.goto('/my-schedule?month=2032-01')
    await expect(page.getByText(/22:00/).first()).toBeVisible()
    await page.goto('/hr/timesheet?month=2032-01')
    await cell(nameA).click()
    await dialog.getByRole('button', { name: 'Sửa ca' }).click()
    await dialog.getByLabel('Kết thúc').fill('2032-01-06T07:00')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog.getByText('Ca 22:00–07:00')).toBeVisible()
    await page.goto('/my-schedule?month=2032-01')
    await expect(page.getByText(/07:00/).first()).toBeVisible()
    await page.goto('/hr/timesheet?month=2032-01')
    await cell(nameA).click()
    await dialog.getByRole('button', { name: 'Sửa ca' }).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameB }).click()
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog.getByText('Ca 22:00–07:00')).toHaveCount(0)
    await page.goto('/my-schedule?month=2032-01')
    await expect(page.getByText(/07:00/)).toHaveCount(0)
    const staffContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
    const staffPage = await staffContext.newPage()
    await staffPage.goto('/login')
    await staffPage.getByRole('button', { name: /^Lan/ }).click()
    await staffPage.goto('/my-schedule?month=2032-01')
    await expect(staffPage.getByText(/07:00/).first()).toBeVisible()
    expect((await staffPage.goto('/hr/timesheet'))?.status()).toBe(404)
    await staffContext.close()
    const viewerContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
    const viewerPage = await viewerContext.newPage()
    await viewerPage.goto('/login')
    await viewerPage.getByRole('button', { name: /^Minh/ }).click()
    await viewerPage.goto('/hr/timesheet?month=2032-01')
    await expect(viewerPage.getByRole('rowheader', { name: nameB })).toBeVisible()
    await expect(viewerPage.getByRole('button', { name: 'Thêm ca', exact: true })).toHaveCount(0)
    await viewerContext.close()
    await page.goto('/hr/timesheet?month=2032-01')
    await cell(nameB).click()
    await dialog.getByRole('button', { name: 'Xoá', exact: true }).click()
    await page
      .getByRole('dialog', { name: 'Xóa ca này khỏi lịch?' })
      .getByRole('button', { name: 'Xoá', exact: true })
      .click()
    await expect(dialog.getByText('Ca 22:00–07:00')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: '05/01/2032' }).click()
    await page.getByRole('button', { name: new RegExp(`^${nameA}`) }).click()
    await dialog.getByRole('button', { name: 'Thêm ca', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
  test('chấm công ca đêm qua ngày lễ, trừ ứng và giữ bản chốt sau tải lại', async ({ page, browser }) => {
    const [state] =
      await sql`select (select count(*) from hr_employees where id not in (${a}, ${b}))::int as others, (select count(*) from hr_payroll_versions)::int as versions, (select count(*) from hr_holidays where day = '2032-01-06')::int as holidays`
    test.skip(
      state.others !== 0 || state.versions !== 0 || state.holidays !== 0,
      'Cần cơ sở dữ liệu nhân sự demo trống để chốt kỳ và dọn dữ liệu an toàn',
    )
    payrollFixture = true
    await sql`insert into hr_employment_terms (id, employee_id, effective_date, hourly_rate) values (${termId}, ${a}, '2032-01-01', 40000)`
    await sql`insert into hr_holidays (day, name, multiplier) values ('2032-01-06', 'Ngày lễ kiểm thử', 3)`
    await page.goto('/login')
    await page
      .getByRole('button', { name: /^Admin/ })
      .first()
      .click()
    await page.goto('/hr/timesheet?month=2032-01')
    let dialog = page.getByRole('dialog')
    await page.getByRole('button', { name: 'Thêm ca', exact: true }).click()
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameA }).click()
    await dialog.getByLabel('Bắt đầu').fill('2032-01-05T22:00')
    await dialog.getByLabel('Kết thúc').fill('2032-01-06T06:00')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    await page.getByRole('button', { name: new RegExp(`^${nameA}, .* 05/01`) }).click()
    await dialog.getByRole('button', { name: 'Ghi công' }).click()
    await dialog.getByLabel('Giờ vào').fill('2032-01-05T22:15')
    await dialog.getByLabel('Giờ ra').fill('2032-01-06T05:40')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog.getByText(/Công theo ca: vào 22:15, ra 05:40/)).toBeVisible()
    await page.keyboard.press('Escape')
    await page.goto('/hr/payroll?month=2032-01')
    await expect(page.getByRole('definition').filter({ hasText: '720.000' })).toBeVisible()
    await page.getByRole('button', { name: 'Ghi khoản khác' }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('Nhân viên').click()
    await page.getByRole('option', { name: nameA }).click()
    await dialog.getByLabel('Số tiền').fill('100000')
    await dialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('definition').filter({ hasText: '620.000' })).toBeVisible()
    const staffContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
    const staffPage = await staffContext.newPage()
    await staffPage.goto('/login')
    await staffPage.getByRole('button', { name: /^Lan/ }).click()
    await staffPage.goto(`/my-payroll?month=2032-01&employeeId=${a}`)
    await expect(staffPage.getByText('Chưa có bảng lương đã chốt cho tháng này.')).toBeVisible()
    await staffPage.goto(`/my-attendance?month=2032-01&employeeId=${a}`)
    await expect(staffPage.getByText('Chưa có ghi nhận chấm công trong tháng.')).toBeVisible()
    expect((await staffPage.goto('/hr/payroll?month=2032-01'))?.status()).toBe(404)
    expect((await staffPage.goto('/hr/timesheet?month=2032-01'))?.status()).toBe(404)
    await page.getByRole('button', { name: 'Chốt kỳ' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Chốt kỳ' }).click()
    await expect(page.getByText(/Đã chốt · phiên bản 1/)).toBeVisible()
    await staffPage.goto(`/my-payroll?month=2032-01&employeeId=${a}`)
    await expect(staffPage.getByText('Thực nhận: 0 đ')).toBeVisible()
    await expect(staffPage.getByText(/620.000/)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('definition').filter({ hasText: '620.000' })).toBeVisible()
    await page.getByRole('button', { name: 'Mở lại kỳ' }).click()
    const reopenDialog = page.getByRole('dialog')
    await reopenDialog.getByLabel('Lý do mở lại').fill('Cần đối soát lại')
    await reopenDialog.getByRole('button', { name: 'Lưu' }).click()
    await expect(reopenDialog).toBeHidden()
    await staffPage.goto(`/my-payroll?month=2032-01&employeeId=${a}`)
    await expect(staffPage.getByText('Chưa có bảng lương đã chốt cho tháng này.')).toBeVisible()
    await staffContext.close()
  })
})
