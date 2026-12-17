import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('organizer signup, session restore, logout and login', async ({ page, context, isMobile }) => {
  const email = randomUUID() + '@example.org'
  const password = randomUUID()
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login$/)
  if (isMobile) {
    const menu = page.getByRole('button', { name: 'Open menu' })
    await menu.click()
    await expect(page.getByRole('navigation')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
  }
  await page.getByRole('link', { name: 'Create an account' }).click()
  await page.getByLabel('Full name').fill('Test Organizer')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('weak')
  const create = page.getByRole('button', { name: 'Create an account →' })
  await create.click()
  await expect(page.getByRole('alert')).toContainText('at least 12')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await create.click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Test')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Test')
  await page.goto('/check-in')
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect((await context.cookies()).find((c) => c.name === 'credence_session')).toBeUndefined()
  await page.getByLabel('Email address').fill(email)
  const field = page.getByLabel('Password', { exact: true })
  await field.fill('wrong')
  const signIn = page.getByRole('button', { name: 'Sign in →' })
  await signIn.click()
  await expect(page.getByRole('alert')).toContainText('Incorrect')
  await field.fill(password)
  await page.getByLabel('Remember me').check()
  await signIn.click()
  await expect(page).toHaveURL(/\/dashboard$/)
  const cookie = (await context.cookies()).find((c) => c.name === 'credence_session')
  expect(cookie?.httpOnly).toBe(true)
  expect(cookie?.expires).toBeGreaterThan(Date.now() / 1000)
  expect(await page.evaluate(() => document.cookie)).not.toContain('credence_session')
})

test('staff navigation is limited to their desk', async ({ page }) => {
  await page.route('**/api/assignments', (route) => route.fulfill({ json: { desks: [] } }))
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { user: { id: 'crew', name: 'Desk Staff', role: 'staff', email: 'crew@example.org' } },
    }),
  )
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/check-in$/)
  await expect(page.getByRole('heading', { name: 'Assigned events' })).toBeVisible()
  await expect(page.getByText('Create event', { exact: true })).toHaveCount(0)
})

test('a failed session check can be retried', async ({ page }) => {
  await page.route('**/api/auth/me', (route) => route.abort(), { times: 1 })
  await page.goto('/login')
  await expect(page.getByRole('alert')).toContainText('connection')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: 'Good to see you.' })).toBeVisible()
})
