import { expect, test, type Locator } from '@playwright/test'

test('sidebar preference survives reload and mobile navigation', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 820, height: 1024 })
  await page.goto('/events')
  const sidebar = page.locator('#sidebar')
  const collapse = page.getByRole('button', { name: 'Collapse sidebar' })
  const expand = page.getByRole('button', { name: 'Expand sidebar' })
  await expect(sidebar).toBeVisible()
  await expect(collapse).toHaveCSS('background-color', 'rgb(255, 112, 91)')
  await expect(collapse.locator('svg')).toHaveCSS('width', '26px')
  await collapse.press('Enter')
  await expect(sidebar).toBeHidden()
  await expect(expand).toBeFocused()
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect
    .poll(() => page.locator('main').evaluate((main) => main.clientWidth))
    .toBe(page.viewportSize()!.width)
  await page.reload()
  await expect(expand).toBeVisible()
  await page.setViewportSize({ width: 390, height: 840 })
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('navigation').getByRole('button', { name: 'Home' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.setViewportSize({ width: 900, height: 840 })
  await expand.click()
  await expect(sidebar).toBeVisible()
  await expect(collapse).toHaveAttribute('aria-expanded', 'true')
  await page.reload()
  await expect(collapse).toBeVisible()
})

async function visibleFocus(control: Locator) {
  await expect(control).toBeFocused()
  await expect(control).toHaveCSS('outline-style', 'solid')
  await expect(control).toHaveCSS('outline-width', '3px')
}

test('keyboard users can register with visible focus and recover from a failed submission', async ({
  page,
}) => {
  let release!: () => void
  const ready = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/public/events/keyboard', async (route) => {
    await ready
    await route.fulfill({
      json: {
        event: {
          slug: 'keyboard',
          name: 'Design workshop',
          venue: 'Hall',
          type: 'Workshop',
          description: 'Learn together.',
          availability: 'open',
          audience: ['student', 'external'],
          startAt: '2030-04-28T09:30:00Z',
          timeZone: 'UTC',
        },
      },
    })
  })
  await page.route('**/registrations', (route) =>
    route.fulfill({ status: 409, json: { message: 'Already registered.' } }),
  )
  await page.goto('/events/keyboard')
  await expect(page.getByText('Loading event details…')).toBeVisible()
  release()
  const name = page.getByLabel('Full name')
  await name.focus()
  await page.keyboard.type('Taylor')
  await page.keyboard.press('Tab')
  await visibleFocus(page.getByLabel('Email address'))
  await page.keyboard.type('taylor@example.org')
  await page.keyboard.press('Tab')
  await visibleFocus(page.getByRole('combobox'))
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Tab')
  await visibleFocus(page.getByLabel('College / organization'))
  await page.keyboard.press('Tab')
  const submit = page.getByRole('button', { name: /Register for free/ })
  await visibleFocus(submit)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Already registered')
  await expect(name).toHaveValue('Taylor')
  await expect(submit).toBeEnabled()
})

test('sign-in text and controls remain legible with increased contrast', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' })
  await page.goto('/login')
  await expect(page.locator('.account .sub')).toBeVisible()
  for (const selector of ['.sub', '.fine', '.btn.compact', '.btn.wide', 'input[type=email]']) {
    const ratio = await page
      .locator('.account ' + selector)
      .first()
      .evaluate((element) => {
        function luminance(rgb: string) {
          const [r, g, b] = rgb
            .match(/\d+/g)!
            .slice(0, 3)
            .map((channel) => {
              const c = Number(channel) / 255
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
            })
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
        }
        const style = getComputedStyle(element)
        let bg = element
        while (bg.parentElement && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)')
          bg = bg.parentElement
        const a = luminance(style.color)
        const b = luminance(getComputedStyle(bg).backgroundColor)
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      })
    expect(ratio, selector).toBeGreaterThanOrEqual(4.5)
  }
})
