"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, KeyRound } from "lucide-react"

export default function LinkBookingForm() {
  const router = useRouter()
  const [accessCode, setAccessCode] = useState("")
  const [message, setMessage] = useState("")
  const [success, setSuccess] = useState(false)
  const [busy, setBusy] = useState(false)
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setSuccess(false)
    try {
      const response = await fetch("/api/customer-account/link-booking", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_code: accessCode.trim() }),
      })
      const result = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(result.error ?? "Profil belum dapat dihubungkan.")
      setSuccess(true); setMessage("Riwayat booking berhasil dihubungkan ke akun Anda."); setAccessCode(""); router.refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Profil belum dapat dihubungkan.")
    } finally { setBusy(false) }
  }
  return (
    <form onSubmit={handleSubmit} className="account-link-form">
      <div className="account-link-form-heading"><span><KeyRound className="size-4" /></span><div><strong>Hubungkan riwayat booking</strong><small>Nomor telepon booking harus sama dengan nomor akun.</small></div></div>
      <label>Kode akses booking<input value={accessCode} onChange={(event) => setAccessCode(event.target.value.toUpperCase())} required minLength={4} maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Masukkan kode akses" /></label>
      {message ? <p role={success ? "status" : "alert"} className={success ? "account-form-success" : "account-form-error"}>{message}</p> : null}
      <button type="submit" className="account-primary-button" disabled={busy || accessCode.trim().length < 4}>{busy ? "Memeriksa..." : "Hubungkan sekarang"} <ArrowRight className="size-4" /></button>
    </form>
  )
}
