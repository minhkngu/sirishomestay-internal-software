import { expect, test } from '@playwright/test'
import postgres from 'postgres'

test.describe('kéo thả và đổi nhân viên trên lịch nhân sự', () => {
  test.skip(
    !process.env.E2E_BASE_URL || process.env.E2E_ISOLATED !== '1' || !process.env.E2E_DATABASE_URL,
    'Cần PostgreSQL demo cục bộ cô lập',
  )
  const employeeA = crypto.randomUUID(),
    employeeB = crypto.randomUUID(),
    shiftId = crypto.randomUUID()
  const nameA = `Kiểm thử lịch A ${employeeA.slice(0, 8)}`,
    nameB = `Kiểm thử lịch B ${employeeB.slice(0, 8)}`
  const month = '2044-04',
    firstDay = `${month}-05`,
    nextDay = `${month}-06`
  let sql: ReturnType<typeof postgres>

  test.beforeAll(async () => {
    const url = new URL(process.env.E2E_DATABASE_URL!)
    if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname))
      throw new Error('Chỉ dùng PostgreSQL cục bộ')
    sql = postgres(process.env.E2E_DATABASE_URL!, { prepare: false })
    const [closed] =
      await sql`select id from hr_payroll_versions where month = ${month} and status = 'finalized' limit 1`
    if (closed) throw new Error('Tháng kiểm thử đã chốt, không thay đổi dữ liệu')
    await sql.begin(async (tx) => {
      await tx`insert into hr_employees (id, full_name, "group", start_date) values (${employeeA}, ${nameA}, 'customer_service', ${`${month}-01`}), (${employeeB}, ${nameB}, 'customer_service', ${`${month}-01`})`
      await tx`insert into hr_shifts (id, employee_id, starts_at, ends_at, note) values (${shiftId}, ${employeeA}, ${`${firstDay}T22:00:00+07:00`}, ${`${nextDay}T06:00:00+07:00`}, 'Ca kiểm thử lịch')`
    })
  })
  test.afterAll(async () => {
    if (!sql) return
    await sql.begin(async (tx) => {
      await tx`delete from audit_logs where entity_id in (${shiftId}, ${employeeA}, ${employeeB})`
      await tx`delete from hr_attendance where employee_id in (${employeeA}, ${employeeB})`
      await tx`delete from hr_shifts where id = ${shiftId}`
      await tx`delete from hr_employees where id in (${employeeA}, ${employeeB})`
    })
    await sql.end()
  })
  test('đổi người, kéo ca qua ngày và giữ giờ ca đêm sau tải lại', async ({ page }) => {
    const hydrationErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && /hydrated|hydration/i.test(message.text())) hydrationErrors.push(message.text())
    })
    await page.goto('/login')
    await page
      .getByRole('button', { name: /^Admin/ })
      .first()
      .click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto(`/hr/timesheet?month=${month}&group=customer_service`)
    await expect(page, 'Trang lịch phải mở cho quản trị viên').toHaveURL(/\/hr\/timesheet/)
    await expect(page.getByText(nameA).first(), 'Phải thấy nhân viên thử trên lịch').toBeVisible()
    await page.getByLabel(`Ca ${nameA} ngày 05/04/2044`).click()
    await page.getByRole('dialog').getByLabel('Nhân viên').selectOption({ label: nameB })
    await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click()
    const source = page.getByLabel(`Ca ${nameB} ngày 05/04/2044`)
    await expect(source).toBeVisible()
    const destination = page.getByRole('button', { name: 'Thêm ca ngày 06/04/2044' }).locator('..').locator('..')
    await source.scrollIntoViewIfNeeded()
    const from = await source.boundingBox(),
      to = await destination.boundingBox()
    if (!from || !to) throw new Error('Không tìm thấy vị trí kéo và thả')
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
    await page.mouse.up()
    try {
      await expect(page.getByLabel(`Ca ${nameB} ngày 06/04/2044`)).toBeVisible({ timeout: 7000 })
    } catch (error) {
      const [state] = await sql`select employee_id, starts_at, ends_at from hr_shifts where id = ${shiftId}`
      console.log('Thông tin kéo ca thử:', {
        from,
        to,
        employee: state.employee_id,
        startsAt: state.starts_at,
        alerts: await page.locator('[role="alert"]').allTextContents(),
      })
      throw error
    }
    const [saved] = await sql`select employee_id, starts_at, ends_at from hr_shifts where id = ${shiftId}`
    expect(saved.employee_id).toBe(employeeB)
    expect(saved.starts_at.toISOString()).toBe('2044-04-06T15:00:00.000Z')
    expect(saved.ends_at.toISOString()).toBe('2044-04-06T23:00:00.000Z')
    await page.reload()
    await expect(page.getByLabel(`Ca ${nameB} ngày 06/04/2044`)).toBeVisible()
    expect(hydrationErrors).toEqual([])
  })
})
