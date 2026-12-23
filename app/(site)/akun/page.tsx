import { redirect } from "next/navigation"
import CustomerAccountForm from "./account-form"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export default async function CustomerAccountPage() {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase.auth.getUser()

  if (data.user) redirect("/akun/dashboard")

  return <CustomerAccountForm />
}
