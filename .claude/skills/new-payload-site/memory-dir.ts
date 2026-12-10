import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function claudeMemoryDir(root: string, home: string): string {
  if (!path.isAbsolute(root)) throw new Error(`root must be an absolute path, got "${root}"`)
  return path.join(home, '.claude', 'projects', root.replace(/[^a-zA-Z0-9]/g, '-'), 'memory')
}

// Claude Code keys auto memory on the main checkout, so every worktree and
// subdirectory of one repo shares a memory dir; outside git it keys on cwd.
export function projectRoot(cwd: string): string {
  let out: string
  try {
    out = execFileSync(
      'git',
      ['rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir'],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      }
    )
  } catch {
    return cwd
  }
  const [topLevel, gitDir, commonDir] = out.trim().split('\n')
  const mainGitDir = path.resolve(cwd, commonDir)
  return gitDir === mainGitDir ? topLevel : path.dirname(mainGitDir)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(claudeMemoryDir(projectRoot(process.cwd()), homedir()))
}
