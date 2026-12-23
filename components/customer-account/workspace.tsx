"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import {
  ArrowRight, ArrowUpRight, Backpack, CalendarDays, Check, CheckCircle2, ChevronRight, CircleHelp,
  Clock3, Crown, Eye, EyeOff, History, KeyRound, LayoutDashboard, LifeBuoy, LockKeyhole,
  LogOut, Search, ShieldCheck, ShoppingBag, Sparkles, TentTree, UserRound, X,
} from "lucide-react"
import ThemeToggle from "@/components/theme-toggle"
import LinkBookingForm from "@/app/(site)/akun/dashboard/link-booking-form"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { WA_NUMBER } from "@/lib/supabase"

type ActivityKind = "booking" | "rental" | "sale"
type ActivityFilter = "all" | ActivityKind
type Section = "home" | "activity" | "loyalty" | "profile"
type AccountProfile = {
  ok?: boolean
  status?: string
  business_name?: string
  account?: { name?: string | null; phone?: string | null }
  profile?: { name?: string; phone?: string; status?: string; linked_at?: string | null }
  linking?: { required?: boolean; existing_profile_found?: boolean }
  summary?: { total_rentals?: number; completed_rentals?: number; active_rentals?: number; total_purchases?: number }
  loyalty?: {
    is_active?: boolean
    minimum_completed_rentals?: number
    recommended_discount_percent?: number
    completed_rentals?: number
    remaining_rentals?: number
    is_eligible?: boolean
    application_mode?: string
    valid_from?: string | null
    valid_until?: string | null
  }
  recent_rentals?: Array<Record<string, unknown>>
  recent_bookings?: Array<Record<string, unknown>>
  recent_sales?: Array<Record<string, unknown>>
  read_model_unavailable?: boolean
}
type ActivityRecord = {
  id: string
  kind: ActivityKind
  title: string
  code: string
  status: string
  date: string
  timestamp: number
  amount?: number
  dp?: number
  pickup?: string
  returnDate?: string
}
const navigation: Array<{ id: Section; label: string; icon: typeof LayoutDashboard }> = [
  { id: "home", label: "Beranda", icon: LayoutDashboard },
  { id: "activity", label: "Aktivitas", icon: History },
  { id: "loyalty", label: "Loyalitas", icon: Crown },
  { id: "profile", label: "Profil", icon: UserRound },
]
function numeric(value: unknown) {
  const result = Number(value ?? 0)
  return Number.isFinite(result) ? result : 0
}
function currency(value: unknown) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(numeric(value))
}
function readableDate(value: unknown, withTime = false) {
  if (typeof value !== "string" || !value) return "Belum tersedia"
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T12:00:00" : value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric", month: "short", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(parsed)
}
function timestamp(value: unknown) {
  if (typeof value !== "string" || !value) return 0
  const parsed = new Date(value).getTime()
  return Number.isNaN(parsed) ? 0 : parsed
}
function statusLabel(value: string) {
  const status = value.toLowerCase().replaceAll("-", "_").replaceAll(" ", "_")
  const labels: Record<string, string> = {
    pending: "Menunggu", pending_review: "Menunggu pemeriksaan", submitted: "Diajukan",
    requested: "Diajukan", processing: "Diproses", in_progress: "Sedang berjalan",
    active: "Sedang berjalan", ready: "Siap digunakan", ready_for_checkout: "Siap checkout",
    confirmed: "Dikonfirmasi", approved: "Disetujui", completed: "Selesai",
    returned: "Dikembalikan", cancelled: "Dibatalkan", canceled: "Dibatalkan",
    rejected: "Tidak disetujui", paid: "Lunas", unpaid: "Belum dibayar",
    pending_payment: "Menunggu pembayaran", partially_paid: "Pembayaran sebagian", failed: "Gagal",
  }
  return labels[status] ?? (value ? value.replaceAll("_", " ") : "Belum tersedia")
}
function buildActivities(profile: AccountProfile): ActivityRecord[] {
  const bookings = (profile.recent_bookings ?? []).map((entry, index): ActivityRecord => ({
    id: "booking-" + String(entry.reference_code ?? index), kind: "booking",
    title: "Pengajuan booking", code: String(entry.reference_code ?? "Booking"),
    status: String(entry.status ?? ""), date: String(entry.created_at ?? entry.pickup_date ?? ""),
    timestamp: timestamp(entry.created_at ?? entry.pickup_date), amount: numeric(entry.quote_total),
    dp: numeric(entry.dp_amount), pickup: String(entry.pickup_date ?? ""), returnDate: String(entry.return_date ?? ""),
  }))
  const rentals = (profile.recent_rentals ?? []).map((entry, index): ActivityRecord => ({
    id: "rental-" + String(entry.rental_number ?? index), kind: "rental", title: "Penyewaan",
    code: String(entry.rental_number ?? "Penyewaan"), status: String(entry.status ?? ""),
    date: String(entry.created_at ?? entry.pickup_at ?? ""), timestamp: timestamp(entry.created_at ?? entry.pickup_at),
    amount: numeric(entry.total_amount), pickup: String(entry.pickup_at ?? ""), returnDate: String(entry.return_at ?? ""),
  }))
  const sales = (profile.recent_sales ?? []).map((entry, index): ActivityRecord => ({
    id: "sale-" + String(entry.sale_number ?? index), kind: "sale", title: "Pembelian",
    code: String(entry.sale_number ?? "Pembelian"), status: String(entry.payment_status ?? entry.status ?? ""),
    date: String(entry.created_at ?? ""), timestamp: timestamp(entry.created_at), amount: numeric(entry.total_amount),
  }))
  return [...bookings, ...rentals, ...sales].sort((a, b) => b.timestamp - a.timestamp)
}
function AccountBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="account-brand" aria-label="Akasha Outdoor, kembali ke beranda">
      <Image src="/logo.png" alt="" width={compact ? 34 : 42} height={compact ? 34 : 42} className="account-brand__logo" priority />
      <span><strong>Akasha</strong><small>Outdoor</small></span>
    </Link>
  )
}
function PanelTitle({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return (
    <div className="account-section-title">
      {eyebrow ? <p>{eyebrow}</p> : null}<h2>{title}</h2>{description ? <span>{description}</span> : null}
    </div>
  )
}
function ActivityRow({ item, onSelect, compact = false }: { item: ActivityRecord; onSelect: () => void; compact?: boolean }) {
  const done = item.status.toLowerCase().includes("complete") || item.status.toLowerCase().includes("selesai")
  return (
    <button type="button" className="account-activity-row" onClick={onSelect}>
      <span className={"account-activity-icon account-activity-icon--" + item.kind}>{item.kind === "booking" ? <CalendarDays className="size-4" /> : item.kind === "rental" ? <TentTree className="size-4" /> : <ShoppingBag className="size-4" />}</span>
      <span className="account-activity-copy"><strong>{item.title}</strong><small>{item.code} · {readableDate(item.date)}</small></span>
      <span className="account-activity-meta">
        <span className={"account-status account-status--" + (done ? "done" : "neutral")}>{statusLabel(item.status)}</span>
        {!compact && item.amount !== undefined ? <strong>{currency(item.amount)}</strong> : null}
      </span>
      <ChevronRight className="account-activity-arrow size-4" />
    </button>
  )
}
function LoyaltyCard({ loyalty }: { loyalty: AccountProfile["loyalty"] }) {
  const active = Boolean(loyalty?.is_active)
  const completed = numeric(loyalty?.completed_rentals)
  const target = numeric(loyalty?.minimum_completed_rentals)
  const remaining = Math.max(0, target - completed)
  const progress = target > 0 ? Math.min(100, (completed / target) * 100) : 0
  return (
    <section className="account-panel account-loyalty-card">
      <div className="account-panel-heading">
        <div><p className="account-overline">Apresiasi pelanggan</p><h2>Program pelanggan setia</h2></div>
        <span className="account-crown-mark"><Crown className="size-5" /></span>
      </div>
      {active ? <>
        <div className="account-loyalty-progress"><div><strong>{completed} <span>/ {target}</span></strong><small>penyewaan selesai</small></div><span className="account-progress-caption">{Math.round(progress)}%</span></div>
        <div className="account-progress-track" aria-label={"Progress " + Math.round(progress) + " persen"}><span style={{ width: progress + "%" }} /></div>
        <p className="account-loyalty-message">{remaining > 0 ? "Selesaikan " + remaining + " penyewaan lagi untuk mencapai target program." : "Target penyewaan program telah tercapai. Keuntungan tetap mengikuti konfirmasi admin saat checkout."}</p>
        {numeric(loyalty?.recommended_discount_percent) > 0 ? <div className="account-loyalty-note"><Sparkles className="size-4 shrink-0" /><span>Rekomendasi diskon program: <strong>{numeric(loyalty?.recommended_discount_percent)}%</strong>. Penerapan bukan otomatis dan dikonfirmasi admin saat checkout.</span></div> : null}
      </> : <div className="account-empty-compact"><Crown className="size-5" /><p>Program pelanggan setia sedang tidak aktif.</p></div>}
    </section>
  )
}
function ActivityDetail({ item }: { item: ActivityRecord }) {
  const booking = item.kind === "booking"
  const rental = item.kind === "rental"
  return (
    <section className="account-panel account-detail-panel">
      <div className="account-detail-heading"><span className={"account-activity-icon account-activity-icon--" + item.kind}>{booking ? <CalendarDays className="size-5" /> : rental ? <TentTree className="size-5" /> : <ShoppingBag className="size-5" />}</span><div><p className="account-overline">Rincian aktivitas</p><h3>{booking ? "Detail Booking" : rental ? "Detail Penyewaan" : "Detail Pembelian"}</h3></div></div>
      <div className="account-detail-reference"><span>{booking ? "Kode booking" : rental ? "Nomor penyewaan" : "Nomor penjualan"}</span><strong>{item.code}</strong><small className="account-status account-status--neutral">{statusLabel(item.status)}</small></div>
      <div className="account-detail-grid">
        <div><span>{booking ? "Tanggal pengajuan" : rental ? "Tanggal transaksi" : "Tanggal pembelian"}</span><strong>{readableDate(item.date, true)}</strong></div>
        {booking || rental ? <><div><span>Jadwal mulai</span><strong>{readableDate(item.pickup, true)}</strong></div><div><span>Jadwal kembali</span><strong>{readableDate(item.returnDate, true)}</strong></div></> : null}
        <div><span>{booking ? "Total penawaran" : "Total transaksi"}</span><strong>{currency(item.amount)}</strong></div>
        {booking ? <div><span>DP tercatat</span><strong>{item.dp && item.dp > 0 ? currency(item.dp) : "Belum tercatat"}</strong></div> : null}
      </div>
      <p className="account-detail-disclaimer">Informasi mengikuti catatan transaksi Akasha Outdoor. Untuk rincian barang, perubahan jadwal, atau konfirmasi pembayaran, hubungi admin melalui layanan yang tersedia.</p>
      {booking ? <Link href="/booking/portal" className="account-primary-button account-primary-button--wide">Buka Smart Booking <ArrowUpRight className="size-4" /></Link> : null}
    </section>
  )
}
function PasswordUpdateForm({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")
    if (password.length < 10) { setMessage("Password baru minimal 10 karakter."); return }
    if (password !== confirmation) { setMessage("Konfirmasi password belum sama."); return }
    setBusy(true)
    try {
      const supabase = createSupabaseBrowserClient()
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setSuccess(true); setPassword(""); setConfirmation(""); setMessage("Password berhasil diperbarui.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Password belum dapat diperbarui.")
    } finally { setBusy(false) }
  }
  return (
    <form className="account-password-form" onSubmit={submit}>
      <div className="flex items-center justify-between gap-3"><div><strong>Ubah password</strong><p>Gunakan minimal 10 karakter.</p></div><button type="button" onClick={onClose} className="account-icon-button" aria-label="Tutup ubah password">×</button></div>
      <label>Password baru<span className="account-input-with-action"><input value={password} onChange={(event) => setPassword(event.target.value)} type={visible ? "text" : "password"} minLength={10} autoComplete="new-password" required /><button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}>{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></span></label>
      <label>Ulangi password baru<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} type={visible ? "text" : "password"} minLength={10} autoComplete="new-password" required /></label>
      {message ? <p role={success ? "status" : "alert"} className={success ? "account-form-success" : "account-form-error"}>{message}</p> : null}
      <button type="submit" className="account-primary-button" disabled={busy}>{busy ? "Menyimpan..." : "Simpan password"} <ArrowRight className="size-4" /></button>
    </form>
  )
}
function ProfileSection({ profile, fallbackName, fallbackPhone }: { profile: AccountProfile; fallbackName: string; fallbackPhone: string }) {
  const [showPasswordForm, setShowPasswordForm] = useState(false)
  const name = profile.profile?.name || profile.account?.name || fallbackName || "Pelanggan Akasha"
  const phone = profile.profile?.phone || profile.account?.phone || fallbackPhone || "Nomor belum tersedia"
  const linked = profile.status === "linked" || profile.status === "profile_inactive"
  const contactNumber = WA_NUMBER.replace(/\D/g, "")
  const helpUrl = contactNumber ? "https://wa.me/" + contactNumber + "?text=" + encodeURIComponent("Halo Akasha Outdoor, saya membutuhkan bantuan terkait akun pelanggan.") : "/"
  return (
    <div className="account-section-stack">
      <PanelTitle eyebrow="Pengaturan akun" title="Profil saya" description="Kelola identitas dan keamanan akun Akasha Anda." />
      <section className="account-panel account-profile-identity">
        <div className="account-avatar">{name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase()}</div>
        <div className="min-w-0 flex-1"><h3>{name}</h3><p>{phone}</p><span className={linked ? "account-profile-link-state is-linked" : "account-profile-link-state"}><CheckCircle2 className="size-3.5" />{linked ? "Profil pelanggan terhubung" : "Akun pengguna aktif"}</span></div>
      </section>
      <section className="account-panel account-security-panel">
        <div className="account-panel-heading"><span className="account-soft-icon"><LockKeyhole className="size-5" /></span><div><h3>Keamanan akun</h3><p>Kelola password untuk menjaga akses akun Anda.</p></div></div>
        {!showPasswordForm ? <button type="button" onClick={() => setShowPasswordForm(true)} className="account-secondary-button"><KeyRound className="size-4" /> Ubah password</button> : <PasswordUpdateForm onClose={() => setShowPasswordForm(false)} />}
        <div className="account-security-note"><ShieldCheck className="size-4 shrink-0" /><p>Pemulihan akun yang lupa password dibantu oleh admin Akasha Outdoor.</p></div>
      </section>
      <section className="account-panel account-help-panel">
        <div className="account-panel-heading"><span className="account-soft-icon"><LifeBuoy className="size-5" /></span><div><h3>Bantuan pelanggan</h3><p>Hubungi admin untuk perubahan data atau kendala akses.</p></div></div>
        <a href={helpUrl} target={contactNumber ? "_blank" : undefined} rel={contactNumber ? "noreferrer" : undefined} className="account-secondary-button">Hubungi Akasha <ArrowUpRight className="size-4" /></a>
      </section>
      <div className="account-profile-footnote">Akun pengguna berdiri sendiri dari riwayat transaksi. Nomor telepon digunakan untuk masuk; akun tidak bergantung pada booking atau proses rental.</div>
    </div>
  )
}

function AccountInformationDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
    )
    ;(firstFocusable ?? dialogRef.current)?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose()
        return
      }

      if (event.key !== "Tab") return

      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      if (!focusable?.length) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [onClose])

  return (
    <div
      className="account-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="account-info-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-info-title"
        aria-describedby="account-info-description"
        tabIndex={-1}
      >
        <div className="account-info-dialog-top">
          <span className="account-info-dialog-icon"><CircleHelp className="size-5" /></span>
          <button type="button" className="account-icon-button" onClick={onClose} aria-label="Tutup informasi">
            <X className="size-4" />
          </button>
        </div>
        <p className="account-overline">AKASHA CUSTOMER ACCOUNT</p>
        <h2 id="account-info-title">Kenali ruang pelanggan Anda</h2>
        <p id="account-info-description" className="account-info-dialog-intro">
          Satu akun untuk mengelola pengalaman Anda bersama Akasha Outdoor.
        </p>

        <div className="account-info-points">
          <article>
            <span className="account-info-point-icon"><UserRound className="size-4" /></span>
            <div><strong>Akun pribadi</strong><p>Masuk kapan saja dengan nomor telepon dan password. Tidak perlu booking untuk memiliki akun.</p></div>
          </article>
          <article>
            <span className="account-info-point-icon"><History className="size-4" /></span>
            <div><strong>Riwayat transaksi</strong><p>Hubungkan riwayat lama satu kali dengan kode akses yang valid. Setelah terhubung, booking dan penyewaan akan tampil otomatis setiap kali Anda masuk.</p></div>
          </article>
          <article>
            <span className="account-info-point-icon"><Crown className="size-4" /></span>
            <div><strong>Apresiasi pelanggan</strong><p>Progress dihitung dari penyewaan yang selesai. Penerapan keuntungan dikonfirmasi admin saat checkout.</p></div>
          </article>
        </div>

        <button type="button" className="account-primary-button account-info-dialog-close" onClick={onClose}>
          Mengerti <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  )
}

