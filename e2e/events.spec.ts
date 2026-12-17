import { randomUUID } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'

async function signUp(page: Page) {
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Event Owner')
  await page.getByLabel('Email address').fill(randomUUID() + '@example.org')
  await page.getByLabel('Password', { exact: true }).fill(randomUUID())
  await page.getByRole('button', { name: 'Create an account →' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

async function fillDetails(page: Page) {
  await page.getByRole('link', { name: 'Create event' }).click()
  await page.getByLabel('Event name').fill('Designing for everyone')
  await page.getByLabel('Event type').selectOption('Workshop')
  await page.getByLabel('Capacity').fill('25')
  await page.getByLabel('Date', { exact: true }).fill('2032-04-24')
  await page.getByLabel('Start time').fill('10:30')
  await page.getByLabel('Venue').fill('Main auditorium')
  await page.getByLabel('About this event').fill('Design together in small groups.')
  await expect(page.getByLabel('Live preview')).toContainText('Designing for everyone')
  await expect(page.getByLabel('Live preview')).toContainText('Main auditorium')
  await expect(page.getByLabel('Live preview')).toContainText('10:30 AM')
}

test('a queued arrival reaches the authorized desk exactly once after reconnecting', async ({
  page,
  context,
}) => {
  await signUp(page)
  await fillDetails(page)
  await page.getByRole('button', { name: /Publish event/ }).click()
  const guest = await context.newPage()
  await guest.goto(await page.locator('.event-link').innerText())
  await guest.getByLabel('Full name').fill('Local Guest')
  await guest.getByLabel('Email address').fill('offline@example.org')
  await guest.getByRole('button', { name: /Register for free/ }).click()
  const code = (await guest.locator('.ticket-top .pill').innerText()).split('#')[1]!
  await guest.close()
  await page.getByRole('link', { name: 'Open check-in desk' }).click()
  const toggle = page.getByRole('switch', { name: 'Offline check-in' })
  await toggle.click()
  await expect(toggle).toBeChecked()
  await context.setOffline(true)
  await page.getByLabel('Ticket code', { exact: true }).fill(code)
  await page.getByRole('button', { name: /Queue ticket/ }).click()
  await expect(page.getByText(/1 pending/)).toBeVisible()
  await expect(page.locator('.mini-stat')).toContainText('0 of 1 registered')
  await context.setOffline(false)
  await page.reload()
  await page.getByRole('button', { name: 'Sync pending' }).click()
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible()
  await expect(page.locator('.mini-stat')).toContainText('1 of 1 registered')
  await page.reload()
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sync pending' })).toHaveCount(0)
  await expect(page.locator('.mini-stat')).toContainText('1 of 1 registered')
})

test('participants register, join the waitlist and see a promotion', async ({ page, browser }) => {
  await signUp(page)
  await fillDetails(page)
  await page.getByLabel('Capacity').fill('1')
  await page.getByRole('switch', { name: 'Waitlist' }).click()
  await page.getByRole('button', { name: /Publish event/ }).click()
  const url = await page.locator('.event-link').innerText()
  const guest = await browser.newPage({ viewport: page.viewportSize() })
  try {
    await guest.goto(url)
    await guest.getByLabel('Full name').fill('Alex Student')
    await guest.getByLabel('Email address').fill('alex@example.org')
    await guest.getByRole('button', { name: /Register for free/ }).click()
    await expect(guest.getByRole('heading', { name: 'Your ticket is ready' })).toBeVisible()
    const code = await guest.locator('.ticket-top .pill').innerText()
    const image = await guest.locator('img.qr').getAttribute('src')
    await expect(guest.locator('.ticket-card')).toContainText('Alex Student')
    await expect(guest.locator('.ticket-card')).toContainText('Email unavailable')
    await expect(guest.locator('img.qr')).toHaveJSProperty('naturalWidth', 330)
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(
      guest.viewportSize()?.width,
    )
    await guest.getByText('View event page').click()
    await guest.getByLabel('Full name').fill('External Guest')
    await guest.getByLabel('Email address').fill('guest@example.org')
    await guest.getByLabel('I’m attending as').selectOption('external')
    await guest.getByRole('button', { name: /Join waitlist/ }).click()
    await expect(guest.getByText('#1', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Edit event' }).click()
    await page.getByLabel('Capacity').fill('2')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText(/guest@example.org/)).toBeVisible()
    await page.getByRole('button', { name: 'Confirm seat' }).click()
    await expect(page.getByText('No one is waiting.')).toBeVisible()
    await guest.getByRole('button', { name: 'Check status' }).click()
    await expect(guest.getByRole('heading', { name: 'Your ticket is ready' })).toBeVisible()
    await expect(guest.locator('.ticket-top .pill')).not.toHaveText(code)
    await expect(guest.locator('.ticket-card')).toContainText('External Guest')
    await page.getByRole('link', { name: 'Open check-in desk' }).click()
    await expect(page.getByText('● Desk open')).toBeVisible()
    await expect(page.locator('video')).toHaveCount(0)
    await page.evaluate(async (src) => {
      const img = new Image()
      img.src = src!
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 640
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(15)
      const track = stream.getVideoTracks()[0]!
      const timer = setInterval(() => {
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, 640, 640)
        ctx.drawImage(img, 155, 155, 330, 330)
        if (track.readyState === 'ended') clearInterval(timer)
      }, 50)
      navigator.mediaDevices.getUserMedia = async () => stream
      Object.defineProperty(window, 'cameraStopped', {
        get: () => track.readyState === 'ended',
      })
    }, image)
    await page.getByRole('button', { name: /Start camera scan/ }).click()
    const result = page.locator('#scan-result')
    await expect(result).toContainText('Checked in')
    await expect(result).toContainText('Alex Student')
    await expect(page.locator('.mini-stat')).toContainText('50% attendance')
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'cameraStopped'))).toBe(true)
    await page.getByLabel('Ticket code', { exact: true }).fill(code.split('#')[1]!)
    await page.getByRole('button', { name: /Validate ticket/ }).click()
    await expect(result).toContainText('Already checked in')
    await expect(page.locator('.activity-item')).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()?.width,
    )
    await page.goto('/dashboard')
    await expect(page.locator('.stat').nth(0).locator('.value')).toHaveText('2')
    await expect(page.locator('.stat').nth(1)).toContainText('50% attendance')
    await expect(page.locator('.chart svg').first()).toBeVisible()
    await page.getByRole('link', { name: 'View reports' }).click()
    await page.getByRole('link', { name: /Designing for everyone/ }).click()
    await expect(page.locator('.stat').nth(1)).toContainText('50% attendance')
    await page.getByRole('button', { name: 'Attendees' }).click()
    await expect(page.getByRole('row')).toHaveCount(3)
    await expect(page.getByRole('row', { name: /Alex Student/ })).toContainText('Awaiting closure')
    await page.getByLabel('Attendance filter').selectOption('out')
    await expect(page.getByRole('row')).toHaveCount(2)
    await expect(page.getByRole('row', { name: /External Guest/ })).toContainText('Not eligible')
    await page.getByLabel('Search attendees').fill('alex')
    await expect(page.getByText('No matching attendees.')).toBeVisible()
    await page.getByLabel('Attendance filter').selectOption('')
    await expect(page.getByRole('row', { name: /Alex Student/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()?.width,
    )
    await page.getByRole('button', { name: 'Feedback & recap' }).click()
    await expect(page.getByText('2 registered · 1 checked in · 50% attendance')).toBeVisible()
    await page.locator('.tabs').getByText('Overview').click()
    await page.getByRole('button', { name: 'Close event' }).click()
    await page.getByRole('button', { name: 'Confirm closure' }).click()
    await expect(page.getByText('● Closed')).toBeVisible()
    await page.getByRole('button', { name: 'Attendees' }).click()
    await expect(page.getByRole('row', { name: /Alex Student/ })).toContainText('Eligible')
    await expect(page.getByRole('row', { name: /External Guest/ })).toContainText('Not eligible')
    await page.locator('.tabs').getByText('Overview').click()
    await page.getByRole('button', { name: 'Manage certificates' }).click()
    await expect(page.locator('.staff-row').filter({ hasText: 'Alex Student' })).toContainText(
      'Ready to issue',
    )
    await expect(page.locator('.staff-row').filter({ hasText: 'External Guest' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Issue certificates' })).toBeDisabled()
  } finally {
    await guest.close()
  }
})

test('owner customizes and previews the certificate before closure', async ({ page }, info) => {
  await signUp(page)
  await fillDetails(page)
  await page.getByRole('button', { name: /Publish event/ }).click()
  await page.getByRole('button', { name: 'Certificate template' }).click()
  await expect(page.getByLabel('Sample certificate PDF')).toBeVisible()
  await page.getByLabel('Certificate title').fill('Certificate of Excellence')
  await page.getByLabel('Issuer', { exact: true }).fill('Design Club')
  await page.getByLabel('Accent').selectOption('coral')
  await page.getByRole('button', { name: 'Save & preview' }).click()
  await expect(page.getByText(/Template saved/)).toBeVisible()
  await expect(page.getByLabel('Sample certificate PDF')).toBeVisible()
  await expect(page.getByRole('button', { name: /Issue certificates/ })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  )
  await page
    .locator('article')
    .filter({ has: page.getByLabel('Certificate title') })
    .first()
    .screenshot({ path: info.outputPath('certificate-editor.png') })
  await page.reload()
  await page.getByRole('button', { name: 'Certificate template' }).click()
  await expect(page.getByLabel('Certificate title')).toHaveValue('Certificate of Excellence')
})
test('staff accept once and lose desk access when removed', async ({ page, browser }) => {
  await signUp(page)
  await fillDetails(page)
  await page.getByRole('button', { name: /Publish event/ }).click()
  await page.getByLabel('Staff email').fill(randomUUID() + '@example.org')
  await page.getByRole('button', { name: 'Create invitation' }).click()
  const link = await page.getByLabel('Private invitation link').inputValue()
  const staff = await browser.newPage()
  try {
    await staff.goto(link)
    await staff.getByLabel('Full name').fill('Desk Staff')
    await staff.getByLabel('Create password').fill(randomUUID())
    await staff.getByRole('button', { name: /Accept invitation/ }).click()
    await staff.getByRole('link', { name: /Designing for everyone/ }).click()
    await expect(staff.getByText('● Desk open')).toBeVisible()
    await staff.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Denied', 'NotAllowedError')
      }
    })
    await staff.getByRole('button', { name: /Start camera scan/ }).click()
    await expect(staff.getByRole('alert')).toContainText('Camera unavailable')
    await staff.getByLabel('Ticket code', { exact: true }).fill('bad')
    await staff.getByRole('button', { name: /Validate ticket/ }).click()
    await expect(staff.locator('#scan-result')).toContainText('Invalid ticket')
    await page.reload()
    await expect(page.getByText('active', { exact: true })).toBeVisible()
    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('No staff assigned yet.')).toBeVisible()
    await staff.reload()
    await expect(staff.getByRole('alert')).toContainText('no longer available')
    await staff.goto(link)
    await expect(staff.getByRole('alert')).toContainText('already been used')
  } finally {
    await staff.close()
  }
})

