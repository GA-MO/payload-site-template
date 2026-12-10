import { describe, expect, it } from 'vitest'

import { smtpSettings } from '../../src/lib/smtp'

const base = { SMTP_HOST: 'smtp.example.com', EMAIL_FROM: 'no-reply@example.com' }

describe('smtpSettings', () => {
  it('returns null with no SMTP_HOST, so Payload keeps its console adapter', () => {
    expect(smtpSettings({})).toBeNull()
    expect(smtpSettings({ SMTP_HOST: '' })).toBeNull()
    expect(smtpSettings({ SMTP_HOST: '   ', SMTP_PORT: 'nonsense' })).toBeNull()
  })

  it('defaults to port 587 with STARTTLS and no auth', () => {
    expect(smtpSettings(base)).toEqual({
      from: 'no-reply@example.com',
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: undefined
    })
  })

  it('uses implicit TLS on 465 and trims padded values', () => {
    const smtp = smtpSettings({
      SMTP_HOST: ' smtp.example.com ',
      EMAIL_FROM: ' a@b.co ',
      SMTP_PORT: ' 465 '
    })
    expect(smtp).toMatchObject({
      host: 'smtp.example.com',
      from: 'a@b.co',
      port: 465,
      secure: true
    })
  })

  it('passes user and password through together', () => {
    expect(smtpSettings({ ...base, SMTP_USER: 'u', SMTP_PASSWORD: 'p w' })?.auth).toEqual({
      user: 'u',
      pass: 'p w'
    })
  })

  it.each(['0', '-1', '65536', '587.5', '1e3', 'abc', '0x24b', '99999999999999999999'])(
    'rejects SMTP_PORT=%s',
    (port) => {
      expect(() => smtpSettings({ ...base, SMTP_PORT: port })).toThrow(/SMTP_PORT/)
    }
  )

  it.each([undefined, '', '  ', 'no-reply', 'no reply@example.com', '@example.com'])(
    'rejects EMAIL_FROM=%s once SMTP_HOST is set',
    (from) => {
      expect(() => smtpSettings({ SMTP_HOST: 'smtp.example.com', EMAIL_FROM: from })).toThrow(
        /EMAIL_FROM/
      )
    }
  )

  it('rejects a user with no password', () => {
    expect(() => smtpSettings({ ...base, SMTP_USER: 'u' })).toThrow(/SMTP_PASSWORD/)
    expect(() => smtpSettings({ ...base, SMTP_USER: 'u', SMTP_PASSWORD: '' })).toThrow(
      /SMTP_PASSWORD/
    )
  })

  it('treats a blank SMTP_USER as an IP-authenticated relay', () => {
    expect(smtpSettings({ ...base, SMTP_USER: '  ' })?.auth).toBeUndefined()
  })
})
