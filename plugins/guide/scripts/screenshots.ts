/**
 * Captures the screens the built-in chapters show from a running `demo/` app and saves them as
 * optimized webp in `assets/`. Then run `bun run build:assets` (the `screenshots` script does both).
 *
 *   cd demo && bun run seed && bun run dev        # in one terminal
 *   cd plugins/guide && bun run screenshots       # in another
 *
 * GUIDE_DEMO_URL (default http://localhost:3000), GUIDE_DEMO_EMAIL and GUIDE_DEMO_PASSWORD
 * (default: the demo seed's user) point it elsewhere. Uses the Chromium Playwright has installed
 * (`npx playwright install chromium`), or the browser at GUIDE_CHROMIUM_PATH.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { chromium, type Locator, type Page } from 'playwright-core'
import sharp from 'sharp'

import type { FigureId } from '../src/types'

const baseURL = (process.env.GUIDE_DEMO_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const email = process.env.GUIDE_DEMO_EMAIL ?? 'demo@example.com'
const password = process.env.GUIDE_DEMO_PASSWORD ?? 'demopassword123'
const out = join(import.meta.dir, '..', 'assets')
const WIDTH = 1440
const MAX_WIDTH = 1600

mkdirSync(out, { recursive: true })

const save = async (id: FigureId, png: Buffer) => {
  const webp = await sharp(png).resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: 74, effort: 6 }).toBuffer()
  writeFileSync(join(out, `${id}.webp`), webp)
  console.log(`  ${id}.webp  ${(webp.length / 1024).toFixed(0)} kB`)
}

/** Waits for Payload's views to settle: no spinners, fonts loaded. */
const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle')
  // the Next.js dev overlay's badge is not part of the admin
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
}

const go = async (page: Page, path: string) => {
  await page.goto(`${baseURL}${path}`)
  await settle(page)
}

/** An element with some room around it, clipped to the page. */
const around = async (page: Page, locator: Locator, padding = 24) => {
  await locator.scrollIntoViewIfNeeded()
  await settle(page)
  const box = await locator.boundingBox()
  if (!box) throw new Error(`screenshots: ${locator} has no box`)
  const x = Math.max(0, box.x - padding)
  const y = Math.max(0, box.y - padding)
  return page.screenshot({
    clip: { x, y, width: Math.min(WIDTH - x, box.width + padding * 2), height: box.height + padding * 2 }
  })
}

const browser = await chromium.launch(process.env.GUIDE_CHROMIUM_PATH ? { executablePath: process.env.GUIDE_CHROMIUM_PATH } : {})
try {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' })
  const page = await context.newPage()

  const login = await page.request.post(`${baseURL}/api/users/login`, { data: { email, password } })
  if (!login.ok()) throw new Error(`screenshots: login as ${email} failed (${login.status()}). Is the demo seeded and running at ${baseURL}?`)

  // a page with a slug and several blocks reads better than the home page
  // every locale, so the lookup doesn't depend on the admin locale the user last picked
  const found = await page.request.get(`${baseURL}/api/pages?limit=100&depth=0&locale=all`)
  if (!found.ok()) throw new Error(`screenshots: listing pages failed (${found.status()}): ${await found.text()}`)
  const docs = ((await found.json()) as { docs: { id: string | number; slug?: string | Record<string, string> }[] }).docs
  const pageId = docs.find(({ slug }) => (typeof slug === 'string' ? slug : Object.values(slug ?? {})).includes('about'))?.id
  if (pageId === undefined) throw new Error('screenshots: the demo has no "about" page; run `bun run seed` in demo/')

  console.log(`capturing from ${baseURL}`)

  await go(page, '/admin')
  // the dashboard shot shows the menu, so open it when it is closed
  if (!(await page.locator('.nav--nav-open').count())) {
    await page.locator('.nav-toggler').first().click()
    await settle(page)
  }
  await save('dashboard', await page.screenshot())

  await go(page, '/admin/collections/pages')
  await save('list-view', await page.screenshot())

  await go(page, `/admin/collections/pages/${pageId}`)
  const blocks = page.locator('.blocks-field').first()
  await blocks.scrollIntoViewIfNeeded()
  await settle(page)
  await save('edit-blocks', await page.screenshot())

  await page.evaluate(() => window.scrollTo(0, 0))
  await settle(page)
  const controls = await page.locator('.doc-controls').first().boundingBox()
  if (!controls) throw new Error('screenshots: no .doc-controls on the edit screen')
  await save('publish', await page.screenshot({ clip: { x: WIDTH / 2, y: 0, width: WIDTH / 2, height: controls.y + controls.height + 16 } }))

  const localizer = page.locator('.localizer').first()
  await localizer.locator('button').first().click()
  await page.waitForTimeout(400)
  const header = await page.locator('.app-header').first().boundingBox()
  await save('locale-switcher', await page.screenshot({ clip: { x: WIDTH - 560, y: 0, width: 560, height: Math.max(260, (header?.height ?? 60) + 200) } }))
  await page.keyboard.press('Escape')

  await save('seo', await around(page, page.locator('#field-meta, .field-type.group-field:has(#field-meta__title)').first()))

  await go(page, '/admin/translations')
  await save('translations', await page.screenshot())

  await go(page, '/admin/collections/media')
  await save('media', await page.screenshot())
} finally {
  await browser.close()
}
