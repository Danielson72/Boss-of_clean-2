import { expect, test } from '@playwright/test'
import { generateCustomerConfirmationHtml } from '../../app/api/contact/route'

test('customer contact confirmation escapes submitted content', () => {
  const html = generateCustomerConfirmationHtml(
    '<script>alert(1)</script>',
    'General <em>Inquiry</em>',
    '"><img src=x onerror=alert(1)>'
  )

  expect(html).not.toContain('<script>alert(1)</script>')
  expect(html).not.toContain('<img src=x onerror=alert(1)>')
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  expect(html).toContain('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;')
  expect(html).toContain('General &lt;em&gt;Inquiry&lt;/em&gt;')
})
