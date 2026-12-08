/**
 * Nơi nhận thông báo là cả nhóm (không có `messageThreadId`) hoặc một topic trong nhóm.
 * Với topic, `title` lưu dạng "Tên nhóm › Tên topic" khi biết tên topic.
 */
const TOPIC_SEPARATOR = ' › '

type Destination = { title: string; messageThreadId?: number | null }

export function topicTitle(chatName: string, topicName: string): string {
  return topicName ? `${chatName}${TOPIC_SEPARATOR}${topicName}` : chatName
}

export function splitDestinationTitle({ title, messageThreadId }: Destination): { chat: string; topic: string } {
  const at = messageThreadId ? title.indexOf(TOPIC_SEPARATOR) : -1
  return at < 0
    ? { chat: title, topic: '' }
    : { chat: title.slice(0, at), topic: title.slice(at + TOPIC_SEPARATOR.length) }
}

/** Nhãn một dòng, đặt loại nơi nhận lên trước để còn thấy khi bị cắt ngắn. */
export function destinationLabel(destination: Destination): string {
  const { chat, topic } = splitDestinationTitle(destination)
  if (!destination.messageThreadId) return `Cả nhóm · ${chat}`
  return `Topic ${topic || `#${destination.messageThreadId}`} · ${chat}`
}
