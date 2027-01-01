import { randomUUID } from 'node:crypto'
import { expect, Page, test } from '@playwright/test'
import { loginUser } from '../tests/auth-utils'

export function cb(path: string) {
  const url = new URL(path, 'https://bossofclean.com')
  url.searchParams.set('cb', randomUUID())
  return url.pathname + url.search
}

export function isolated(origin: string, mode: string | undefined) {
  return mode === 'isolated' && ['localhost', '127.0.0.1'].includes(new URL(origin).hostname)
}

export function creds(role: 'customer' | 'pro') {
  const email = process.env[`E2E_${role.toUpperCase()}_EMAIL`]
  const password = process.env[`E2E_${role.toUpperCase()}_PASSWORD`]
  test.skip(!email || !password, 'Missing test account')
  return { email: email!, password: password! }
}

export async function login(page: Page, role: 'customer' | 'pro') {
  const account = creds(role)
  await page.goto(cb('/login'))
  expect(new URL(page.url()).origin).toBe(new URL(process.env.E2E_BASE_URL || 'https://bossofclean.com').origin)
  try {
    await loginUser(page, account)
  } catch {
    throw new Error('Unable to submit test login')
  }
  await page.waitForURL(url => url.pathname === '/dashboard/' + role)
}

export async function logout(page: Page) {
  // The shared logoutUser targets an obsolete Logout button.
  await page.locator('a[href="/logout"]:visible').first().click()
  await page.waitForURL(url => url.pathname === '/')
  expect((await page.request.get(cb('/api/messages'))).status()).toBe(401)
}

export function watchConsole(page: Page) {
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() !== 'error') return
    // Never copy arbitrary application logs, URLs or account details into reports.
    const status = message.text().match(/responded with a status of (\d{3})/)?.[1]
    errors.push(status ? 'HTTP ' + status : 'Browser console error')
  })
  page.on('pageerror', () => errors.push('Uncaught page error'))
  return errors
}

export async function blockStripe(page: Page) {
  const blocked: string[] = []
  await page.context().route('https://checkout.stripe.com/**', async route => {
    blocked.push(new URL(route.request().url()).origin)
    await route.abort()
  })
  return blocked
}
