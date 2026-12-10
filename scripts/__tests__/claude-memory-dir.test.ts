import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { claudeMemoryDir, projectRoot } from '../../.claude/skills/new-payload-site/memory-dir'

const HOME = '/Users/me'
const memory = (dir: string) => `${HOME}/.claude/projects/${dir}/memory`

const scratchDirs: string[] = []
const scratch = () => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'memory-dir-')))
  scratchDirs.push(dir)
  return dir
}
afterAll(() => scratchDirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

const isolatedEnv = {
  ...process.env,
  GIT_DIR: undefined,
  GIT_WORK_TREE: undefined,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CEILING_DIRECTORIES: realpathSync(tmpdir())
}
process.env.GIT_CEILING_DIRECTORIES = isolatedEnv.GIT_CEILING_DIRECTORIES

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], {
    cwd,
    env: isolatedEnv,
    stdio: 'ignore'
  })

describe('claudeMemoryDir', () => {
  it('turns each slash into a dash', () => {
    expect(claudeMemoryDir('/Users/me/Development/klong', HOME)).toBe(
      memory('-Users-me-Development-klong')
    )
  })

  it('turns each dot into a dash', () => {
    expect(claudeMemoryDir('/Users/me/acme.co.th', HOME)).toBe(memory('-Users-me-acme-co-th'))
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

describe('projectRoot', () => {
  it('is the directory itself outside a git repo', () => {
    const dir = scratch()
    expect(projectRoot(dir)).toBe(dir)
  })

  it('is the repo root from a subdirectory', () => {
    const repo = scratch()
    git(repo, 'init')
    mkdirSync(path.join(repo, 'src', 'app'), { recursive: true })
    expect(projectRoot(path.join(repo, 'src', 'app'))).toBe(repo)
  })

  it('is the main checkout from a .claude worktree, which shares its memory', () => {
    const repo = scratch()
    git(repo, 'init')
    git(repo, 'commit', '--allow-empty', '-m', 'init')
    const worktree = path.join(repo, '.claude', 'worktrees', 'gamo-x')
    git(repo, 'worktree', 'add', '-b', 'gamo/x', worktree)
    expect(projectRoot(worktree)).toBe(repo)
  })

  it('is the checkout, not the git dir, when the git dir lives elsewhere', () => {
    const base = scratch()
    const site = path.join(base, 'site')
    git(base, 'init', '--separate-git-dir', path.join(base, 'site.git'), site)
    expect(projectRoot(site)).toBe(site)
  })
})
