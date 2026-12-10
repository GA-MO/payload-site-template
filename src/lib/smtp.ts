export type SmtpSettings = {
  from: string
  host: string
  port: number
  secure: boolean
  auth?: { user: string; pass: string }
}

type SmtpEnv = Readonly<Record<string, string | undefined>>

const DEFAULT_PORT = 587
const IMPLICIT_TLS_PORT = 465

export function smtpSettings(env: SmtpEnv): SmtpSettings | null {
  const host = env.SMTP_HOST?.trim()
  if (!host) return null

  const from = env.EMAIL_FROM?.trim()
  if (!from || !/^[^\s@]+@[^\s@]+$/.test(from)) {
    throw new Error(
      `SMTP_HOST is set, so EMAIL_FROM must be the sender address (e.g. no-reply@example.com), got "${env.EMAIL_FROM ?? ''}".`
    )
  }

  const port = parsePort(env.SMTP_PORT)
  const user = env.SMTP_USER?.trim()
  const pass = env.SMTP_PASSWORD
  if (user && !pass) {
    throw new Error(
      'SMTP_USER is set but SMTP_PASSWORD is empty. Set both, or unset SMTP_USER for an IP-authenticated relay.'
    )
  }

  return {
    from,
    host,
    port,
    secure: port === IMPLICIT_TLS_PORT,
    auth: user && pass ? { user, pass } : undefined
  }
}

function parsePort(raw: string | undefined): number {
  const value = raw?.trim()
  if (!value) return DEFAULT_PORT
  const port = Number(value)
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`SMTP_PORT must be a whole port number between 1 and 65535, got "${raw}".`)
  }
  return port
}
