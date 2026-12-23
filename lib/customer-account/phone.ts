export function normalizeIndonesianPhone(input: string): string | null {
  const digits = input.replace(/[^0-9]/g, "")
  if (!digits) return null

  let normalized = digits
  if (normalized.startsWith("0")) normalized = `62${normalized.slice(1)}`
  else if (normalized.startsWith("8")) normalized = `62${normalized}`

  if (!/^62[0-9]{8,13}$/.test(normalized)) return null
  return normalized
}

export function toSupabasePhone(input: string): string | null {
  const normalized = normalizeIndonesianPhone(input)
  return normalized ? `+${normalized}` : null
}
