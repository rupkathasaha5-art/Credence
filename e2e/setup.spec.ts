import { expect, test } from '@playwright/test'

test('the built client and isolated API are ready', async ({ page, request }) => {
  const health = await request.get('/api/health')
  expect(health.ok()).toBe(true)
  expect(await health.json()).toEqual({ status: 'ready' })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Find your next campus event.' })).toBeVisible()
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Good to see you.' })).toBeVisible()
})
