'use client'

import { useEffect, useRef, useState } from 'react'
import { OptionSelect } from '@/components/option-select'
import { Input } from '@/components/ui/input'

const ADD = '__add__'

/** Ô tầng: chọn trong các tầng đã có, hoặc "Thêm tầng mới" để gõ. Chưa có tầng nào thì gõ luôn. */
export function FloorField({
  id,
  value,
  options,
  onChange,
}: {
  id: string
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  // Menu chọn đóng xong mới trả tiêu điểm về ô chọn, nên chờ một nhịp rồi mới đưa con trỏ vào ô gõ.
  useEffect(() => {
    if (!adding) return
    const timer = setTimeout(() => input.current?.focus(), 150)
    return () => clearTimeout(timer)
  }, [adding])

  const typed = (inputId: string, label?: string) => (
    <Input
      ref={input}
      id={inputId}
      aria-label={label}
      value={value}
      placeholder="Ví dụ: 5, B, G"
      onChange={(e) => onChange(e.target.value)}
    />
  )
  if (options.length === 0) return typed(id)
  return (
    <div className="space-y-2">
      <OptionSelect
        id={id}
        value={adding ? ADD : value}
        options={[
          { value: '', label: 'Chưa có tầng' },
          ...options.map((floor) => ({ value: floor, label: `Tầng ${floor}` })),
          { value: ADD, label: '+ Thêm tầng mới' },
        ]}
        onValueChange={(next) => {
          setAdding(next === ADD)
          onChange(next === ADD ? '' : next)
        }}
      />
      {adding && typed(`${id}-new`, 'Tầng mới')}
    </div>
  )
}
