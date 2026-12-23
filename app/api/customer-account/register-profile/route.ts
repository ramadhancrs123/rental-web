import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Vary: "Cookie",
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin")
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 403, headers })
  }

  const supabase = await createSupabaseServerClient()
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401, headers })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Data pendaftaran tidak valid." }, { status: 400, headers })
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Data pendaftaran tidak valid." }, { status: 400, headers })
  }

  const name = String((body as Record<string, unknown>).name ?? "").trim()
  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: "Nama lengkap harus berisi 2–80 karakter." }, { status: 400, headers })
  }

  const { data, error } = await supabase.rpc("customer_account_register_profile", {
    p_name: name,
  })

  if (error || !data || typeof data !== "object") {
    return NextResponse.json(
      { error: "Profil pelanggan belum dapat dibuat." },
      { status: 503, headers },
    )
  }

  const result = data as { ok?: boolean; status?: string; requires_booking_proof?: boolean }
  if (!result.ok) {
    return NextResponse.json(
      { error: result.status === "invalid_account_phone" ? "Nomor akun belum dapat digunakan." : "Data akun belum dapat diproses." },
      { status: 422, headers },
    )
  }

  return NextResponse.json(
    { ok: true, status: result.status, requires_booking_proof: result.requires_booking_proof ?? false },
    { headers },
  )
}