export default function CustomerAccountWorkspace({ profile, fallbackName, fallbackPhone }: { profile: AccountProfile; fallbackName: string; fallbackPhone: string }) {
  const [section, setSection] = useState<Section>("home")
  const [showAccountInfo, setShowAccountInfo] = useState(false)
  const infoTriggerRef = useRef<HTMLButtonElement>(null)
  const closeAccountInfo = () => {
    setShowAccountInfo(false)
    window.requestAnimationFrame(() => infoTriggerRef.current?.focus())
  }
  const [filter, setFilter] = useState<ActivityFilter>("all")
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const activities = useMemo(() => buildActivities(profile), [profile])
  const name = profile.profile?.name || profile.account?.name || fallbackName || "Sahabat Akasha"
  const firstName = name.trim().split(/\s+/)[0] || "Sahabat"
  const linked = profile.status === "linked" || profile.status === "profile_inactive"
  const selected = activities.find((item) => item.id === selectedId) ?? activities[0] ?? null
  const filteredActivities = activities.filter((item) => {
    const matchesFilter = filter === "all" || item.kind === filter
    const search = query.trim().toLowerCase()
    const matchesSearch = !search || [item.title, item.code, item.status, item.date].join(" ").toLowerCase().includes(search)
    return matchesFilter && matchesSearch
  })
  const summary = profile.summary ?? {}
  const sectionTitle: Record<Section, string> = { home: "Beranda", activity: "Aktivitas saya", loyalty: "Program pelanggan setia", profile: "Profil saya" }
  function openActivity(item: ActivityRecord) { setSelectedId(item.id); setSection("activity") }

  return (
    <div className="account-shell">
      <aside className="account-sidebar">
        <AccountBrand />
        <div className="account-sidebar-caption">RUANG PELANGGAN</div>
        <nav className="account-sidebar-nav" aria-label="Navigasi akun">
          {navigation.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" onClick={() => setSection(item.id)} className={section === item.id ? "is-active" : ""} aria-current={section === item.id ? "page" : undefined}><Icon className="size-[18px]" /><span>{item.label}</span></button> })}
        </nav>
        <Link href="/katalog" className="account-sidebar-catalog"><Backpack className="size-[18px]" /><span>Akses katalog</span><ArrowUpRight className="ml-auto size-4" /></Link>
        <div className="account-sidebar-bottom">
          <div className="account-sidebar-support"><span><LifeBuoy className="size-4" /></span><p><strong>Butuh bantuan?</strong><small>Tim Akasha siap membantu.</small></p></div>
          <Link href="/"><ArrowRight className="size-3.5 rotate-180" /> Kembali ke website</Link>
        </div>
      </aside>

      <main className="account-main">
        <header className="account-topbar">
          <div className="account-mobile-brand"><AccountBrand compact /></div>
          <div className="account-topbar-title"><p>{profile.business_name ?? "Akasha Outdoor"}</p><span>{sectionTitle[section]}</span></div>
          <div className="account-topbar-actions">
            <ThemeToggle className="account-theme-toggle" />
            <div className="account-topbar-user"><span className="account-avatar account-avatar--small">{name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase()}</span><span><strong>{name}</strong><small>{profile.profile?.phone || profile.account?.phone || fallbackPhone}</small></span></div>
            <form action="/api/customer-account/logout" method="post"><button type="submit" className="account-icon-button" aria-label="Keluar dari akun" title="Keluar"><LogOut className="size-4" /></button></form>
          </div>
        </header>

        <div className="account-content">
          {section === "home" ? <div className="account-section-stack">
            <div className="account-welcome-copy"><div><p className="account-overline">RUANG PELANGGAN AKASHA</p><h1>Halo, {firstName}! <span aria-hidden="true">👋</span></h1><p>Senang melihat Anda kembali. Mari siapkan petualangan berikutnya.</p></div><Link href="/katalog" className="account-secondary-button account-catalog-shortcut"><Backpack className="size-4" /> Jelajahi katalog</Link></div>
            {profile.status === "profile_inactive" ? <section className="account-panel account-linking-callout"><span className="account-soft-icon"><ShieldCheck className="size-5" /></span><div><p className="account-overline">BANTUAN AKUN</p><h2>Profil pelanggan memerlukan pemeriksaan</h2><p>Akun pengguna Anda tetap aktif. Data transaksi lama memerlukan bantuan admin untuk ditinjau.</p></div></section> : null}
            <div className="account-home-grid">
              <section className="account-welcome-banner" aria-labelledby="account-banner-title">
                <Image src="/bg_light.webp" alt="" fill priority className="account-banner-image account-banner-image--light" sizes="(max-width: 1100px) 100vw, 70vw" />
                <Image src="/bg_dark.webp" alt="" fill priority className="account-banner-image account-banner-image--dark" sizes="(max-width: 1100px) 100vw, 70vw" />
                <div className="account-banner-scrim" />
                <div className="account-banner-glow" aria-hidden="true" />
                <div className="account-banner-copy">
                  <p className="account-overline"><span className="account-banner-overline-dot" /> AKASHA OUTDOOR</p>
                  <h2 id="account-banner-title">Petualangan dimulai dari sini.</h2>
                  <p>Temukan cerita baru bersama Akasha.</p>
                </div>
                <button
                  ref={infoTriggerRef}
                  type="button"
                  className="account-banner-info"
                  aria-label="Informasi ruang pelanggan"
                  title="Informasi ruang pelanggan"
                  onClick={() => setShowAccountInfo(true)}
                >
                  <span>!</span>
                </button>
              </section>
              {linked ? <LoyaltyCard loyalty={profile.loyalty} /> : (
                <section className="account-panel account-loyalty-card">
                  <div className="account-panel-heading"><div><p className="account-overline">Apresiasi pelanggan</p><h2>Program pelanggan setia</h2></div><span className="account-crown-mark"><Crown className="size-5" /></span></div>
                  <div className="account-empty-compact"><ShieldCheck className="size-5" /><p>Progress loyalitas akan tampil setelah riwayat penyewaan terhubung. Akun Anda tetap dapat digunakan tanpa booking.</p></div>
                  <button type="button" className="account-text-link" onClick={() => setSection("activity")}>Pelajari riwayat opsional <ArrowRight className="size-4" /></button>
                </section>
              )}
            </div>
            <section className="account-stat-grid" aria-label="Ringkasan aktivitas pelanggan">
              <article className="account-stat-card"><span className="account-stat-icon account-stat-icon--orange"><CalendarDays className="size-5" /></span><p>Total sewa</p><strong>{linked ? numeric(summary.total_rentals) : "—"}</strong><small>{linked ? "Seluruh penyewaan tercatat" : "Riwayat belum dihubungkan"}</small></article>
              <article className="account-stat-card"><span className="account-stat-icon account-stat-icon--blue"><CheckCircle2 className="size-5" /></span><p>Selesai</p><strong>{linked ? numeric(summary.completed_rentals) : "—"}</strong><small>{linked ? "Penyewaan telah selesai" : "Riwayat belum dihubungkan"}</small></article>
              <article className="account-stat-card"><span className="account-stat-icon account-stat-icon--slate"><Clock3 className="size-5" /></span><p>Sedang berjalan</p><strong>{linked ? numeric(summary.active_rentals) : "—"}</strong><small>{linked ? "Penyewaan aktif" : "Riwayat belum dihubungkan"}</small></article>
              <article className="account-stat-card"><span className="account-stat-icon account-stat-icon--rose"><ShoppingBag className="size-5" /></span><p>Pembelian</p><strong>{linked ? numeric(summary.total_purchases) : "—"}</strong><small>{linked ? "Transaksi pembelian tercatat" : "Riwayat belum dihubungkan"}</small></article>
            </section>
            <section className="account-panel account-recent-panel">
              <div className="account-panel-heading"><div><p className="account-overline">CATATAN TERBARU</p><h2>Aktivitas terbaru</h2></div><button type="button" className="account-text-link" onClick={() => setSection("activity")}>Lihat semua <ArrowRight className="size-4" /></button></div>
              {activities.length ? <div className="account-activity-list">{activities.slice(0, 4).map((item) => <ActivityRow key={item.id} item={item} onSelect={() => openActivity(item)} />)}</div> : <div className="account-empty-state"><span><TentTree className="size-6" /></span><h3>{linked ? "Belum ada aktivitas terbaru" : "Akun Anda siap digunakan"}</h3><p>{profile.read_model_unavailable ? "Riwayat transaksi belum dapat dimuat. Akses akun tetap aktif; coba kembali nanti untuk melihat data aktivitas." : linked ? "Booking, penyewaan, dan pembelian yang tercatat akan muncul di sini." : "Anda tidak perlu membuat booking untuk menggunakan akun. Riwayat transaksi lama dapat dihubungkan secara opsional dari menu Aktivitas."}</p><Link href="/katalog" className="account-primary-button">Jelajahi katalog <ArrowRight className="size-4" /></Link></div>}
            </section>
            <section className="account-thankyou-banner"><span className="account-thankyou-icon"><Sparkles className="size-5" /></span><div><strong>Terima kasih telah menjadi bagian dari Akasha Outdoor.</strong><p>Setiap perjalanan Anda menjadi bagian dari cerita kami.</p></div><Link href="/" className="account-text-link">Kembali ke beranda <ArrowUpRight className="size-4" /></Link></section>
          </div> : null}

          {section === "activity" ? <div className="account-section-stack">
            <PanelTitle eyebrow="Perjalanan Anda bersama Akasha" title="Aktivitas saya" description="Pantau riwayat booking, penyewaan, dan pembelian yang terhubung ke akun." />
            {!linked && !profile.read_model_unavailable ? (
              <section className="account-panel account-linking-callout account-optional-history">
                <span className="account-soft-icon"><KeyRound className="size-5" /></span>
                <div>
                  <p className="account-overline">OPSIONAL · BUKAN SYARAT AKUN</p>
                  <h2>{profile.linking?.existing_profile_found ? "Hubungkan riwayat pelanggan lama" : "Punya riwayat transaksi sebelumnya?"}</h2>
                  <p>{profile.linking?.existing_profile_found
                    ? "Data pelanggan lama ditemukan dengan nomor akun ini. Nomor telepon saja tidak cukup untuk mengambil alih riwayat; gunakan kode akses booking yang pernah Anda miliki."
                    : "Jika pernah booking sebagai tamu, Anda dapat menghubungkan riwayat dengan kode akses. Akun tetap dapat digunakan tanpa langkah ini."}</p>
                  <LinkBookingForm />
                </div>
              </section>
            ) : null}
            {profile.read_model_unavailable ? (
              <section className="account-panel account-linking-callout">
                <span className="account-soft-icon"><ShieldCheck className="size-5" /></span>
                <div>
                  <h2>Riwayat sementara belum tersedia</h2>
                  <p>Akun Anda tetap aktif. Informasi transaksi akan ditampilkan kembali setelah layanan riwayat dapat diakses.</p>
                </div>
              </section>
            ) : null}
            <section className="account-panel account-activity-panel">
              <div className="account-activity-toolbar">
                <div className="account-filter-tabs" role="group" aria-label="Filter aktivitas">
                  {([["all", "Semua"], ["booking", "Booking"], ["rental", "Penyewaan"], ["sale", "Pembelian"]] as Array<[ActivityFilter, string]>).map(([id, label]) => <button key={id} type="button" onClick={() => setFilter(id)} className={filter === id ? "is-active" : ""} aria-pressed={filter === id}>{label}</button>)}
                </div>
                <label className="account-search"><Search className="size-4" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari kode atau status" aria-label="Cari aktivitas" /></label>
              </div>
              <div className="account-activity-workspace">
                <div className="account-activity-list account-activity-list--full">{filteredActivities.length ? filteredActivities.map((item) => <ActivityRow key={item.id} item={item} onSelect={() => setSelectedId(item.id)} />) : <div className="account-empty-state account-empty-state--small"><span><Search className="size-5" /></span><h3>{activities.length ? "Aktivitas tidak ditemukan" : "Belum ada riwayat aktivitas"}</h3><p>{activities.length ? "Coba kata kunci atau kategori lain." : "Belum ada riwayat yang terhubung. Akun tetap dapat digunakan secara mandiri."}</p></div>}</div>
                {selected && filteredActivities.some((item) => item.id === selected.id) ? <ActivityDetail item={selected} /> : null}
              </div>
              <p className="account-data-footnote">Menampilkan riwayat terbaru yang tersedia pada akun. Informasi rinci barang dan proses dapat dilihat melalui layanan transaksi Akasha.</p>
            </section>
          </div> : null}

          {section === "loyalty" ? <div className="account-section-stack">
            <PanelTitle eyebrow="Apresiasi untuk pelanggan" title="Program pelanggan setia" description="Pantau pencapaian penyewaan dan ketentuan keuntungan pelanggan." />
            <div className="account-loyalty-page-grid">
              {linked ? <LoyaltyCard loyalty={profile.loyalty} /> : (
                <section className="account-panel account-loyalty-card">
                  <div className="account-panel-heading"><div><p className="account-overline">Apresiasi pelanggan</p><h2>Program pelanggan setia</h2></div><span className="account-crown-mark"><Crown className="size-5" /></span></div>
                  <div className="account-empty-compact"><ShieldCheck className="size-5" /><p>Progress akan tampil setelah riwayat penyewaan terhubung ke akun.</p></div>
                  <button type="button" className="account-text-link" onClick={() => setSection("activity")}>Hubungkan riwayat (opsional) <ArrowRight className="size-4" /></button>
                </section>
              )}
              <section className="account-panel account-loyalty-explainer"><span className="account-soft-icon"><Crown className="size-5" /></span><h3>Bagaimana program bekerja?</h3><ol><li><span>1</span><p>Selesaikan penyewaan dan pastikan pengembalian telah tercatat.</p></li><li><span>2</span><p>Progress diperbarui berdasarkan jumlah penyewaan selesai pada akun.</p></li><li><span>3</span><p>Admin memeriksa dan menerapkan keuntungan yang berlaku saat checkout.</p></li></ol><div className="account-loyalty-disclaimer"><ShieldCheck className="size-4 shrink-0" /><p>Progress program bukan potongan otomatis. Nilai dan penerapan keuntungan dikonfirmasi oleh admin saat checkout.</p></div></section>
            </div>
            {linked ? <section className="account-panel"><PanelTitle title="Riwayat penyewaan selesai" description="Penyewaan yang masuk ke perhitungan progress program." /><div className="account-loyalty-history">
              {(profile.recent_rentals ?? []).filter((item) => String(item.status ?? "").toLowerCase() === "completed" && Boolean(item.actual_return_completed_at)).map((item, index) => <div key={String(item.rental_number ?? index)}><span className="account-history-check"><Check className="size-4" /></span><span><strong>{String(item.rental_number ?? "Penyewaan")}</strong><small>{readableDate(item.actual_return_completed_at, true)}</small></span><strong>{currency(item.total_amount)}</strong></div>)}
              {!(profile.recent_rentals ?? []).some((item) => String(item.status ?? "").toLowerCase() === "completed" && Boolean(item.actual_return_completed_at)) ? <p className="account-empty-inline">Belum ada penyewaan selesai yang tercatat pada riwayat terbaru.</p> : null}
            </div></section> : null}
          </div> : null}

          {section === "profile" ? <ProfileSection profile={profile} fallbackName={fallbackName} fallbackPhone={fallbackPhone} /> : null}
        </div>
        <footer className="account-footer"><span>© {new Date().getFullYear()} Akasha Outdoor</span><span>Ruang pelanggan Akasha</span></footer>
      </main>
      <nav className="account-mobile-nav" aria-label="Navigasi akun mobile">{navigation.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" onClick={() => setSection(item.id)} className={section === item.id ? "is-active" : ""} aria-current={section === item.id ? "page" : undefined}><Icon className="size-[18px]" /><span>{item.label}</span></button> })}</nav>
      {showAccountInfo ? <AccountInformationDialog onClose={closeAccountInfo} /> : null}
    </div>
  )
}
