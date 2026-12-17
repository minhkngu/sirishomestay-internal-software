import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Nút Sửa, Xoá trên dòng danh sách phải dùng bộ nút chung (src/components/row-actions.tsx) để mọi trang cùng
// một kiểu: biểu tượng, cùng cỡ, đứng cuối dòng, Sửa trước Xoá. Test này chặn việc tự dựng lại bằng biểu tượng riêng.
const ROOT = process.cwd()
function walk(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}
const sources = walk(join(ROOT, 'src'))
  .filter((f) => /\.tsx$/.test(f))
  .map((f) => ({ path: relative(ROOT, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))

/** Chỉ row-actions và danh mục biểu tượng của menu hợp đồng được nhập các biểu tượng Sửa, Xoá, Bỏ. */
const ALLOWED = new Set(['src/components/row-actions.tsx', 'src/modules/leasing/ui/contracts/contract-row-actions.tsx'])

describe('nút thao tác trên dòng', () => {
  it('biểu tượng bút chì, thùng rác, dấu X gỡ mục và menu ⋯ chỉ dùng qua row-actions', () => {
    const offenders = sources
      .filter(
        (s) =>
          (/\b(Pencil|Trash2)\b/.test(s.text) ||
            /import \{[^}]*\b(?:X|MoreHorizontal)\b[^}]*\} from '@phosphor-icons\/react\/ssr'/.test(s.text)) &&
          !ALLOWED.has(s.path),
      )
      .map((s) => s.path)
    expect(offenders).toEqual([])
  })

  it('nút chữ Sửa, Xoá chỉ dùng qua DetailEditButton, DetailDeleteButton', () => {
    // Nút có nội dung đúng "Sửa" hoặc "Xoá" là dấu hiệu của nút tự dựng, ngoài bộ nút chung.
    const re = /<Button[^>]*>\s*(?:Sửa|Xoá)\s*<\/Button>/
    const offenders = sources
      .filter((s) => re.test(s.text) && s.path !== 'src/components/row-actions.tsx')
      .map((s) => s.path)
    expect(offenders).toEqual([])
  })

  it('trong mỗi khối RowActions, nút Sửa đứng trước nút Xoá', () => {
    const offenders: string[] = []
    for (const s of sources) {
      for (const block of s.text.match(/<RowActions[\s\S]*?<\/RowActions>/g) ?? []) {
        const edit = block.search(/<RowEdit(?:Button|Link)\b/)
        const del = block.search(/<RowDeleteButton\b/)
        if (edit >= 0 && del >= 0 && del < edit) offenders.push(s.path)
      }
    }
    expect(offenders).toEqual([])
  })
})
