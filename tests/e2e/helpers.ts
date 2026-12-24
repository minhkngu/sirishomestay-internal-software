import { expect, type Page } from '@playwright/test'

/** Tài khoản mẫu do `npm run db:seed` tạo. */
const ACCOUNTS = {
  admin: 'admin@siris.demo',
  lan: 'lan@siris.demo',
  minh: 'minh@siris.demo',
  hung: 'hung@siris.demo',
  vy: 'vy@siris.demo',
  /** Thuộc bộ dữ liệu cô lập của contract-quick-actions.spec.ts, db:seed không tạo. */
  staff: 'nhanvien@siris.demo',
} as const

/** Đăng nhập bằng form email, mật khẩu; mật khẩu thử đọc từ DEMO_PASSWORD, không ghi trong mã. */
export async function signIn(page: Page, account: keyof typeof ACCOUNTS = 'admin') {
  const password = process.env.DEMO_PASSWORD
  if (!password) throw new Error('Cần DEMO_PASSWORD (mật khẩu đã dùng khi chạy npm run db:seed)')
  await page.goto('/login')
  await page.getByLabel('Email').fill(ACCOUNTS[account])
  await page.getByLabel('Mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await page.waitForURL((url) => url.pathname === '/')
}

/** Chọn một người thực hiện ở form công việc hoặc sự cố; mặc định chính tài khoản admin để còn xem được. */
export async function chooseAssignee(page: Page, name = 'Admin') {
  await page.getByRole('button', { name: 'Chọn người thực hiện' }).click()
  await page.getByRole('option', { name, exact: true }).click()
  await page.keyboard.press('Escape')
}

/** Ô giờ của app là hai menu chọn giờ và phút (TimeField). */
export async function pickTime(page: Page, label: string, time: string) {
  const [hour, minute] = time.split(':')
  for (const [part, value] of [
    ['giờ', hour],
    ['phút', minute],
  ]) {
    const trigger = page.getByLabel(`${label} (${part})`)
    // Mục đang chọn nằm đè lên nút mở nên bấm lại không ổn định: bỏ qua nếu đã đúng giá trị
    if ((await trigger.innerText()).trim() === value) continue
    await trigger.click()
    await page.getByRole('option', { name: value, exact: true }).click()
    // Danh sách giờ và phút có mục trùng tên: đợi đóng hẳn rồi mới mở ô kế tiếp
    await expect(page.getByRole('listbox')).toHaveCount(0)
  }
}

/**
 * Chỉ số đồng hồ luôn lớn hơn chỉ số mọi lần chạy trước (môi trường thử dùng chung, chỉ số chỉ được tăng).
 * Tính theo giây nên vẫn nằm trong giới hạn số nguyên 32 bit.
 */
export const meterValue = () => Math.floor(Date.now() / 1000)

/** Phí mặc định theo đồng hồ (vd. Điện) được tự thêm vào form hợp đồng và đòi chỉ số ban đầu: điền cho mọi ô còn trống. */
export async function fillMeterReadings(page: Page) {
  // Mỗi dòng phí đồng hồ phải chọn một đồng hồ của phòng: chọn đồng hồ rảnh đầu tiên còn trống
  const pickers = page.getByLabel(/^Đồng hồ /)
  for (let i = 0; i < (await pickers.count()); i++) {
    const trigger = pickers.nth(i)
    if ((await trigger.innerText()).includes('Chọn đồng hồ')) {
      await trigger.click()
      const option = page.getByRole('option').filter({ hasNotText: 'Chọn đồng hồ' }).first()
      // Danh sách chọn hiện sau một nhịp: chờ rồi mới bấm, phòng không còn đồng hồ rảnh thì đóng lại
      await option.waitFor({ timeout: 5000 }).then(
        () => option.click(),
        () => page.keyboard.press('Escape'),
      )
    }
  }
  const inputs = page.getByLabel(/^Chỉ số ban đầu /)
  for (let i = 0; i < (await inputs.count()); i++)
    if (!(await inputs.nth(i).inputValue())) await inputs.nth(i).fill(String(meterValue()))
}

/** Mở "Thêm phí dịch vụ" trong form hợp đồng, tạo loại phí mới (lưu vào Cài đặt và thêm luôn vào hợp đồng). */
export async function createContractFee(
  page: Page,
  fee: { name: string; price: string; quantityFrom: 'Theo đồng hồ' | 'Nhập lượng mỗi kỳ' },
) {
  await page.getByRole('button', { name: 'Thêm phí dịch vụ' }).click()
  const picker = page.getByRole('dialog', { name: 'Chọn phí dịch vụ' })
  await picker.getByRole('button', { name: 'Tạo phí mới' }).click()
  await picker.getByLabel('Tên loại phí').fill(fee.name)
  await picker.getByLabel('Đơn giá mặc định').fill(fee.price)
  await picker.getByLabel('Số lượng lấy từ').click()
  await page.getByRole('option', { name: fee.quantityFrom === 'Theo đồng hồ' ? 'Theo đồng hồ' : /mỗi kỳ/ }).click()
  await picker.getByRole('button', { name: /thêm vào hợp đồng/i }).click()
  await expect(picker.getByLabel('Tên loại phí')).toHaveCount(0)
  await picker.getByRole('button', { name: 'Xong' }).click()
  await expect(picker).toHaveCount(0)
}

/** Đăng nhập Admin rồi tạo một phòng tạm mã duy nhất ở Thảo Điền; trả về mã phòng. */
export async function createTempRoom(page: Page): Promise<string> {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Nhắc việc' })).toBeVisible()
  await page.goto('/facilities')
  await page
    .getByRole('link', { name: /Thảo Điền/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Tạo nhanh nhiều phòng' }).click()
  const prefix = `E2E${Date.now()}${Math.floor(Math.random() * 1000)}-`
  await page.getByLabel('Tiền tố mã (tuỳ chọn)').fill(prefix)
  await chooseFloor(page, '9')
  await page.getByLabel('Từ số').fill('901')
  await page.getByLabel('Đến số').fill('901')
  await page.getByRole('button', { name: 'Tạo', exact: true }).click()
  await expect(page.getByText('Đã tạo 1 phòng', { exact: true })).toBeVisible()
  return `${prefix}901`
}

/** Mở ô "Thêm người" của hợp đồng, tìm theo tên/số điện thoại rồi chọn. Trả về tên đã chọn. */
export async function addOccupant(page: Page, query: string): Promise<string> {
  await page.getByRole('button', { name: 'Thêm người ở cùng' }).click()
  await page.getByPlaceholder('Tìm theo tên hoặc số điện thoại…').fill(query)
  const option = page.getByRole('option', { name: new RegExp(escapeRegex(query)) }).first()
  const name =
    (await option.getAttribute('data-name')) ?? ((await option.innerText()) ?? '').split('\n')[1]?.trim() ?? query
  await option.click()
  return name
}

/** Mở ô "Bên thuê" của hợp đồng cọc và chọn người theo tên/số điện thoại. */
export async function choosePerson(page: Page, label: string, query: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByPlaceholder('Tìm theo tên hoặc số điện thoại…').fill(query)
  await page
    .getByRole('option', { name: new RegExp(escapeRegex(query)) })
    .first()
    .click()
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Mở lịch của app và chọn ngày theo ISO. Lịch mặc định mở ở tháng hiện tại nên tiến tới tháng cần chọn. */
export async function pickDate(page: Page, label: string, iso: string) {
  await page.getByLabel(label, { exact: true }).click()
  const [year, month, day] = iso.split('-').map(Number)
  const target = page.locator(`[data-day="${day}/${month}/${year}"]`)
  for (let i = 0; i < 48 && !(await target.count()); i++) {
    await page.getByRole('button', { name: 'Tháng sau' }).click()
  }
  await target.first().click()
}

/** Chọn thời hạn theo tháng; ngày kết thúc được tính tự động. */
export async function pickTerm(page: Page, months: number) {
  await page.getByRole('combobox', { name: 'Thời hạn hợp đồng' }).click()
  await page.getByRole('option', { name: `${months} tháng`, exact: true }).click()
}

/** Menu chọn của app (Base UI Select): mở bằng nhãn, chọn bằng chữ của option. */
export async function chooseSelectOption(page: Page, label: string, option: string | RegExp) {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByRole('option', { name: option }).first().click()
}

/** Danh sách chữ của các option trong một menu chọn; không đổi lựa chọn hiện tại. */
export async function selectOptionLabels(page: Page, label: string): Promise<string[]> {
  await page.getByLabel(label, { exact: true }).click()
  const labels = await page.getByRole('option').allInnerTexts()
  await page.keyboard.press('Escape')
  return labels
}

/** Đăng nhập Admin, tạo một phòng tạm ở Thảo Điền rồi tạo hợp đồng thuê mới (từ 01/12/2026, 12 tháng); trả về địa chỉ trang hợp đồng và mã phòng. */
export async function createTempLease(page: Page): Promise<{ url: string; roomCode: string }> {
  const roomCode = await createTempRoom(page)
  await page.goto('/contracts/new')
  await chooseSelectOption(page, 'Toà', /Thảo Điền/)
  await chooseSelectOption(page, 'Phòng', new RegExp(roomCode))
  await addOccupant(page, 'Nguyễn Văn An')
  await pickDate(page, 'Ngày bắt đầu', '2026-12-01')
  await pickTerm(page, 12)
  await page.getByLabel('Giá thuê tháng (VND)').fill('9000000')
  await page.getByLabel('Tiền cọc (VND)').fill('5000000')
  await fillMeterReadings(page)
  await page.getByRole('button', { name: 'Tạo hợp đồng thuê' }).click()
  await expect(page).toHaveURL(/\/contracts\/[a-f0-9-]+$/, { timeout: 60_000 })
  return { url: page.url(), roomCode }
}

/** Ô chọn tháng của app (MonthField). */
export async function selectMonth(page: Page, year: number, month: number) {
  await page.getByLabel('Tháng', { exact: true }).click()
  const yearLabel = page.getByLabel('Năm trước').locator('..').locator('span')
  let shownYear = Number(await yearLabel.innerText())
  while (shownYear !== year) {
    await page.getByLabel(shownYear < year ? 'Năm sau' : 'Năm trước').click()
    shownYear += shownYear < year ? 1 : -1
  }
  await page.getByRole('button', { name: `Thg ${month}`, exact: true }).click()
}

/** Ô Tầng là danh sách chọn khi cơ sở đã có tầng: chọn tầng sẵn có, chưa có thì thêm mới. */
export async function chooseFloor(page: Page, floor: string) {
  const field = page.getByLabel('Tầng', { exact: true })
  if (await field.evaluate((el) => el.tagName === 'INPUT')) return field.fill(floor)
  await field.click()
  const addNew = page.getByRole('option', { name: '+ Thêm tầng mới' })
  await addNew.waitFor()
  const existing = page.getByRole('option', { name: `Tầng ${floor}`, exact: true })
  if (await existing.count()) return existing.click()
  await addNew.click()
  await page.getByLabel('Tầng mới').fill(floor)
}

/** Mã hoá đơn mở bản PDF; trang chi tiết mở bằng nút "Sửa" của dòng, chỉ hiện khi rê chuột. */
export async function openFirstInvoice(page: Page) {
  const edit = page.getByRole('link', { name: /^Sửa \S+-\d{6}-\d+/ }).first()
  await edit.hover()
  await edit.click()
}
