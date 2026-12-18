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
  test('public certificate verification matches the local reference', async ({ page, context }) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    await reference
      .locator('[data-screen=verify]')
      .first()
      .evaluate((button: HTMLButtonElement) => button.click())
    const code = 'CR-CERT-' + 'B'.repeat(32)
    await page.route('**/api/verify/' + code, (r) =>
      r.fulfill({
        json: {
          status: 'valid',
          title: 'Certificate of Participation',
          recipient: 'Aarav Sharma',
          event: {
            name: 'Spring Tech Summit 2026',
            venue: 'Main Auditorium',
            startAt: '2026-04-28T10:00:00Z',
            timeZone: 'UTC',
          },
          issuedAt: '2026-04-29T10:00:00Z',
        },
      }),
    )
    await page.goto('/verify/' + code)
    await expect(page.locator('.verify-seal')).toBeVisible()
    for (const tab of [reference, page])
      await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
    for (const selector of [
      '.eyebrow',
      'h1',
      '.card.lift',
      '#certCode',
      '.btn.small',
      '.verify-seal',
      '.status',
      'h2',
    ]) {
      const target = '.screen.active ' + selector
      expect
        .soft(await appearance(page.locator(target).first()), target)
        .toEqual(await appearance(reference.locator(target).first()))
    }
  })
  test('dashboard and management match the local design reference', async ({ page, context }) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    const event = {
      id: 'sample',
      name: 'Spring Tech Summit 2026',
      type: 'Conference',
      status: 'published',
      startAt: '2026-04-28T09:30:00Z',
      timeZone: 'UTC',
      venue: 'IIT (ISM) Dhanbad',
      audience: ['student'],
      capacity: 500,
      registered: 386,
      student: 300,
      external: 86,
      checkedIn: 284,
      notCheckedIn: 102,
      issued: 0,
      eligible: 0,
      feedback: 0,
      staff: 2,
      attendance: 73.6,
      remaining: 114,
      filled: 77.2,
      upcoming: true,
    }
    const report = {
      events: [
        event,
        { ...event, id: 'b', name: 'Designing for everyone' },
        { ...event, id: 'c', name: 'AI & Society: Open Forum', status: 'draft' },
      ],
      totals: { ...event, active: 2, upcoming: 3 },
      activity: [],
      series: [{ bucket: 1, registered: 4, checkedIn: 2 }],
    }
    await page.route('**/api/auth/me', (r) =>
      r.fulfill({ json: { user: { name: 'Rupkatha', role: 'organizer' } } }),
    )
    await page.route('**/api/dashboard', (r) => r.fulfill({ json: report }))
    await page.route('**/api/events/sample', (r) => r.fulfill({ json: { event } }))
    await page.route('**/api/events/sample/report', (r) => r.fulfill({ json: report }))
    await page.route('**/api/events/sample/waitlist', (r) => r.fulfill({ json: { entries: [] } }))
    await page.route('**/api/events/sample/staff', (r) => r.fulfill({ json: { staff: [] } }))
    async function compare(selectors: string[]) {
      await expect(page.locator('.chart')).toBeVisible()
      for (const tab of [page, reference])
        await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
      for (const selector of selectors) {
        const target = '.screen.active ' + selector
        expect
          .soft(await appearance(page.locator(target).first()), target)
          .toEqual(await appearance(reference.locator(target).first()))
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        page.viewportSize()?.width,
      )
    }
    await page.goto('/dashboard')
    await compare([
      '.stats',
      '.stat',
      '.stat .label',
      '.stat .value',
      '.event-row',
      '.chart',
      '.event-art',
    ])
    await reference
      .locator('[data-screen=event-admin]')
      .first()
      .evaluate((button: HTMLButtonElement) => button.click())
    await page.goto('/manage/sample')
    await compare(['.tabs', '.tabs button', '.stats', '.stat', '.chart'])
    await page.route('**/api/events/sample/recap', (r) =>
      r.fulfill({
        json: {
          figures: { ...event, feedback: 129 },
          revision: 1,
          analyzed: 129,
          narrative: 'Great workshops.',
          themes: [
            {
              title: 'Practical sessions were the highlight',
              evidence: [{ id: 'F018', text: 'Hands-on practice helped.' }],
            },
            {
              title: 'Attendees wanted more time for Q&A',
              evidence: [{ id: 'F002', text: 'More questions please.' }],
            },
            {
              title: 'Venue was easy to find',
              evidence: [{ id: 'F005', text: 'Great directions.' }],
            },
          ],
        },
      }),
    )
    await reference.locator('[data-tab=feedback]').click()
    await page.getByRole('button', { name: 'Feedback & recap' }).click()
    await expect(page.getByLabel('Editable summary')).toBeVisible()
    for (const selector of ['h3', '.activity-icon', 'textarea']) {
      expect
        .soft(await appearance(page.locator('.feedback-panel ' + selector).first()), selector)
        .toEqual(await appearance(reference.locator('#tab-feedback ' + selector).first()))
    }
    await page.getByText('Practical sessions were the highlight').click()
    await expect(page.getByText(/Hands-on practice helped/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()?.width,
    )
  })
  test('check-in desk matches the local design reference', async ({ page, context }) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    await reference
      .locator('[data-screen=checkin]')
      .first()
      .evaluate((button: HTMLButtonElement) => button.click())
    await page.route('**/api/auth/me', (r) =>
      r.fulfill({
        json: {
          user: { role: 'staff', id: 'crew', name: 'Desk Member', email: 'crew@example.org' },
        },
      }),
    )
    await page.route('**/api/check-in/sample', (r) =>
      r.fulfill({
        json: {
          desk: { id: 'sample', name: 'Spring Tech Summit 2026', timeZone: 'Asia/Kolkata' },
          total: 284,
          registered: 386,
          notCheckedIn: 102,
          percent: 73.6,
          recent: [
            { name: 'Maya Iyer', id: 'arrival', at: '2026-04-28T05:12:00Z', ending: '2842' },
          ],
        },
      }),
    )
    await page.goto('/check-in/sample')
    await expect(page.locator('.scanner')).toBeVisible()
    for (const tab of [reference, page])
      await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
    for (const selector of [
      '.headrow h1',
      '.layout-two',
      '.scanner',
      '.scan-box',
      '.scanner-label',
      '.center .btn',
      '#ticketCode',
      '.btn.wide',
      '.layout-even',
      '.mini-stat',
    ]) {
      const target = '.screen.active ' + selector
      expect
        .soft(await appearance(page.locator(target).first()), target)
        .toEqual(await appearance(reference.locator(target).first()))
    }
  })
  test('public event and registration match the local reference', async ({ page, context }) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    await reference
      .locator('[data-screen=public-event]')
      .first()
      .evaluate((button: HTMLButtonElement) => button.click())
    const sample = reference.locator('#screen-public-event')
    const event = {
      slug: 'preview',
      name: await sample.locator('h1').innerText(),
      description: (await sample.locator('article .sub').allInnerTexts()).join('\n\n'),
      venue: 'IIT (ISM) Dhanbad',
      type: 'Conference',
      availability: 'open',
      audience: ['student', 'external'],
      startAt: '2026-04-28T09:30:00Z',
      timeZone: 'UTC',
    }
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({ json: { user: { role: 'organizer', name: 'Organizer', id: 'owner' } } }),
    )
    await page.route('**/api/public/events/preview', (route) => route.fulfill({ json: { event } }))
    await page.goto('/events/preview')
    await expect(page.getByLabel('Full name')).toBeVisible()
    for (const tab of [page, reference])
      await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
    for (const selector of [
      '.banner',
      '.banner h1',
      '.banner .sub',
      '.chips',
      'aside.card',
      '.form-grid',
      'input[type=email]',
      'select',
      '.btn.wide',
    ]) {
      expect
        .soft(await appearance(page.locator('.public-layout ' + selector)), selector)
        .toEqual(await appearance(sample.locator(selector)))
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()?.width,
    )
  })
  test('ticket matches the local reference after retrying email', async ({ page, context }) => {
    const reference = await context.newPage()
    await reference.goto(pathToFileURL(source).href)
    await reference
      .locator('[data-screen=ticket]')
      .first()
      .evaluate((button: HTMLButtonElement) => button.click())
    const slug = 'sample'
    const event = {
      slug,
      description: 'A student conference.',
      name: 'Spring Tech Summit 2026',
      venue: 'IIT (ISM) Dhanbad · Main Auditorium',
      availability: 'open',
      audience: ['student'],
      startAt: '2026-04-28T09:00:00Z',
      timeZone: 'UTC',
    }
    const receipt = {
      ...event,
      eventName: event.name,
      status: 'confirmed',
      code: 'CR-2841',
      name: 'Aarav Sharma',
      type: 'student',
      email: 'aarav@email.com',
      date: 'Tuesday, April 28',
      time: '9:00 AM',
      statusKey: 'private',
      qr: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    }
    await page.route('**/api/public/events/sample', (r) => r.fulfill({ json: { event } }))
    await page.route('**/registrations', (r) =>
      r.fulfill({ json: { ...receipt, delivery: 'failed' } }),
    )
    await page.route('**/registrations/retry', (r) =>
      r.fulfill({ json: { ...receipt, delivery: 'sent' } }),
    )
    await page.goto('/events/sample')
    await page.getByLabel('Full name').fill(receipt.name)
    await page.getByLabel('Email address').fill(receipt.email)
    await page.getByRole('button', { name: /Register for free/ }).click()
    await page.getByText('Retry email').click()
    await expect(page.getByText(/Sent to aarav/)).toBeVisible()
    for (const tab of [page, reference]) {
      await tab.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
      await tab.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    }
    for (const selector of [
      '.headrow h1',
      '.ticket-card',
      '.ticket-top',
      '.ticket-body',
      '.ticket-body .layout-even',
      '.ticket-card .secondary',
    ]) {
      const target = '.screen.active ' + selector
      expect
        .soft(await appearance(page.locator(target)), target)
        .toEqual(await appearance(reference.locator(target)))
    }
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.ticket-card')).toBeVisible()
    await expect(page.locator('.ticket-footer button')).toBeHidden()
  })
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
      '.screen.active .btn.wide',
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
