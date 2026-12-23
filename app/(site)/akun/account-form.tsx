"use client"

import Image from "next/image"
import Link from "next/link"
import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, ArrowUpRight, Check, Eye, EyeOff, LockKeyhole, Mountain, Phone, ShieldCheck, Sparkles, UserRound } from "lucide-react"
import ThemeToggle from "@/components/theme-toggle"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { toSupabasePhone } from "@/lib/customer-account/phone"
import { WA_NUMBER } from "@/lib/supabase"

type Mode = "login" | "register"

export function CustomerAccountSuccessScreen({ successNote }: { successNote: string }) {
  const router = useRouter()

  return (
    <main className="account-auth-page account-auth-page--result">
      <div className="account-auth-scene">
        <Image src="/bg_light.webp" alt="" fill priority className="account-auth-background account-auth-background--light" sizes="60vw" />
        <Image src="/bg_dark.webp" alt="" fill priority className="account-auth-background account-auth-background--dark" sizes="60vw" />
        <div className="account-auth-scene-overlay" />
        <div className="account-auth-brand"><span className="account-auth-brand-symbol"><Mountain className="size-7" /></span><span><strong>Akasha</strong><small>Outdoor</small></span></div>
        <div className="account-auth-scene-copy"><p>YOUR NEXT ADVENTURE AWAITS</p><h1>Setiap perjalanan punya cerita.</h1><span>Terima kasih telah menjadi bagian dari perjalanan Akasha Outdoor.</span></div>
      </div>
      <div className="account-auth-panel-wrap">
        <div className="account-auth-panel account-auth-result">
          <div className="account-result-check"><Check className="size-10" strokeWidth={2.4} /></div>
          <p className="account-overline">AKUN AKASHA</p>
          <h1>Berhasil!</h1>
          <p className="account-result-description">Akun Anda sudah aktif. Mulai sekarang Anda dapat masuk kapan saja dengan nomor telepon dan password.</p>
          {successNote ? <div className="account-result-note"><ShieldCheck className="size-4 shrink-0" /><span>{successNote}</span></div> : null}
          <button type="button" onClick={() => { router.replace("/akun/dashboard"); router.refresh() }} className="account-primary-button account-primary-button--wide">Lanjut ke dashboard <ArrowRight className="size-4" /></button>
          <Link href="/" className="account-auth-back-link">Kembali ke beranda</Link>
        </div>
      </div>
      <div className="account-auth-theme"><ThemeToggle /></div>
    </main>
  )
}

