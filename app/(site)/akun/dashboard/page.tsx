import { redirect } from "next/navigation"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import CustomerAccountWorkspace from "@/components/customer-account/workspace"

type CustomerAccountProfile = {
  ok?: boolean
  status?: string
  business_name?: string
  account?: { name?: string | null; phone?: string | null }
  profile?: { name?: string; phone?: string; status?: string; linked_at?: string | null }
  linking?: { required?: boolean; existing_profile_found?: boolean }
  summary?: { total_rentals?: number; completed_rentals?: number; active_rentals?: number; total_purchases?: number }
  loyalty?: { is_active?: boolean; minimum_completed_rentals?: number; recommended_discount_percent?: number; completed_rentals?: number; remaining_rentals?: number; is_eligible?: boolean; application_mode?: string; valid_from?: string | null; valid_until?: string | null }
  recent_rentals?: Array<Record<string, unknown>>
  recent_bookings?: Array<Record<string, unknown>>
  recent_sales?: Array<Record<string, unknown>>
  read_model_unavailable?: boolean
}
export const dynamic = "force-dynamic"

export default async function CustomerAccountDashboardPage() {
  const supabase = await createSupabaseServerClient()
  const { data: authData } = await supabase.auth.getUser()
  if (!authData.user) redirect("/akun")
  const accountName = String(authData.user.user_metadata?.full_name ?? authData.user.user_metadata?.name ?? "")
  const accountPhone = String(authData.user.phone ?? "")
  let profileResult: CustomerAccountProfile | null = null
  let readModelUnavailable = false

  try {
    const { data, error } = await supabase.rpc("customer_account_profile")
    const result = (data ?? null) as CustomerAccountProfile | null
    if (!error && result?.ok) {
      profileResult = result
    } else {
      readModelUnavailable = true
    }
  } catch {
    readModelUnavailable = true
  }

  const profile: CustomerAccountProfile = profileResult ?? {
    ok: true,
    status: "unlinked",
    business_name: "Akasha Outdoor",
    account: { name: accountName, phone: accountPhone },
    read_model_unavailable: readModelUnavailable,
  }

  return <CustomerAccountWorkspace profile={profile} fallbackName={accountName} fallbackPhone={accountPhone} />
}
