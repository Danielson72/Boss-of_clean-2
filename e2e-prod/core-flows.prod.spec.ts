import { randomUUID } from 'node:crypto'
import { expect, Page, test } from '@playwright/test'
import { blockStripe, cb, creds, isolated, login, logout, watchConsole } from './helpers'

const tag = 'E2E-DLD-681 run ' + new Date().toISOString()
const proId = process.env.E2E_PRO_ID
let submitted = false
let replied = false
let hiredId: string | undefined
let errors: string[]
let blocked: string[]

test.skip(({ baseURL }) => {
  const local = isolated(baseURL!, process.env.E2E_RUN)
  const live = baseURL === 'https://bossofclean.com' && process.env.E2E_RUN === 'production'
  return (!local && !live) || !proId || !process.env.E2E_CUSTOMER_EMAIL ||
    !process.env.E2E_CUSTOMER_PASSWORD || !process.env.E2E_PRO_EMAIL || !process.env.E2E_PRO_PASSWORD
}, 'Requires an explicit test run, matching origin and both test accounts')

test.beforeEach(async ({ page }) => {
  errors = watchConsole(page)
  blocked = await blockStripe(page)
})

test.afterEach(async ({ page }, info) => {
  if (info.status === 'skipped' || !errors) return
  await info.attach('Console errors', { body: errors.join('\n') || 'None' })
  if (!page.isClosed() && !page.url().startsWith('chrome-error:')) {
    await info.attach('Page', {
      contentType: 'image/png',
      body: await page.screenshot({
        mask: [page.locator('input, textarea, strong, header, aside, img, [class*="avatar"]'),
          page.locator('body:has(a[href="/logout"]) :is(p, h1, h2, h3, span, dd, a)')],
      }),
    })
  }
})

// Verify the destination against the signed-in pro before sending anything.
async function loginPro(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url())
      return url.pathname === '/rest/v1/pros' && url.searchParams.has('user_id') && r.ok()
    }),
    login(page, 'pro'),
  ])
  expect((await response.json()).id === proId, 'Test pro ID must match signed-in profile').toBe(true)
}

// One worker preserves the quote sequence. Independent checks still run after a failure.
test('01 signup validates empty customer and pro forms', async ({ page }) => {
  for (const name of ['I Need a Service Pro', "I'm a Service Pro"]) {
    await page.goto(cb('/signup'))
    await page.getByRole('button', { name }).click()
    const form = page.locator('form:has(#email)')
    await expect.soft(form.locator('button[type=submit]')).toBeDisabled()
    expect.soft(await form.evaluate(f => (f as HTMLFormElement).reportValidity())).toBe(false)
    await expect.soft(form.locator('input:invalid').first()).toBeVisible()
  }
})

for (const role of ['customer', 'pro'] as const) {
  test(`${role === 'customer' ? '02' : '03'} ${role} login and logout`, async ({ page }) => {
    await login(page, role)
    await logout(page)
  })
}

test('04 request one reset email for the test customer', async ({ page }) => {
  await page.goto(cb('/forgot-password'))
  await page.locator('form input[type=email]').fill(creds('customer').email).catch(() => {
    throw new Error('Unable to enter reset address')
  })
  await page.locator('form button[type=submit]').click()
  await expect(page.getByText('Check Your Email', { exact: true })).toBeVisible()
})

test('05 prepare a tagged quote and submit only on an isolated stack', async ({ page }) => {
  await login(page, 'customer')
  await page.goto(cb('/quote-request?cleaner=' + encodeURIComponent(proId!)))
  await page.getByRole('button', { name: 'Residential Cleaning', exact: true }).click()
  await page.getByPlaceholder('32801').fill('32801')
  await page.getByPlaceholder('Orlando').fill('E2E Test')
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  await page.locator('input[type=date]').fill(date)
  const next = page.getByRole('button', { name: 'Continue', exact: true })
  await next.click()
  await page.getByPlaceholder(/Any special requirements/).fill(tag)
  await next.click()
  await expect(page.locator('#quote-tcpa-consent')).toBeVisible()
  // submit-core ignores ?cleaner and can broadcast to every pro.
  test.skip(!isolated(page.url(), process.env.E2E_RUN), 'Marketplace broadcast unsafe on production')
  await page.locator('#quote-tcpa-consent').check()
  await page.locator('form button[type=submit]').click()
  await expect(page.getByText('Quote Request Sent!')).toBeVisible()
  submitted = true
})

