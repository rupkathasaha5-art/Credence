import { test, expect } from '@playwright/test'

test('offline reconciliation persists by account and event and resumes after interruption', async ({
  page,
  context,
}) => {
  let operator = 'crew'
  let revoked = false
  const attempts: string[] = []
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: {
        user: { id: operator, name: 'Staff member', role: 'staff', email: 'staff@example.org' },
      },
    }),
  )
  await page.route('**/api/check-in/*', (route) => {
    if (revoked)
      return route.fulfill({ status: 404, json: { message: 'Desk no longer available.' } })
    if (route.request().method() === 'GET')
      return route.fulfill({
        json: {
          desk: { id: 'sample', name: 'Student workshop', timeZone: 'UTC' },
          recent: [],
          registered: 12,
          notCheckedIn: 12,
          total: 0,
          percent: 0,
        },
      })
    const { code, operatorId } = route.request().postDataJSON()
    expect(operatorId).toBe('crew')
    attempts.push(code.slice(-4))
    if (attempts.length === 2) return route.abort()
    const status = ['', 'accepted', '', 'used', 'invalid', 'wrong-event'][attempts.length]
    return route.fulfill({ json: { status, at: '2026-04-28T05:12:00Z' } })
  })
  await page.goto('/check-in/sample')
  const toggle = page.getByRole('switch', { name: 'Offline check-in' })
  await expect(toggle).toBeEnabled()
  await expect(toggle).not.toBeChecked()
  const scan = async (value: string) => {
    await page.getByLabel('Ticket code', { exact: true }).fill(value)
    await page.locator('.desk form button').click()
  }
  const code = (suffix: string) => 'CR-' + 'A'.repeat(20) + suffix
  const result = page.locator('#scan-result')
  await context.setOffline(true)
  await expect(page.getByText('● Offline')).toBeVisible()
  await scan(code('1111'))
  await expect(result).toContainText('Offline check-in is off')
  await toggle.click()
  await expect(toggle).toBeChecked()
  await scan('bad')
  await expect(result).toContainText('Invalid ticket format')
  await scan(code('1111'))
  await expect(result).toContainText('Queued locally')
  await scan(code('1111').toLowerCase())
  await expect(result).toContainText('Already queued')
  for (const ending of ['2222', '3333', '4444']) {
    await scan(code(ending))
    await expect(page.locator('.reconciliation')).toContainText(ending)
  }
  await expect(page.getByText(/4 pending/)).toBeVisible()
  await expect(page.locator('.mini-stat')).toContainText('0% attendance')
  expect(attempts).toEqual([])
  await context.setOffline(false)
  await page.goto('/check-in/other')
  await expect(toggle).toBeEnabled()
  await expect(toggle).not.toBeChecked()
  await expect(page.getByText(/0 pending/)).toBeVisible()
  operator = 'another'
  await page.goto('/check-in/sample')
  await expect(toggle).toBeEnabled()
  await expect(page.getByText(/0 pending/)).toBeVisible()
  operator = 'crew'
  await page.reload()
  await expect(page.getByText(/4 pending/)).toBeVisible()
  const sync = page.getByRole('button', { name: 'Sync pending' })
  await sync.click()
  await expect(page.getByText(/Sync paused/)).toBeVisible()
  await expect(page.getByText(/3 pending/)).toBeVisible()
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible()
  await page.reload()
  await sync.click()
  await expect(page.getByText(/Needs review · Already checked in/)).toBeVisible()
  await expect(page.getByText('Rejected · Invalid ticket')).toBeVisible()
  await expect(page.getByText('Rejected · Wrong event')).toBeVisible()
  expect(attempts).toEqual(['1111', '2222', '2222', '3333', '4444'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  )
  await page.getByRole('button', { name: 'Clear results' }).click()
  await expect(page.getByText('Reconcile scans')).toHaveCount(0)
  await context.setOffline(true)
  await scan(code('5555'))
  await expect(page.getByText(/1 pending/)).toBeVisible()
  revoked = true
  await context.setOffline(false)
  await expect(page.getByText(/Needs review · Desk unavailable/)).toBeVisible()
  await expect(sync).toBeDisabled()
  await expect(page.locator('#ticketCode')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/1 pending/)).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Discard pending' }).click()
  await expect(page.getByText('Reconcile scans')).toHaveCount(0)
})
