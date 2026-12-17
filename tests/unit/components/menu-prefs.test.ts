import { describe, expect, it } from 'vitest'
import { parsePrefs, tabHrefs, toggleHidden, toggleTab } from '@/components/app-shell/menu-prefs'

const allowed = ['/', '/tasks', '/rooms', '/meters', '/incidents', '/assets']
const empty = parsePrefs(null)

describe('tuỳ chỉnh menu điện thoại', () => {
  it('chưa chọn thì dùng bốn mục mặc định được phép thấy', () => {
    expect(tabHrefs(empty, allowed)).toEqual(['/', '/rooms', '/meters', '/incidents'])
    expect(tabHrefs(empty, ['/', '/tasks'])).toEqual(['/', '/tasks'])
  })

  it('đủ bốn mục thì không ghim thêm, bỏ một mục rồi ghim được mục khác', () => {
    expect(toggleTab(empty, '/assets', allowed)).toEqual(empty)
    const removed = toggleTab(empty, '/meters', allowed)
    expect(toggleTab(removed, '/assets', allowed).tabs).toEqual(['/', '/rooms', '/incidents', '/assets'])
  })

  it('ẩn mục đang ghim thì bỏ ghim, ghim lại thì hiện lại', () => {
    const hidden = toggleHidden(empty, '/rooms', allowed)
    expect(hidden).toEqual({ tabs: ['/', '/meters', '/incidents'], hidden: ['/rooms'] })
    expect(toggleTab(hidden, '/rooms', allowed).hidden).toEqual([])
  })

  it('bỏ qua dữ liệu lưu bị hỏng', () => {
    expect(parsePrefs('{hỏng')).toEqual(empty)
    expect(parsePrefs('{"tabs":"x","hidden":[1,"/tasks"]}')).toEqual({ tabs: null, hidden: ['/tasks'] })
  })
})
