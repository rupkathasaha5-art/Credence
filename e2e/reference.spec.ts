import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type Locator } from '@playwright/test'

const source =
  process.env.CREDENCE_REFERENCE ?? join(homedir(), 'Downloads', 'credence-prototype.html')

async function appearance(target: Locator) {
  return target.evaluate((element) => {
    const style = getComputedStyle(element)
    const { x, y, width, height } = element.getBoundingClientRect()
    return {
      // Mobile browsers scroll to a focused field. Compare positions in the document.
      x: x + window.scrollX,
      y: y + window.scrollY,
      width,
      height,
      font: style.font,
      color: style.color,
      background: style.background,
      shadow: style.boxShadow,
      radius: style.borderRadius,
      padding: style.padding,
    }
  })
}

if (existsSync(source)) {
  test('event builder matches the local design reference', async ({ page, context }, info) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    await reference
      .locator('[data-screen=event-form]')
      .evaluate((button: HTMLButtonElement) => button.click())
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        json: {
          user: { name: 'Test Owner', role: 'organizer', email: 'owner@example.org', id: 'owner' },
        },
      }),
    )
    await page.goto('/events/new')
    await expect(page.locator('.event-preview')).toBeVisible()
    for (const tab of [reference, page]) {
      await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
    }
    const inputs = '.screen.active .form-grid input, .screen.active .form-grid textarea'
    const examples = await reference.locator(inputs).all()
    for (const [index, input] of examples.entries()) {
      await page
        .locator(inputs)
        .nth(index)
        .fill(await input.inputValue())
    }
    await page.locator('textarea').blur()
    for (const tab of [reference, page]) {
      await tab.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'instant' })
        document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'instant' })
      })
    }
    for (const target of [
      '.headrow .eyebrow',
      '.headrow h1',
      '.layout-two',
      '.card.lift',
      '.section-head',
      '.steps',
      '.form-grid',
      '#eventName',
      'select',
      'input[type=date]',
      'input[type=time]',
      'textarea',
      '.form-actions',
      '.form-actions .secondary',
      'aside.card',
      '.event-art',
      '#previewName',
    ]) {
      const selector = '.screen.active ' + target
      expect
        .soft(await appearance(page.locator(selector)), selector)
        .toEqual(await appearance(reference.locator(selector)))
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()?.width,
    )
    await page.screenshot({
      path: info.outputPath('event-builder.png'),
      fullPage: true,
      scale: 'css',
    })
    await reference.close()
  })

  test('sign-in matches the local design reference', async ({ page, context }, info) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    await reference
      .locator('[data-screen=login]')
      .evaluate((button: HTMLButtonElement) => button.click())
    await page.goto('/login')
    await expect(page.locator('.account')).toBeVisible()
    for (const tab of [reference, page]) {
      await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
    }
    for (const selector of [
      '.main',
      '.sidebar',
      '.topbar',
      '.screen.active .brand',
      '.screen.active .card',
      '.screen.active .eyebrow',
      '.screen.active h1',
      '.screen.active .sub',
      '.screen.active input[type=email]',
      '.screen.active input[type=password]',
      '.screen.active .btn',
      '.screen.active .divider',
    ]) {
      const expected = await appearance(reference.locator(selector))
      expect.soft(await appearance(page.locator(selector)), selector).toEqual(expected)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()?.width,
    )
    await page.screenshot({ path: info.outputPath('sign-in.png'), fullPage: true })
    await reference.close()
  })
}
