import { NextResponse } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Vary: "Cookie",
}

export async function GET() {
  const supabase = await createSupabaseServerClient()
  const { data: authData, error: authError } = await supabase.auth.getUser()

  if (authError || !authData.user) {
    return NextResponse.json({ error: "Silakan masuk ke Akun Akasha." }, { status: 401, headers })
  }

  const { data, error } = await supabase.rpc("customer_account_profile")

  if (error || !data || typeof data !== "object") {
    return NextResponse.json(
      { error: "Informasi akun pelanggan belum dapat dimuat." },
      { status: 503, headers },
    )
  }

  return NextResponse.json(data, { headers })
}
