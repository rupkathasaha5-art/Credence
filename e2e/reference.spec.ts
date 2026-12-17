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
      x,
      y,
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
