#!/usr/bin/env node
// Accessibility and visibility check of the real pages in Chromium with axe-core (includes colour contrast,
// which jsdom cannot compute). Usage: bun run a11y   (dev servers must be running: bun run dev from the repo root)
// BASE_URL overrides http://localhost:5173. Exits 1 on any serious or critical violation.
// Flags: --json  print one machine-readable summary on stdout (human report goes to stderr).
// Each page is scanned plain, in edit mode, and in edit mode with a field selected (Details > Inspector open).
import { AxeBuilder } from "@axe-core/playwright"
import { existsSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { chromium } from "playwright-core"

const BASE = process.env.BASE_URL ?? "http://localhost:5173"
const PAGES = [
  ["/show-case-form/tanstack", "TanStack show-case"],
  ["/show-case-form/rjsf", "RJSF show-case"],
  ["/show-case-form/jsonforms", "JSON Forms show-case"],
  ["/widgets/input", "Widget page"],
  ["/widgets/switch", "Widget page (switch)"],
  ["/f/registration/acme", "Registration (acme)"],
  ["/f/address/acme", "Address (acme)"],
  ["/stepper/side", "Stepper side"],
  ["/stepper/top", "Stepper top"],
  ["/f/nasty/acme", "Nasty (acme)"],
]
const JSON_OUT = process.argv.includes("--json")
const log = (...a) => (JSON_OUT ? console.error(...a) : console.log(...a))
const report = []

function chromePath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH
  const root = join(homedir(), ".cache", "ms-playwright")
  if (!existsSync(root)) return undefined
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))
  for (const d of dirs) { const p = join(root, d, "chrome-linux64", "chrome"); if (existsSync(p)) return p }
}

const browser = await chromium.launch({ executablePath: chromePath() })
// axe-core/playwright needs a page created from an explicit context
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
const page = await context.newPage()
let blocking = 0

async function scan(label) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "best-practice"]).analyze()
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical")
  blocking += bad.length
  report.push({
    page: label, blocking: bad.length, issueTypes: violations.length,
    violations: violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")) })),
  })
  log(`\n${bad.length ? "FAIL" : "ok  "} ${label}: ${violations.length} issue types (${bad.length} serious/critical)`)
  for (const v of violations) {
    log(`  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} element${v.nodes.length > 1 ? "s" : ""})`)
    for (const n of v.nodes.slice(0, 3)) log(`      ${n.target.join(" ")}  ${(n.any[0]?.message ?? n.failureSummary ?? "").split("\n")[0]}`)
  }
}

for (const [path, name] of PAGES) {
  log(`... ${path}`)
  await page.goto(BASE + path)
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {}) // HMR sockets can keep it busy
  await page.waitForTimeout(600)
  await scan(`${name} ${path}`)
  const edit = page.getByRole("button", { name: /^edit mode$/i })
  if (await edit.count()) {
    await edit.click(); await page.waitForTimeout(500)
    await scan(`${name} ${path} (edit mode)`)
    // Select the first field through its keyboard-reachable Edit button, as a keyboard user would.
    const pill = page.locator('[data-field-box] button[aria-label^="Edit "]').first()
    await pill.waitFor({ state: "attached", timeout: 4000 }).catch(() => {})
    if (await pill.count()) {
      await pill.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(500)
      await scan(`${name} ${path} (edit mode, field selected)`)
    } else log(`  (no field to select on ${path})`)
  }
}
await browser.close()
const summary = { base: BASE, blocking, ok: blocking === 0, pages: report }
if (JSON_OUT) console.log(JSON.stringify(summary, null, 2))
else console.log(`\n${blocking ? `${blocking} serious/critical violation type(s)` : "No serious or critical violations"}`)
process.exit(blocking ? 1 : 0)
