# Akun Akasha — fondasi teknis

## Scope

Layer akun pelanggan ditambahkan pada rental-web. Smart Booking, katalog, dan portal booking berbasis kode/private link tetap menjadi alur existing dan tidak diubah.

## Routes

- /akun: pendaftaran dan login mandiri dengan nomor telepon + password.
- /akun/dashboard: dashboard Auth yang tetap dapat digunakan tanpa profil rental atau riwayat transaksi terhubung.
- POST /api/customer-account/register-profile: endpoint legacy untuk pemeriksaan profil penyewa; tidak dipanggil oleh alur signup akun.
- POST /api/customer-account/link-booking: pengaitan riwayat transaksi secara opsional dengan bukti akses booking.
- GET /api/customer-account/profile: customer-safe profile projection.
- POST /api/customer-account/logout: mengakhiri sesi akun.

## Urutan identitas

1. Pengunjung dapat membuat akun Auth dengan nama, nomor telepon, dan password kapan saja, tanpa booking atau transaksi.
2. Nomor telepon dinormalisasi ke format internasional untuk Supabase Auth.
3. Setelah signup berhasil, pengguna langsung dapat membuka dashboard akun.
4. Akun Auth tidak otomatis membuat atau mengambil alih baris penyewa berdasarkan nomor telepon.
5. Jika pelanggan ingin melihat riwayat rental lama, ia dapat menghubungkannya secara opsional menggunakan kode akses booking yang valid.
6. Setelah bukti akses valid, penyewa.auth_user_id menjadi relasi akun dan account_linked_at mencatat waktu pengaitan.

## Kebijakan autentikasi Akun Akasha — tanpa OTP

Keputusan bisnis final: Akun Akasha menggunakan **nomor telepon + password tanpa OTP**. Tidak ada OTP sebagai fallback pada alur akun. Namun, satu SMS provider tetap wajib dikonfigurasi dan aktif di Supabase Auth sebagai persyaratan konfigurasi Phone provider Akasha; alur signup/login akun tidak mengirim OTP atau SMS. Jangan menambahkan provider kedua atau mengaktifkan alur phone OTP.

### Konfigurasi wajib pada Supabase hosted

Buka **Authentication → Providers → Phone** pada project `outdoor-rental-platform` (`nbirkybutpvtrqifaxlt`), lalu pastikan:

| Pengaturan | Nilai yang harus dipakai |
|---|---|
| Phone provider | Enabled |
| Confirm phone | **Disabled** |
| SMS provider | **MessageBird — aktif dan terkonfigurasi** (sesuai konfirmasi operator) |
| Phone MFA enrollment | Disabled |
| Phone MFA verification | Disabled |

Dalam konfigurasi Auth Management API, padanan nilai utamanya adalah:
- `external_phone_enabled = true`
- `sms_autoconfirm = true` — artinya Auth mengonfirmasi nomor saat signup tanpa mengirim OTP. Ini adalah pengaturan kunci untuk menjaga signup phone + password tetap tanpa OTP.
- `mfa_phone_enroll_enabled = false`
- `mfa_phone_verify_enabled = false`

### Kebijakan SMS provider

Walaupun dokumentasi Supabase menjelaskan provider SMS dibutuhkan ketika konfirmasi nomor/OTP digunakan pada flow phone-password, dan Phone OTP login memang memerlukan provider, **kebijakan operasional Akasha tetap mewajibkan satu SMS provider dikonfigurasi dan aktif di Supabase Auth**. Provider tersebut menjadi konfigurasi aktif di tingkat project; keberadaannya tidak berarti aplikasi harus mengirim OTP pada signup.

Provider yang dipilih untuk Akasha adalah **MessageBird**, dan operator telah mengonfirmasi provider tersebut aktif pada Supabase Auth. Kredensial tetap dikelola langsung di **Authentication → Providers → Phone**; jangan pernah menyimpan credential provider di repository atau variabel `NEXT_PUBLIC_*`.

