import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function claudeMemoryDir(cwd: string, home: string): string {
  if (!path.isAbsolute(cwd)) throw new Error(`cwd must be an absolute path, got "${cwd}"`)
  return path.join(home, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), 'memory')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(claudeMemoryDir(process.cwd(), homedir()))
}