test('06 test pro replies to this run only', async ({ page }) => {
  test.skip(!submitted, 'No isolated quote')
  await loginPro(page)
  await page.goto(cb('/dashboard/pro/quote-requests'))
  const card = page.locator('div.border-l-4').filter({ hasText: tag })
  const send = card.getByRole('button', { name: 'Send Quote' })
  await send.click()
  await card.getByPlaceholder('150').fill('150')
  await card.locator('textarea').fill('E2E-DLD-681 reply ' + tag)
  await send.click()
  await expect(page.getByText(/Quote sent!/)).toBeVisible()
  replied = true
})

test('07 customer accepts the test reply and confirms hire', async ({ page }) => {
  test.skip(!replied, 'No isolated reply')
  await login(page, 'customer')
  const card = page.locator('div.border.rounded-lg').filter({ hasText: tag })
  const [accepted] = await Promise.all([
    page.waitForResponse('**/api/quotes/*/accept'),
    card.getByRole('button', { name: 'Accept Quote' }).click(),
  ])
  expect(accepted.status()).toBe(200)
  await expect(page.getByText(/Quote accepted!/)).toBeVisible()
  await card.getByRole('button', { name: 'Confirm Hire' }).click()
  await expect(card.getByText('Hire Confirmed')).toBeVisible()
  hiredId = new URL(accepted.url()).pathname.split('/')[3]
})

test('08 stop the $30 unlock at the Checkout redirect', async ({ page }) => {
  test.skip(!hiredId, 'No isolated hire')
  await loginPro(page)
  const path = '/api/leads/' + hiredId + '/unlock'
  await page.route('**/api/leads/*/unlock', route =>
    new URL(route.request().url()).pathname === path ? route.continue() : route.abort())
  await page.goto(cb('/dashboard/pro/leads'))
  const [response] = await Promise.all([
    page.waitForResponse('**' + path),
    page.getByRole('button', { name: /Unlock contact.*\$30/ }).click(),
  ])
  expect(response.status()).toBe(200)
  expect(new URL((await response.json()).url).origin === 'https://checkout.stripe.com').toBe(true)
  await expect.poll(() => blocked.length).toBe(1)
})

test('09 residential service lists pro cards', async ({ page }, info) => {
  await page.goto(cb('/services/residential-cleaning'))
  const profiles = page.locator('a[aria-label^="View "][aria-label$=" profile"]')
  await expect.soft(profiles.first()).toBeVisible()
  info.annotations.push({ type: 'Pro cards', description: String(await profiles.count()) })
})

test('10 test accounts exchange messages in the same thread', async ({ page }) => {
  await loginPro(page)
  await logout(page)
  await login(page, 'customer')
  await page.goto(cb('/dashboard/messages'))
  const sent = await page.request.post(cb('/api/messages'), {
    data: { cleanerId: proId, content: 'E2E-DLD-681 ping' },
  })
  expect(sent.ok()).toBe(true)
  const { conversationId, messageId } = await sent.json()
  expect(typeof conversationId).toBe('string')
  expect(typeof messageId).toBe('string')
  await logout(page)
  await loginPro(page)
  await page.goto(cb('/dashboard/messages'))
  await page.locator('a[href="/dashboard/messages/' + conversationId + '"]').click()
  const thread = await page.request.get(cb('/api/messages/' + conversationId))
  expect(thread.ok()).toBe(true)
  const { messages } = await thread.json()
  expect(messages.some((m: { id: string }) => m.id === messageId)).toBe(true)
  await expect.soft(page.getByText('E2E-DLD-681 ping', { exact: true }).last()).toBeVisible()
  const composer = page.getByPlaceholder(/^Message /)
  await composer.fill('E2E-DLD-681 pong')
  const [reply] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/messages'),
    composer.press('Enter'),
  ])
  expect.soft(reply.ok()).toBe(true)
})

test('11 random conversation, quote and lead IDs are denied', async ({ page }) => {
  await login(page, 'customer')
  const id = randomUUID()
  expect.soft([403, 404]).toContain((await page.request.get(cb('/api/messages/' + id))).status())
  expect.soft((await page.request.post(cb('/api/quotes/' + randomUUID() + '/accept'))).status()).toBe(404)
  await page.goto(cb('/dashboard/messages/' + id))
  await expect.soft(page.getByText(/Conversation not found|Unauthorized/)).toBeVisible()
  await expect.soft(page.locator('p.whitespace-pre-wrap')).toHaveCount(0)
  await logout(page)
  await login(page, 'pro')
  expect.soft((await page.request.post(cb('/api/leads/' + randomUUID() + '/unlock'))).status()).toBe(404)
})