export default function CustomerAccountForm() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>("login")
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [success, setSuccess] = useState(false)
  const [successNote, setSuccessNote] = useState("")

  function switchMode(nextMode: Mode) {
    setMode(nextMode); setMessage(""); setSuccess(false); setSuccessNote("")
  }
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")
    const authPhone = toSupabasePhone(phone)
    if (!authPhone) { setMessage("Masukkan nomor telepon Indonesia yang valid."); return }
    if (password.length < 10) { setMessage("Password minimal 10 karakter."); return }
    if (mode === "register" && name.trim().length < 2) { setMessage("Nama lengkap minimal 2 karakter."); return }
    setBusy(true)
    try {
      const supabase = createSupabaseBrowserClient()
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({ phone: authPhone, password, options: { data: { full_name: name.trim() } } })
        if (error) throw error
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMessage("Nomor ini sudah memiliki akun. Silakan masuk; bila belum pernah membuat password, hubungi admin Akasha untuk bantuan akses."); return
        }
        if (!data.session) { setMessage("Akun belum dapat memulai sesi. Hubungi admin Akasha untuk bantuan pendaftaran."); return }
        setSuccessNote("")
        setSuccess(true)
        setPassword("")
        return
      }
      const { error } = await supabase.auth.signInWithPassword({ phone: authPhone, password })
      if (error) throw error
      router.replace("/akun/dashboard"); router.refresh()
    } catch (error) {
      const text = error instanceof Error ? error.message : "Permintaan akun gagal."
      if (/already registered|user already exists/i.test(text)) setMessage("Nomor ini sudah memiliki akun. Silakan masuk; bila belum pernah membuat password, hubungi admin Akasha untuk bantuan akses.")
      else if (/invalid login credentials/i.test(text)) setMessage("Nomor telepon atau password belum sesuai. Periksa kembali data Anda.")
      else setMessage(text)
    } finally { setBusy(false) }
  }

  if (success) return <CustomerAccountSuccessScreen successNote={successNote} />

  return (
    <main className="account-auth-page">
      <section className="account-auth-scene">
        <Image src="/bg_light.webp" alt="" fill priority className="account-auth-background account-auth-background--light" sizes="60vw" />
        <Image src="/bg_dark.webp" alt="" fill priority className="account-auth-background account-auth-background--dark" sizes="60vw" />
        <div className="account-auth-scene-overlay" />
        <div className="account-auth-brand"><span className="account-auth-brand-symbol"><Mountain className="size-7" /></span><span><strong>Akasha</strong><small>Outdoor</small></span></div>
        <div className="account-auth-scene-copy"><p>YOUR NEXT ADVENTURE AWAITS</p><h1>Petualangan berikutnya dimulai dari sini.</h1><span>Kelola pemesanan, pantau aktivitas, dan nikmati pengalaman pelanggan Akasha dalam satu ruang.</span></div>
        <div className="account-auth-scene-foot"><span><ShieldCheck className="size-4" /> Akses akun pribadi</span><span><Sparkles className="size-4" /> Ruang pelanggan Akasha</span></div>
      </section>
      <section className="account-auth-panel-wrap">
        <div className="account-auth-panel">
          <div className="account-auth-panel-top"><div className="account-auth-mobile-brand"><span className="account-auth-brand-symbol"><Mountain className="size-6" /></span><span><strong>Akasha</strong><small>Outdoor</small></span></div><span className="account-auth-step">CUSTOMER ACCOUNT</span></div>
          <div className="account-auth-heading"><p className="account-overline">{mode === "login" ? "SELAMAT DATANG KEMBALI" : "MULAI BERSAMA AKASHA"}</p><h1>{mode === "login" ? "Masuk ke akun Anda" : "Buat akun Akasha"}</h1><p>{mode === "login" ? "Masuk kapan saja dengan nomor telepon dan password Anda." : "Punya nomor pelanggan Akasha? Gunakan nomor yang sama untuk membuat akun dan menetapkan password pertama."}</p></div>
          <div className="account-auth-tabs" role="tablist" aria-label="Jenis akses akun">
            <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => switchMode("login")} className={mode === "login" ? "is-active" : ""}>Masuk</button>
            <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => switchMode("register")} className={mode === "register" ? "is-active" : ""}>Daftar akun</button>
          </div>
          <form onSubmit={handleSubmit} className="account-auth-form">
            {mode === "register" ? <label>Nama lengkap<span className="account-auth-input"><UserRound className="size-4" /><input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required minLength={2} maxLength={80} placeholder="Nama sesuai identitas" /></span></label> : null}
            <label>Nomor telepon<span className="account-auth-input"><Phone className="size-4" /><input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="08xxxxxxxxxx" required /></span></label>
            <label>{mode === "register" ? "Buat password" : "Password"}<span className="account-auth-input"><LockKeyhole className="size-4" /><input value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={10} required placeholder={mode === "register" ? "Tentukan password minimal 10 karakter" : "Minimal 10 karakter"} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}>{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></span>{mode === "register" ? <small>Gunakan password minimal 10 karakter.</small> : null}</label>
            {mode === "register" ? (
              <div className="account-auth-independent-note">
                <ShieldCheck className="size-4 shrink-0" />
                <span>Akun bisa dibuat tanpa transaksi atau booking sebelumnya. Riwayat lama dapat dihubungkan nanti, secara opsional.</span>
              </div>
            ) : (
              <div className="account-auth-help-row">
                <span><ShieldCheck className="size-3.5" /> Login dengan password</span>
                <a href={"https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent("Halo Akasha Outdoor, saya memerlukan bantuan akses akun.")} target="_blank" rel="noreferrer">Lupa password?</a>
              </div>
            )}
            {message ? <div className="account-auth-error" role="alert"><span>!</span><p>{message}</p></div> : null}
            <button type="submit" disabled={busy} className="account-primary-button account-auth-submit">{busy ? "Memproses..." : mode === "register" ? "Buat akun & password" : "Masuk ke akun"} <ArrowRight className="size-4" /></button>
          </form>
          <div className="account-auth-divider"><span>atau</span></div>
          <p className="account-auth-booking-note">{mode === "login" ? "Pelanggan lama yang baru memiliki nomor telepon juga dapat membuat akun dan password pertama di tab Daftar." : "Akun pelanggan berdiri sendiri dan tidak mensyaratkan booking."}</p>
          <Link href="/katalog" className="account-auth-catalog-link">Akses katalog Akasha <ArrowUpRight className="size-4" /></Link>
          <p className="account-auth-support">Butuh bantuan? <a href={"https://wa.me/" + WA_NUMBER} target="_blank" rel="noreferrer">Hubungi Akasha</a></p>
        </div>
      </section>
      <div className="account-auth-theme"><ThemeToggle /></div>
    </main>
  )
}
