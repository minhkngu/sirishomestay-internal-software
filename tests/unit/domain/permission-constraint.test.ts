import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PERMISSIONS } from '@/domain/access'

describe('ràng buộc CHECK quyền trong schema', () => {
  it('liệt kê đúng mọi quyền của src/domain/access.ts', () => {
    const src = readFileSync('src/db/schema/users.ts', 'utf8')
    const block = src.slice(src.indexOf('array['), src.indexOf(']::text[]'))
    const listed = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()
    expect(listed).toEqual([...PERMISSIONS].sort())
  })
})
