import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { cb, isolated } from '../../e2e-prod/helpers'

const source = (file: string) => readFileSync(file, 'utf8')
const config = source('playwright.prod.config.ts')
const helpers = source('e2e-prod/helpers.ts')
const spec = source('e2e-prod/core-flows.prod.spec.ts')

test('Checkout is blocked before tests and no card interaction exists', () => {
  expect(helpers).toContain("route('https://checkout.stripe.com/**'")
  expect(helpers).toContain('await route.abort()')
  expect(spec).toMatch(/test\.beforeEach[\s\S]*?await blockStripe\(page\)/)
  expect(spec + helpers).not.toMatch(/cardnumber|4242|frameLocator|\.frame\(/i)
})

test('dedicated config has no server, retries or raw session traces', () => {
  expect(config).not.toContain('webServer')
  expect(config).toContain("testDir: './e2e-prod'")
  expect(config).toContain('retries: 0')
  expect(config).toContain("trace: 'off'")
  expect(config + helpers + spec).not.toMatch(/console\.(log|info|debug|warn|error)\(/)
})

test('cache busting preserves parameters and replaces any existing nonce', () => {
  for (const path of ['/x', '/x?a=1', '/x?a=1&cb=old&cb=older']) {
    const url = new URL(cb(path), 'https://example.org')
    expect(url.searchParams.getAll('cb')).toHaveLength(1)
    expect(url.searchParams.get('cb')).toBeTruthy()
    expect(url.searchParams.get('a')).toBe(path.includes('a=') ? '1' : null)
    expect(cb(path)).not.toBe(url.pathname + url.search)
  }
})

test('marketplace submission requires explicit isolation and loopback', () => {
  for (const url of ['https://bossofclean.com', 'https://localhost.example.org', 'https://localhost@bossofclean.com']) {
    expect(isolated(url, 'isolated')).toBe(false)
  }
  expect(isolated('http://localhost:3000', undefined)).toBe(false)
  expect(isolated('http://localhost:3000', 'production')).toBe(false)
  expect(isolated('http://127.0.0.1:3000', 'isolated')).toBe(true)
  expect(spec).toMatch(/test.skip\(!isolated\(page.url\(\), process.env.E2E_RUN\)[\s\S]*?#quote-tcpa-consent'\).check/)
})
