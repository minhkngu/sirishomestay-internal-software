import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const config = JSON.parse(readFileSync('vercel.json', 'utf8'))

it('function Vercel chạy cùng vùng với Supabase', () => {
  expect(config.regions).toEqual(['bom1'])
})

it('chỉ main (bản thử) và production (bản thật) được Vercel build', () => {
  const rules = config.git.deploymentEnabled
  expect(rules.main).toBe(true)
  expect(rules.production).toBe(true)
  // Hai quy tắc phủ mọi nhánh còn lại, kể cả tên có dấu "/" như fix/ten.
  expect(rules['*']).toBe(false)
  expect(rules['**']).toBe(false)
})
