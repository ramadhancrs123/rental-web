import { NextResponse, type NextRequest } from "next/server"
import {
  AKASHA_SMART_BOOKING_SLUG,
  getSmartBookingClientFingerprint,
  invokeSmartBookingFunction,
  SmartBookingFunctionError,
} from "@/lib/akasha-smart-booking/server"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Vary: "Cookie",
}

type BookingLoginResponse = {
  ok?: boolean
  session_token?: string
}

type LinkResponse = {
  ok?: boolean
  status?: string
}

function statusMessage(status: string | undefined) {
  switch (status) {
    case "phone_mismatch":
    case "renter_phone_mismatch":
      return "Nomor telepon akun tidak cocok dengan nomor pada booking."
    case "profile_already_linked":
      return "Profil penyewa sudah terhubung ke akun lain. Hubungi admin untuk pemeriksaan."
    case "account_already_linked_to_another_profile":
      return "Akun ini sudah terhubung ke profil penyewa lain."
    case "renter_profile_not_found":
      return "Profil penyewa untuk booking ini belum tersedia. Hubungi admin untuk bantuan."
    case "invalid_or_expired_booking_access":
      return "Kode akses booking tidak valid atau sudah kedaluwarsa."
    default:
      return "Data booking belum dapat dihubungkan ke akun ini."
  }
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
    return NextResponse.json({ error: "Data permintaan tidak valid." }, { status: 400, headers })
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Data permintaan tidak valid." }, { status: 400, headers })
  }

  const accessCode = String((body as Record<string, unknown>).access_code ?? "").trim().toUpperCase()
  if (accessCode.length < 4 || accessCode.length > 40 || !/^[A-Z0-9]+$/.test(accessCode)) {
    return NextResponse.json({ error: "Kode akses booking tidak valid." }, { status: 400, headers })
  }

  try {
    // Reuse the existing customer-portal code-only credential exchange.
    const bookingAccess = await invokeSmartBookingFunction<BookingLoginResponse>({
      action: "login_code",
      slug: AKASHA_SMART_BOOKING_SLUG,
      access_code: accessCode,
      client_fingerprint: getSmartBookingClientFingerprint(request),
    })

    if (!bookingAccess.ok || !bookingAccess.session_token) {
      return NextResponse.json({ error: "Akses booking tidak dapat diverifikasi." }, { status: 401, headers })
    }

    const { data, error } = await supabase.rpc("customer_account_link_from_booking_session", {
      p_session_token: bookingAccess.session_token,
    })

    if (error) {
      return NextResponse.json(
        { error: "Pengaitan profil pelanggan gagal diproses." },
        { status: 503, headers },
      )
    }

    const result = data as LinkResponse | null
    if (!result?.ok) {
      return NextResponse.json(
        { error: statusMessage(result?.status) },
        { status: 409, headers },
      )
    }

    return NextResponse.json({ ok: true, status: "linked" }, { headers })
  } catch (error) {
    const status = error instanceof SmartBookingFunctionError ? error.status : 503
    return NextResponse.json(
      { error: status === 429 ? "Terlalu banyak percobaan. Silakan coba kembali nanti." : "Booking tidak dapat diverifikasi saat ini." },
      { status, headers },
    )
  }
}
