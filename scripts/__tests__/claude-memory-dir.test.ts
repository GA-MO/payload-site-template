import { describe, expect, it } from 'vitest'
import { claudeMemoryDir } from '../../.claude/skills/new-payload-site/memory-dir'

const HOME = '/Users/me'
const memory = (dir: string) => `${HOME}/.claude/projects/${dir}/memory`

describe('claudeMemoryDir', () => {
  it('turns each slash into a dash', () => {
    expect(claudeMemoryDir('/Users/me/Development/klong', HOME)).toBe(
      memory('-Users-me-Development-klong')
    )
  })

  it('turns a dot into a dash, as Claude Code names a .claude worktree', () => {
    expect(claudeMemoryDir('/Users/me/site/.claude/worktrees/gamo-x', HOME)).toBe(
      memory('-Users-me-site--claude-worktrees-gamo-x')
    )
  })

  it('turns underscores, spaces and other punctuation into dashes', () => {
    expect(claudeMemoryDir('/Users/me/my_site (v2)@work', HOME)).toBe(
      memory('-Users-me-my-site--v2--work')
    )
  })

  it('turns each UTF-16 unit of a non-ASCII name into a dash', () => {
    expect(claudeMemoryDir('/Users/me/เฉิงตู', HOME)).toBe(memory('-Users-me-------'))
  })

  it('keeps hyphens and digits', () => {
    expect(claudeMemoryDir('/srv/acme-2026', HOME)).toBe(memory('-srv-acme-2026'))
  })

  it('rejects a relative path', () => {
    expect(() => claudeMemoryDir('Development/klong', HOME)).toThrow(/absolute/)
  })

  it('rejects an empty path', () => {
    expect(() => claudeMemoryDir('', HOME)).toThrow(/absolute/)
  })
})
