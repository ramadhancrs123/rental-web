import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"

const read = (path) => readFile(new URL(path, import.meta.url), "utf8")

test("customer signup only creates a phone-password Auth identity", async () => {
  const source = await read("../../app/(site)/akun/account-form.tsx")

  assert.match(source, /supabase\.auth\.signUp\(\{ phone: authPhone, password/)
  assert.match(source, /full_name: name\.trim\(\)/)
  assert.doesNotMatch(source, /api\/customer-account\/register-profile/)
  assert.doesNotMatch(source, /api\/customer-account\/link-booking/)
  assert.doesNotMatch(source, /signInWithOtp|verifyOtp/)
})

test("dashboard falls back to the Auth profile if the rental read model fails", async () => {
  const source = await read("../../app/(site)/akun/dashboard/page.tsx")

  assert.match(source, /supabase\.auth\.getUser\(\)/)
  assert.match(source, /readModelUnavailable = true/)
  assert.match(source, /status: "unlinked"/)
  assert.match(source, /account: \{ name: accountName, phone: accountPhone \}/)
})

test("legacy transaction linking is presented as optional in Activity", async () => {
  const source = await read("../../components/customer-account/workspace.tsx")

  assert.match(source, /OPSIONAL · BUKAN SYARAT AKUN/)
  assert.match(source, /profile\.linking\?\.existing_profile_found/)
  assert.match(source, /Akun tetap dapat digunakan tanpa langkah ini/)
})

test("dashboard hero keeps explanatory content behind an accessible info dialog", async () => {
  const source = await read("../../components/customer-account/workspace.tsx")
  const styles = await read("../../app/globals.css")
  const heroStart = source.indexOf('<section className="account-welcome-banner"')
  const heroEnd = source.indexOf("</section>", heroStart)
  assert.ok(heroStart >= 0 && heroEnd > heroStart)

  const hero = source.slice(heroStart, heroEnd)
  assert.match(hero, /className="account-banner-info"/)
  assert.doesNotMatch(hero, /<Link\b/)
  assert.doesNotMatch(hero, /Jelajahi katalog|Akses katalog/)

  assert.match(source, /role="dialog"/)
  assert.match(source, /aria-modal="true"/)
  assert.match(source, /event\.key === "Escape"/)
  assert.match(source, /event\.key !== "Tab"/)
  assert.match(styles, /account-dialog-panel-in/)
  assert.match(styles, /account-dialog-sheet-in/)
})
