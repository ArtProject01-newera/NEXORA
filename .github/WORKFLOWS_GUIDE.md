# Panduan GitHub Actions Workflows — ArtDesk Desktop Launcher

Tersedia 3 workflow di folder `.github/workflows/`:

1. **`build-android-apk.yml` — Build Android APK (ArtDesk)** *(Utama)*
   - **Otomatis berjalan setiap ada `push` ke branch `main`** (dan tag versi `v*`), atau bisa dijalankan manual lewat tab **Actions → Build Android APK (ArtDesk) → Run workflow**.
   - Menggunakan **Node.js 22**, **npm**, **Java 21 (Temurin)**, **Capacitor 7**, serta otomatis menerima lisensi dan memasang komponen Android SDK (`compileSdkVersion` otomatis terdeteksi, bawaan Android SDK 35).
   - Menjalankan `npm run lint`, `npm run build`, `cap add/sync android`, `./gradlew assembleDebug` (atau `assembleRelease` bertanda tangan bila secret keystore diisi), memverifikasi tanda tangan dengan `apksigner verify`, menghitung `SHA256SUMS.txt`, dan menghasilkan `apk-manifest.json`.
   - **Otomatis mempublikasikan ke GitHub Releases publik** (tanpa perlu login, link HTTPS permanen, tidak expired):
     - Direct APK terbaru: `https://github.com/ArtProject01-newera/nextgen3/releases/latest/download/ArtDesk-latest.apk`
     - Halaman rilis & riwayat versi: `https://github.com/ArtProject01-newera/nextgen3/releases`
   - **Secret opsional untuk APK release bertanda tangan**:
     - `ANDROID_KEYSTORE_BASE64`
     - `ANDROID_KEYSTORE_PASSWORD`
     - `ANDROID_KEY_ALIAS`
     - `ANDROID_KEY_PASSWORD`

2. **`ci.yml` — ArtDesk CI (Lint & Build)**
   - Mengecek TypeScript (`npm run lint`), membangun `dist/`, dan memverifikasi aset.

3. **`deploy-firebase-rules.yml` — Deploy Firestore Rules**
   - Memvalidasi dan (bila secret `GOOGLE_APPLICATION_CREDENTIALS_JSON` diatur) men-deploy `firestore.rules` ke Firebase sesuai `firebase-applet-config.json`.