Dengan `sms_autoconfirm = true`, signup phone + password harus langsung membuat sesi dan tidak mengirim SMS konfirmasi. Jangan menggunakan `signInWithOtp()`, `verifyOtp()`, phone confirmation, atau phone MFA pada alur Akun Akasha. Provider tetap dikonfigurasi, tetapi flow akun yang sekarang tidak memanggil pengiriman SMS.

Jangan mengubah provider email, pengaturan signup global, redirect URL, atau konfigurasi Auth lain yang tidak berkaitan dengan kebijakan ini.

### Kebijakan password

- Set minimum password length pada Auth settings Supabase menjadi **10 karakter** agar kebijakan server sejalan dengan validasi form; jangan hanya mengandalkan validasi browser.
- Aktifkan leaked-password protection bila paket Supabase yang digunakan mendukungnya. Advisor project saat audit masih menandai fitur ini nonaktif; Supabase menyediakannya pada paket Pro ke atas.
- Kebijakan ini tidak mengubah keputusan tanpa OTP dan tidak memerlukan provider tambahan.

### Perilaku aplikasi

- Registrasi menggunakan signUp dengan phone + password; nama disimpan pada metadata pengguna Auth.
- Signup tidak memanggil RPC profil penyewa, endpoint register-profile, endpoint link-booking, atau Smart Booking. Identitas Auth cukup untuk membuat akun mandiri.
- Pelanggan lama yang hanya memiliki nomor telepon pada tabel penyewa dapat menggunakan nomor yang sama pada tab Daftar untuk membuat akun dan menetapkan password pertama. User Auth baru dibuat tanpa mengklaim data rental lama.
- Login menggunakan signInWithPassword dengan phone + password.
- Signup harus langsung menghasilkan sesi Auth. Bila data.session kosong, konfigurasi Supabase belum sesuai; aplikasi menampilkan pesan konfigurasi dan tidak meminta OTP.
- Tidak ada pemanggilan verifyOtp(), signInWithOtp(), pengiriman SMS, maupun langkah verifikasi nomor.
- Environment gate NEXT_PUBLIC_AKASHA_CUSTOMER_PHONE_PASSWORD_NO_OTP sudah tidak dipakai oleh aplikasi. Tanpa OTP ditentukan oleh alur Auth phone + password dan konfigurasi sms_autoconfirm.

### Kontrol identitas dan pemulihan

Tanpa OTP, nomor telepon tidak dianggap sebagai bukti kepemilikan profil rental lama. Karena itu:
- Akun Auth baru dapat dibuat menggunakan nomor yang sama dengan catatan pelanggan lama, tetapi identitas Auth tersebut tetap mandiri.
- Nomor telepon yang sama dengan profil lama di tabel penyewa tidak boleh otomatis mengambil alih profil atau riwayat transaksi.
- Pengaitan riwayat lama adalah opsional dan membutuhkan kode akses Smart Booking yang valid.
- Nomor telepon saja tidak membuka riwayat booking, penyewaan, atau penjualan.
- Pemulihan akun Auth yang sudah ada tetapi belum memiliki password memerlukan sesi terautentikasi atau bantuan admin dengan pemeriksaan identitas. Jangan membuat reset password berbasis nomor telepon saja.
- Risiko nomor telepon daur ulang harus dijelaskan pada SOP admin. MFA telepon tidak digunakan.

**Status implementasi (17 Desember 2026):** operator mengonfirmasi Phone Auth aktif, SMS provider MessageBird aktif, dan Confirm phone dinonaktifkan. Koneksi Supabase yang tersedia belum mengekspos pembacaan Auth Provider settings, sehingga status tersebut dicatat berdasarkan konfirmasi operator. Pengujian signup tanpa OTP yang menyentuh project hosted harus memakai nomor uji khusus dan tidak boleh membuat akun produksi pelanggan untuk keperluan pengujian.

## Database

Kolom tambahan pada `public.penyewa`:

- `auth_user_id uuid references auth.users(id) on delete set null`
- `account_linked_at timestamptz`

Indeks unik scoped per tenant menjaga satu akun Auth hanya terhubung ke satu profil penyewa dalam satu usaha. Indeks FK tambahan mendukung operasi delete pada `auth.users`.