test('organizer saves, edits, publishes, shares and closes a real event', async ({
  page,
  browser,
}) => {
  await signUp(page)
  await fillDetails(page)
  await page.getByRole('button', { name: /Students/ }).click()
  await page.getByRole('button', { name: /External participants/ }).click()
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByRole('alert')).toContainText('Choose who can register')
  await page.getByRole('button', { name: /Students/ }).click()
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page).toHaveURL(/\/manage\/[a-f0-9]{24}$/)
  await expect(page.getByText('◷ Draft')).toBeVisible()
  await expect(page.getByRole('link', { name: /View public page/ })).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Edit event' }).click()
  await expect(page.getByLabel('Capacity')).toHaveValue('25')
  await expect(page.getByLabel('Start time')).toHaveValue('10:30')
  await expect(page.getByRole('button', { name: /External participants/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await page.getByLabel('Event name').fill('Design for all')
  await page.getByRole('button', { name: /Publish event/ }).click()
  await expect(page.getByText('● Published')).toBeVisible()
  const publicURL = await page.locator('.event-link').innerText()
  const guest = await browser.newPage()
  try {
    await guest.goto(publicURL)
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Design for all')
    await expect(guest.getByText('Main auditorium', { exact: false })).toBeVisible()
    await expect(guest.getByText('Students', { exact: true })).toBeVisible()
    await guest.goto(page.url())
    await expect(guest).toHaveURL(/\/login$/)
    await page.getByRole('link', { name: 'All events →' }).click()
    await page.getByRole('link', { name: /Design for all/ }).click()
    await page.getByRole('button', { name: 'Close event' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Close event' }).click()
    await page.getByRole('button', { name: 'Confirm closure' }).click()
    await expect(page.getByText('● Closed')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit event' })).toHaveCount(0)
    await guest.goto(publicURL)
    await expect(guest.getByRole('heading', { name: 'Event closed' })).toBeVisible()
    await guest.getByLabel('Anonymous feedback').fill('The practical sessions were great.')
    await guest.getByRole('button', { name: 'Send feedback' }).click()
    await expect(guest.getByText('Thank you for your feedback.')).toBeVisible()
    await page.getByRole('button', { name: 'Feedback & recap' }).click()
    await expect(page.getByText(/1 response .* 0 themes/)).toBeVisible()
    await page.getByRole('button', { name: 'Analyze feedback' }).click()
    await expect(page.getByText(/configured AI model/)).toBeVisible()
    await page.getByLabel('Editable summary').fill('Hands-on sessions worked well.')
    await page.getByRole('button', { name: 'Save recap' }).click()
    await expect(page.getByText('Recap saved.')).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Feedback & recap' }).click()
    await expect(page.getByLabel('Editable summary')).toHaveValue('Hands-on sessions worked well.')
  } finally {
    await guest.close()
  }
})

test('cover upload failure leaves a single editable draft and supports retry', async ({ page }) => {
  await signUp(page)
  await fillDetails(page)
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  await page
    .getByLabel('Event cover', { exact: true })
    .setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByAltText('Event cover preview')).toBeVisible()
  await page.getByRole('button', { name: /Publish event/ }).click()
  await expect(page.getByRole('alert')).toContainText('Cloudinary is not configured')
  await page.getByRole('button', { name: 'Remove selection' }).click()
  await page.getByRole('button', { name: /Publish event/ }).click()
  await expect(page.getByText('● Published')).toBeVisible()
  const response = await page.request.get('/api/events')
  const { events } = await response.json()
  expect(events).toHaveLength(1)
  expect(events[0].status).toBe('published')
})

test('a stale draft cannot overwrite newer changes', async ({ page }) => {
  await signUp(page)
  await fillDetails(page)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('button', { name: 'Edit event' }).click()
  await expect(page.getByLabel('Event name')).toHaveValue('Designing for everyone')
  const concurrent = await page.context().newPage()
  await concurrent.goto(page.url())
  await concurrent.getByLabel('Event name').fill('Another version')
  await concurrent.getByRole('button', { name: 'Save draft' }).click()
  await expect(concurrent.getByRole('heading', { level: 1 })).toHaveText('Another version')
  await concurrent.close()
  await page.getByLabel('Event name').fill('Stale version')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByRole('alert')).toContainText('changed')
  await page.getByRole('button', { name: 'View latest version' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Another version')
})
