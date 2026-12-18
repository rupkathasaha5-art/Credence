import { test, expect } from '@playwright/test'
const code = 'CR-CERT-' + 'A'.repeat(32)
test('public QR and manual lookup clear stale details and distinguish retry from rejection', async ({
  page,
}) => {
  const result = {
    status: 'valid',
    title: 'Design Fellow',
    recipient: 'Ada Student',
    issuedAt: '2030-05-05T10:00:00Z',
    event: {
      name: 'Design Week',
      venue: 'Central Hall',
      startAt: '2030-05-04T10:00:00Z',
      timeZone: 'UTC',
    },
  }
  await page.route('**/api/verify/' + code, (r) => r.fulfill({ json: result }))
  await page.goto('/verify/' + code)
  await expect(page.getByText('Ada Student')).toBeVisible()
  await expect(page.getByText(/Central Hall/)).toBeVisible()
  const field = page.getByLabel('Certificate verification code')
  const verify = page.getByRole('button', { name: 'Verify', exact: true })
  await field.fill('wrong')
  await expect(page.getByText('Ada Student')).toHaveCount(0)
  await verify.click()
  await expect(page.getByText('Invalid certificate')).toBeVisible()
  await field.fill('CR-CERT-' + 'F'.repeat(32))
  await verify.click()
  await expect(page).toHaveURL(/verify\/CR-CERT-F{32}$/)
  await expect(page.getByText('Invalid certificate')).toBeVisible()
  await page.goto('/verify/' + code)
  await expect(page.getByText('Ada Student')).toBeVisible()
  await field.fill(code.toLowerCase())
  await page.route('**/api/verify/' + code, (r) => r.abort(), { times: 1 })
  await verify.click()
  await expect(page.getByRole('alert')).toContainText('Verification unavailable')
  await verify.click()
  await expect(page.getByText('Design Fellow')).toBeVisible()
  await page.route('**/api/verify/' + code, (r) => r.fulfill({ json: { status: 'revoked' } }))
  await verify.click()
  await expect(page.getByText('Certificate revoked')).toBeVisible()
  await expect(page.getByText('Ada Student')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  )
})

test('owners confirm revocation and lose download and retry controls', async ({ page }) => {
  const event = {
    id: 'sample',
    name: 'Design Week',
    type: 'Workshop',
    status: 'closed',
    startAt: '2030-05-04T10:00:00Z',
    timeZone: 'UTC',
    venue: 'Studio',
    audience: ['student'],
    registered: 1,
    student: 1,
    external: 0,
    checkedIn: 1,
    notCheckedIn: 0,
    issued: 1,
    eligible: 1,
    feedback: 0,
    staff: 0,
    attendance: 100,
  }
  await page.route('**/api/auth/me', (r) =>
    r.fulfill({ json: { user: { name: 'Owner', role: 'organizer' } } }),
  )
  await page.route('**/api/events/sample', (r) => r.fulfill({ json: { event } }))
  await page.route('**/api/events/sample/report', (r) =>
    r.fulfill({ json: { events: [event], series: [] } }),
  )
  await page.route('**/api/events/sample/waitlist', (r) => r.fulfill({ json: { entries: [] } }))
  await page.route('**/api/events/sample/staff', (r) => r.fulfill({ json: { staff: [] } }))
  await page.route('**/api/events/sample/certificates', (r) =>
    r.fulfill({
      json: {
        storage: true,
        email: true,
        template: {
          revision: 0,
          title: 'Design Fellow',
          issuer: 'Studio',
          message: 'For attending',
          accent: 'forest',
        },
        recipients: [
          {
            id: 'abc',
            name: 'Ada Student',
            email: 'ada@example.org',
            state: 'email-failed',
            issued: true,
          },
        ],
      },
    }),
  )
  await page.route('**/api/events/sample/certificates/abc/revoke', (r) =>
    r.fulfill({ status: 204 }),
  )
  await page.goto('/manage/sample')
  await page.getByRole('button', { name: 'Manage certificates' }).click()
  const revoke = page.getByRole('button', { name: 'Revoke', exact: true })
  page.once('dialog', (dialog) => dialog.dismiss())
  await revoke.click()
  await expect(page.getByText('Download PDF')).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await revoke.click()
  await expect(page.getByText('Revoked', { exact: true })).toBeVisible()
  await expect(page.getByText('Download PDF')).toHaveCount(0)
  await expect(page.getByText('Retry email')).toHaveCount(0)
  await expect(revoke).toHaveCount(0)
})
