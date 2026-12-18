import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('home navigation and event discovery', async ({ page, request, baseURL, isMobile }, info) => {
  const name = 'Campus studio ' + randomUUID().slice(0, 8)
  const headers = { Origin: baseURL! }
  const registration = await request.post('/api/auth/register', {
    headers,
    data: { name: 'Campus Society', email: randomUUID() + '@example.org', password: randomUUID() },
  })
  expect(registration.status()).toBe(201)
  const created = await request.post('/api/events', {
    headers,
    data: {
      name,
      venue: 'Lavender Auditorium',
      description: 'A hands-on introduction to printmaking.',
      type: 'Workshop',
      timeZone: 'Asia/Kolkata',
      audience: ['student', 'external'],
      capacity: 50,
      startAt: new Date(Date.now() + 86400000).toISOString(),
    },
  })
  const { event } = await created.json()
  const published = await request.post('/api/events/' + event.id + '/publish', {
    headers,
    data: { revision: 0 },
  })
  expect(published.ok()).toBe(true)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  )
  await page.screenshot({
    path: info.outputPath('home.png'),
    fullPage: true,
    scale: 'css',
    animations: 'disabled',
  })
  await page.getByRole('link', { name: /Create event/ }).click()
  await expect(page).toHaveURL(/\/register$/)
  await page.goto('/')
  if (isMobile) {
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('button', { name: 'Explore events' }).click()
  } else await page.getByRole('link', { name: /Explore events/ }).click()
  await expect(page).toHaveURL(/\/events$/)
  const search = page.getByLabel('Event or venue')
  await search.fill('missing-' + name)
  await expect(page.getByText(/No events found/)).toBeVisible()
  await expect(search).toBeFocused()
  await search.clear()
  await expect(page).toHaveURL(/\/events$/)
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible()
  await search.fill(name)
  await page.getByLabel('Event type').selectOption('Seminar')
  await expect(page.getByText(/No events found/)).toBeVisible()
  await page.getByLabel('Event type').selectOption('Workshop')
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible()
  await search.clear()
  await expect(page).toHaveURL(/\/events\?type=Workshop$/)
  await search.fill(name)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
  await expect(page.getByRole('button',{name:'Register for free →'})).toBeVisible()
  await page.goBack()
  await expect(page.getByLabel('Event or venue')).toHaveValue(name)
  await page.getByRole('link', { name: 'Clear' }).click()
  await expect(page).toHaveURL(/\/events$/)
})

test('directory retries a failure and shows an empty state', async ({ page }) => {
  await page.route('**/api/public/events', (route) =>
    route.fulfill({ json: { events: [], hasNext: false } }),
  )
  await page.route('**/api/public/events', (route) => route.abort(), { times: 1 })
  await page.goto('/events')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('No events have been published yet.')).toBeVisible()
})

test('new organizers arrive in the builder after choosing Create event', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Create event/ }).click()
  await page.getByLabel('Full name').fill('Club Organizer')
  await page.getByLabel('Email address').fill(randomUUID() + '@example.org')
  await page.getByLabel('Password', { exact: true }).fill(randomUUID())
  await page.getByRole('button', { name: /Create an account/ }).click()
  await expect(page).toHaveURL(/\/events\/new$/)
  await expect(page.getByLabel('Event name')).toBeVisible()
})