RPC akun berada di schema public namun:
- hanya role `authenticated` yang mendapat EXECUTE;
- `anon` tidak mendapat EXECUTE;
- function sensitif menggunakan `SECURITY DEFINER`, `search_path = ''`, memverifikasi `auth.uid()`, dan membatasi data per usaha;
- grant SELECT yang tersedia untuk role `authenticated` dipakai oleh aplikasi admin; RLS mensyaratkan keanggotaan usaha aktif sehingga akun pelanggan biasa tidak dapat membaca baris penyewa secara langsung.


### Batas akses data

- `public.penyewa` tetap menggunakan RLS aktif dengan tiga kebijakan yang sudah ada. Kebijakan baca/tulis tenant mensyaratkan `app_private.has_usaha_access(usaha_id)`, yang hanya bernilai benar untuk Auth user dengan keanggotaan usaha aktif dan akun admin aktif.
- `public.penyewaan` dan `public.penjualan` juga membatasi baris melalui pemeriksaan keanggotaan usaha yang sama.
- Role `anon` tidak memiliki hak SELECT pada tabel penyewa. Role `authenticated` memiliki grant tabel yang dipakai aplikasi admin, tetapi tidak dapat melewati RLS hanya karena berhasil login.
- Akun pelanggan tidak diberikan keanggotaan admin. Data pelanggan ditampilkan melalui RPC Akun yang memverifikasi `auth.uid()`, membatasi tenant Akasha, dan memproyeksikan hanya data milik profil yang sudah terhubung.
- EXECUTE RPC akun dibatasi ke `authenticated`; PUBLIC dan `anon` tidak dapat menjalankannya.

## Riwayat dan loyalty

Dashboard membaca:
- Smart Booking yang terhubung ke `penyewa_id`;
- penyewaan existing;
- penjualan existing;
- progres program loyalitas dari konfigurasi yang sudah berjalan.

Status kelayakan loyalitas bukan penerapan diskon. Penerapan diskon tetap mengikuti checkout admin sebagaimana backend existing.

## Verifikasi lokal

```bash
npm run typecheck
npm run test:customer-account
npx eslint 'app/(site)/akun' app/api/customer-account lib/supabase lib/customer-account proxy.ts
npm run build
```

`npm run test:booking` memiliki satu mismatch assertion yang sudah ada sebelum fitur akun: status `ready_now` mengharapkan label `Terlihat siap saat diperiksa`, sedangkan implementasi existing mengembalikan `Unit tersedia untuk disewa`. Fitur akun tidak mengubah file Smart Booking atau katalog.


## Kebijakan akhir: akun pengguna mandiri (17 Desember 2026)

- Akun pelanggan adalah identitas pengguna website melalui Supabase Auth: nomor telepon + password. Akun dapat dibuat kapan saja, tanpa membuat booking, tanpa transaksi, dan tanpa membuat/mengubah profil rental.
- Pelanggan lama yang hanya memiliki nomor telepon pada data penyewa dapat membuka tab **Daftar**, menggunakan nomor telepon yang sama, lalu menetapkan password pertama. Ini membuat identitas Auth mandiri; tidak mengklaim data rental lama.
- Login dan dashboard tidak memerlukan Smart Booking. Kegagalan read model transaksi tidak boleh memblokir akses akun.
- Pengaitan riwayat rental lama tetap tindakan opsional di menu Aktivitas dan memerlukan bukti akses booking. Pencocokan nomor telepon saja tidak membuktikan kepemilikan riwayat.
- Pengguna Auth yang sudah ada tetapi belum memiliki password tidak dapat secara aman melakukan reset password dari nomor saja tanpa bukti tambahan. Untuk skenario itu diperlukan sesi yang sudah terautentikasi atau bantuan admin; alur OTP tetap tidak digunakan.
- Pada pemeriksaan database 17 Desember 2026, terdapat 5 profil penyewa tanpa auth_user_id, dan tidak ada user Auth dengan nomor telepon. Artinya pelanggan lama pada keadaan sekarang dapat membuat identitas Auth mandiri menggunakan nomor yang tercatat.
