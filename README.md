# Content Studio

Meja review lokal untuk pipeline produksi video & konten YouTube — terinspirasi dari **Linear** (sidebar ringkas, tema gelap + aksen ungu, palet perintah `⌘K`) dan **Frame.io** (pemutar video dengan timeline bab dan catatan bertimestamp).

Dibangun dengan **native Node.js (`node:http`, `node:sqlite`) + HTML/CSS/JS murni — nol dependency npm**.

> **Live Demo Interaktif (data dummy):** [nazhifsetya.pages.dev/content-studio](https://nazhifsetya.pages.dev/content-studio/)
> Semua fitur interaktif — catatan timestamp video, catatan paragraf naskah, pilihan thumbnail, ACC kerangka, dan checklist — bisa dicoba langsung di browser (`localStorage`).

## Fitur Utama

### Alur Produksi per Episode
1. **Kemasan** — Bandingkan opsi judul & thumbnail lengkap dengan pratinjau kartu beranda HP (lebar 330 px, judul maks 2 baris).
2. **Riset** — Baca ringkasan riset dan dokumen mentah per jalur dengan daftar isi otomatis dan tabel responsif.
3. **Kerangka** — Review profil penonton, Story Spine, pilihan opsi hook, timeline beat sheet HEIA berwarna, tabel open/closed loop, catatan per beat, dan tombol **ACC**.
4. **Naskah** — Mode **Draf** (label lokasi, tag `[SARKAS]`/`[JARANG]`, kutipan suara asli, arahan visual, catatan per paragraf dengan shortcut `J`/`K`/`C` + deteksi paragraf berubah via hash) dan mode **Produksi**.
5. **Review Storyboard** — Pemutar audio tersinkronisasi dengan gambar adegan dan catatan per adegan tersimpan otomatis.
6. **Klip Flow** — Daftar prompt gerak AI (Image-to-Video) siap salin, filter *Semua / Belum*, dan centang progres.
7. **Video Final (ala Frame.io)** — Pemutar video custom dengan segmen chapter, penanda komentar pada timeline, shortcut `Spasi` / `J` / `L` / `←` / `→` / `C`, status *Sudah diperbaiki*, dan tab arsip untuk versi render lama.
8. **Upload YouTube** — Checklist manual 10 langkah lengkap dengan penghitung karakter judul/deskripsi/tag, pratinjau thumbnail, tombol salin sekali klik, dan unduh `.srt`.

### Level Channel & Produktivitas
- **Channel** — Dokumen observasi analitik & action plan dengan blok teks siap salin.
- **Kalender** — Grid bulanan jadwal tayang, Short, evaluasi 72 jam, dan tugas + ekspor `.ics` (WIB).
- **Navigasi Cepat** — Pemilih episode berindikator status siap/belum + palet perintah `⌘K` / `Ctrl+K` + drawer responsif untuk HP.
- **Akses HP Opsional** — Gerbang cookie kunci akses + halaman QR (`/akses-hp`) untuk diakses lewat Tailscale Serve.

## Menjalankan Secara Lokal

Prasyarat: **Node.js ≥ 22.5** (dengan modul bawaan `node:sqlite`).

```bash
git clone https://github.com/nazhifsetya27/content-studio.git
cd content-studio

# Tidak perlu npm install — zero dependencies!
npm start
```

Buka `http://127.0.0.1:4173`. Data dummy contoh sudah tersedia di folder `episodes/` dan `channel/`.

### Perintah Lainnya

```bash
npm test         # Jalankan unit & integration test (node:test)
npm run check    # Cek sintaks seluruh modul server & client
npm run build:demo -- --base=/content-studio --out=dist-demo
```

## Struktur Folder

```text
content-studio/
├── src/
│   ├── server.mjs          # HTTP server + SQLite + REST API + static file handler
│   ├── studio.mjs          # Renderer HTML lintas menu (mendukung server & static demo)
│   ├── markdown.mjs        # Parser Markdown ringan & struktur naskah draf
│   ├── remote-access.mjs   # Gerbang cookie & QR untuk akses HP lewat Tailscale
│   ├── build-demo.mjs      # Builder situs demo statis tanpa backend
│   └── client/             # CSS + Vanilla JS (shell, picker, frame.io review, demo shim)
├── channel/                # Konfigurasi studio, kalender, riset & action plan channel
├── episodes/<slug>/        # Folder episode (research, kerangka, naskah, out/)
└── test/                   # Pengujian otomatis server & API
```

## Konfigurasi Environment

| Variabel | Default | Fungsi |
|---|---|---|
| `PORT` | `4173` | Port HTTP lokal (`127.0.0.1`) |
| `CONTENT_ROOT` | Root repo | Direktori yang memuat `episodes/` dan `channel/` |
| `REVIEW_DB_PATH` | `<CONTENT_ROOT>/data/reviews.sqlite` | Lokasi file database SQLite |
| `STUDIO_REMOTE_HOSTS` | *(kosong)* | Hostname Tailscale yang diizinkan untuk akses HP |
| `STUDIO_ACCESS_FILE` | `<CONTENT_ROOT>/data/studio-access.json` | File kunci akses otomatis (mode `0600`) |

### Akses dari HP

```bash
STUDIO_REMOTE_HOSTS=mesin-anda.tailnet.ts.net:8443 npm start
```

Lalu buka `http://127.0.0.1:4173/akses-hp` di komputer untuk memindai QR akses.

## Lisensi

[MIT](LICENSE)
