import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const workflow = readFileSync('.github/workflows/phat-hanh.yml', 'utf8')

it('chỉ chạy khi bấm tay, không tự chạy theo sự kiện', () => {
  expect(workflow).toContain('workflow_dispatch:')
  expect(workflow).not.toMatch(/^\s{2}(push|pull_request|schedule):/m)
})

it('chỉ phát hành từ nhánh main và chỉ khi CI check đã xanh', () => {
  expect(workflow).toContain('refs/heads/main')
  expect(workflow).toContain('select(.name == "check")')
})

it('chỉ đẩy tiến lên, không ghi đè lịch sử production', () => {
  expect(workflow).toContain('git push origin "$SHA:refs/heads/production"')
  expect(workflow).toContain('git merge-base --is-ancestor origin/production')
  expect(workflow).not.toMatch(/--force|\s-f\s|\+refs/)
})

it('có migration mới trong drizzle/ thì bắt xác nhận đã làm database thật', () => {
  expect(workflow).toContain('-- drizzle/')
  expect(workflow).toContain('da_migrate_db_that')
})

it('không nhúng biểu thức ${{ }} trực tiếp vào lệnh shell, chỉ qua env', () => {
  const lines = workflow.split('\n')
  const shellLines: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s+)run: \|$/.exec(lines[i])
    if (!m) continue
    for (let j = i + 1; j < lines.length; j++) {
      const indent = /^(\s*)/.exec(lines[j])![1].length
      if (lines[j].trim() !== '' && indent <= m[1].length) break
      shellLines.push(lines[j])
    }
  }
  expect(shellLines.length).toBeGreaterThan(0)
  for (const line of shellLines) expect(line).not.toContain('${{')
})
