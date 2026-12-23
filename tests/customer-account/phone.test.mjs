import test from "node:test"
import assert from "node:assert/strict"
import { normalizeIndonesianPhone, toSupabasePhone } from "../../lib/customer-account/phone.ts"

test("normalizes Indonesian mobile numbers to canonical country code", () => {
  assert.equal(normalizeIndonesianPhone("0812-3456-7890"), "6281234567890")
  assert.equal(normalizeIndonesianPhone("81234567890"), "6281234567890")
  assert.equal(normalizeIndonesianPhone("+62 812 3456 7890"), "6281234567890")
  assert.equal(toSupabasePhone("0812-3456-7890"), "+6281234567890")
})

test("rejects empty and unsupported phone numbers", () => {
  assert.equal(normalizeIndonesianPhone(""), null)
  assert.equal(normalizeIndonesianPhone("not-a-phone"), null)
  assert.equal(normalizeIndonesianPhone("123"), null)
})
