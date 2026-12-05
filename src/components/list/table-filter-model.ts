export type FilterField<T> = {
  id: string
  label: string
  type?: 'text' | 'number' | 'date'
  value: (row: T) => string | number | null | undefined
}
export type Condition = { field: string; operator: string; value: string }

export function filterRows<T>(rows: T[], fields: FilterField<T>[], valid: Condition[], mode: string): T[] {
  return rows.filter((row) => {
    if (!valid.length) return true
    const results = valid.map((condition) => {
      const field = fields.find((item) => item.id === condition.field)
      if (!field) return true
      const raw = field.value(row)
      const empty = raw == null || raw === ''
      if (condition.operator === 'empty') return empty
      if (condition.operator === 'notEmpty') return !empty
      if (empty) return false
      if (field.type === 'number') {
        const a = Number(raw),
          b = Number(condition.value)
        if (!Number.isFinite(a) || !Number.isFinite(b)) return false
        return condition.operator === 'gte'
          ? a >= b
          : condition.operator === 'lte'
            ? a <= b
            : condition.operator === 'notEquals'
              ? a !== b
              : a === b
      }
      const a = String(raw).toLocaleLowerCase('vi'),
        b = condition.value.toLocaleLowerCase('vi')
      return condition.operator === 'contains'
        ? a.includes(b)
        : condition.operator === 'notContains'
          ? !a.includes(b)
          : condition.operator === 'notEquals'
            ? a !== b
            : condition.operator === 'gte'
              ? a >= b
              : condition.operator === 'lte'
                ? a <= b
                : a === b
    })
    return mode === 'all' ? results.every(Boolean) : results.some(Boolean)
  })
}
