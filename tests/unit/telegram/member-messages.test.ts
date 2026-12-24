import { describe, expect, it } from 'vitest'
import { formatMemberNotice, memberTemplateOf, previewMemberTemplate } from '@/lib/telegram/member-messages'

const base = { title: 'Rò nước <bồn rửa>', botUsername: 'sirispms_bot', startParam: 'inc_1' }

describe('formatMemberNotice', () => {
  it('tin được giao: escape HTML, ghi hạn, nơi và ghi chú chuyển người, có nút mở', () => {
    const msg = formatMemberNotice({
      ...base,
      subject: 'sự cố',
      place: 'Thảo Điền · P.302',
      notice: { kind: 'added', role: 'assignee', actor: 'Admin', dueOn: '2026-12-30', note: 'Chuyển từ An' },
    })
    expect(msg.text).toContain('Bạn được giao sự cố')
    expect(msg.text).toContain('Rò nước &lt;bồn rửa&gt;')
    expect(msg.text).toContain('P.302')
    expect(msg.text).toContain('Hạn: 30/12/2026')
    expect(msg.text).toContain('Chuyển từ An')
    expect(JSON.stringify(msg.replyMarkup)).toContain('startapp=inc_1')
    expect(JSON.stringify(msg.replyMarkup)).toContain('Mở sự cố')
  })

  it('tin đổi trạng thái ghi từ đâu sang đâu và ai đổi', () => {
    const msg = formatMemberNotice({
      ...base,
      subject: 'công việc',
      notice: { kind: 'status', from: 'Chưa làm', to: 'Đang làm', actor: 'Bình' },
    })
    expect(msg.text).toContain('Đổi trạng thái công việc')
    expect(msg.text).toContain('Chưa làm → <b>Đang làm</b>')
    expect(msg.text).toContain('Bình')
  })

  it('tin trao đổi cắt bớt nội dung dài; người được nhắc có tiêu đề riêng', () => {
    const long = formatMemberNotice({
      ...base,
      subject: 'công việc',
      notice: { kind: 'comment', author: 'An', body: 'a'.repeat(1500), mentioned: false },
    })
    expect(long.text).toContain('Trao đổi mới')
    expect(long.text).toContain('…')
    expect(long.text.length).toBeLessThan(700)
    const mentioned = formatMemberNotice({
      ...base,
      subject: 'công việc',
      notice: { kind: 'comment', author: 'An', body: 'Xem giúp', mentioned: true },
    })
    expect(mentioned.text).toContain('An nhắc bạn')
  })

  it('dùng mẫu đã sửa; dòng chỉ có biến trống thì bỏ; mẫu không còn chữ thì về mặc định', () => {
    const input = {
      ...base,
      subject: 'sự cố' as const,
      notice: { kind: 'added' as const, role: 'follower' as const, actor: 'Admin' },
    }
    const custom = formatMemberNotice({ ...input, template: 'Việc mới: {{tieu_de}}\nHạn {{han}}\n{{muc_do}}' })
    expect(custom.text).toBe('Việc mới: Rò nước &lt;bồn rửa&gt;')
    expect(formatMemberNotice({ ...input, template: '{{han}}' }).text).toContain('Bạn được thêm theo dõi sự cố')
    const meta = memberTemplateOf('sự cố', 'status')
    expect(previewMemberTemplate(meta, meta.defaultTemplate)).toContain('Đang xử lý → <b>Xong</b>')
  })
})
