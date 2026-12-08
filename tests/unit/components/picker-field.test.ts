import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PickerField } from '@/components/picker-field'
import { RowRemoveButton } from '@/components/row-actions'
import { Popover } from '@/components/ui/popover'

describe('ô chọn mục', () => {
  it('nút bỏ chọn không nằm lồng trong nút mở danh sách', () => {
    const remove = createElement(RowRemoveButton, { label: 'Bỏ chọn Anh Năm', onClick: () => {} })
    const props = { label: 'Chọn thợ', open: false } as Parameters<typeof PickerField>[0]
    const html = renderToStaticMarkup(createElement(Popover, null, createElement(PickerField, props, remove)))
    let depth = 0
    let deepest = 0
    for (const [tag] of html.matchAll(/<\/?button\b/g)) {
      depth += tag.startsWith('</') ? -1 : 1
      deepest = Math.max(deepest, depth)
    }
    expect(html.match(/<button\b/g)).toHaveLength(2)
    expect(deepest).toBe(1)
  })
})
