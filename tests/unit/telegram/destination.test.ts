import { describe, expect, it } from 'vitest'
import { destinationLabel, splitDestinationTitle, topicTitle } from '@/lib/telegram/destination'

describe('nơi nhận Telegram: cả nhóm hay topic', () => {
  it('cả nhóm giữ nguyên tên, kể cả khi tên có dấu ›', () => {
    expect(destinationLabel({ title: 'Đội A › B', messageThreadId: null })).toBe('Cả nhóm · Đội A › B')
  })

  it('topic có tên tách được tên nhóm và tên topic', () => {
    const destination = { title: topicTitle('Siris', 'Kỹ thuật'), messageThreadId: 12 }
    expect(splitDestinationTitle(destination)).toEqual({ chat: 'Siris', topic: 'Kỹ thuật' })
    expect(destinationLabel(destination)).toBe('Topic Kỹ thuật · Siris')
  })

  it('topic chưa biết tên hiện số topic', () => {
    expect(destinationLabel({ title: 'Siris', messageThreadId: 12 })).toBe('Topic #12 · Siris')
  })
})
