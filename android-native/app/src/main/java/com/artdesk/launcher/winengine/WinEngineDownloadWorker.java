package com.artdesk.launcher.winengine;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.Data;
import androidx.work.ForegroundInfo;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.artdesk.launcher.MainActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * Real background Android WorkManager download & auto-install engine (Runtime Engine 2.0).
 * - Public HTTPS-only validation before connection and after redirects
 * - OkHttp streaming directly to disk (64 KB buffer) with HTTP Range resume
 * - Incremental cache reuse (skips valid already-installed components)
 * - Enforces Box64 vs FEX-Emu mutual exclusivity unless explicitly allowed
 * - Verifies existence, byte size, magic header, SHA-256 checksum, and archive integrity
 * - Cleans temporary archives after successful installation
 * - Persists real 11-step unified pipeline state & runs actual binary self-tests
 * - Zero fake URLs, zero placeholder files, zero simulated progress
 */
public class WinEngineDownloadWorker extends Worker {

    public static final String UNIQUE_WORK_NAME = "artdesk_winengine_installer_work";
    public static final String CHANNEL_ID = "artdesk_winengine_downloads";
    public static final int NOTIFICATION_ID = 4102;

    public static final String KEY_COMPONENT_IDS_JSON = "component_ids_json";
    public static final String KEY_MANIFEST_URL = "manifest_url";
    public static final String KEY_SNAPSHOT_ID = "snapshot_id";
    public static final String KEY_INCLUDE_BOX86 = "include_box86";
    public static final String KEY_TRANSLATOR_ENGINE = "translator_engine"; // "box64" | "fex-emu"
    public static final String KEY_SKIP_VALID = "skip_valid_installed";
    public static final String KEY_ALLOW_DUAL_TRANSLATORS = "allow_dual_translators";

    private static final String PREFS_NAME = "artdesk_winengine_ctrl";
    private static final String PREF_PAUSED = "paused";
    private static final String PREF_CANCELLED = "cancelled";
    private static final long MIN_FREE_SPACE_BYTES = 256L * 1024L * 1024L;

    private final Context context;
    private final NotificationManager notificationManager;
    private final OkHttpClient httpClient;

    public WinEngineDownloadWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
        this.context = context;
        this.notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        this.httpClient = new OkHttpClient.Builder()
                .connectTimeout(25, TimeUnit.SECONDS)
                .readTimeout(60, TimeUnit.SECONDS)
                .writeTimeout(60, TimeUnit.SECONDS)
                .followRedirects(true)
                .followSslRedirects(false)
                .retryOnConnectionFailure(true)
                .build();
        ensureNotificationChannel(context);
    }

    public static void ensureNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Windows Engine Downloads",
                    NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Real-time download and installation progress for ArtDesk Windows Engine components.");
            nm.createNotificationChannel(ch);
        }
    }

    public static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void setPaused(Context context, boolean paused) {
        prefs(context).edit().putBoolean(PREF_PAUSED, paused).apply();
    }

    public static void setCancelled(Context context, boolean cancelled) {
        prefs(context).edit().putBoolean(PREF_CANCELLED, cancelled).apply();
    }

    public static boolean isPaused(Context context) {
        return prefs(context).getBoolean(PREF_PAUSED, false);
    }

    public static boolean isCancelledFlag(Context context) {
        return prefs(context).getBoolean(PREF_CANCELLED, false);
    }

    public static boolean hasInternetConnection(Context context) {
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Network network = cm.getActiveNetwork();
            if (network == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        }
        return cm.getActiveNetworkInfo() != null && cm.getActiveNetworkInfo().isConnected();
    }

    @NonNull
    @Override
    public Result doWork() {
        Data input = getInputData();
        String manifestUrl = input.getString(KEY_MANIFEST_URL);
        String snapshotId = input.getString(KEY_SNAPSHOT_ID);
        String idsRaw = input.getString(KEY_COMPONENT_IDS_JSON);
        boolean includeBox86 = input.getBoolean(KEY_INCLUDE_BOX86, false);
        String translatorEngine = input.getString(KEY_TRANSLATOR_ENGINE);
        if (translatorEngine == null || translatorEngine.trim().isEmpty()) translatorEngine = "box64";
        boolean skipValid = input.getBoolean(KEY_SKIP_VALID, true);
        boolean allowDual = input.getBoolean(KEY_ALLOW_DUAL_TRANSLATORS, false);

        setCancelled(context, false);
        setPaused(context, false);

        JSONObject componentStatuses = new JSONObject();
        JSONArray diagnostics = new JSONArray();
        JSONArray steps = initPipelineSteps();
        String activeRepoUrl = (manifestUrl != null && !manifestUrl.trim().isEmpty()) ? manifestUrl.trim() : "bundled://public/winengine-manifest.json";

        try {
            setForegroundAsync(createForegroundInfo("Menyiapkan Windows Runtime Engine...", 0, true));

            // Step 1: Detect architecture
            String abi = Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown";
            setStep(steps, 0, "pass", "Detected ABI: " + abi);

            // Step 2: Detect GPU / Vulkan
            boolean vulkan = ComponentManifest.deviceSupportsVulkan(context);
            String vkVer = ComponentManifest.getVulkanHardwareVersion(context);
            setStep(steps, 1, "pass", vulkan
                    ? "Hardware Vulkan supported" + (vkVer != null ? " (v" + vkVer + ")" : "")
                    : "Vulkan unavailable; WineD3D/OpenGL ES fallback selected.");

            // Step 3: Check free storage
            long freeBytes = WinEngineInstaller.getAvailableStorageBytes(context);
            if (freeBytes >= 0 && freeBytes < MIN_FREE_SPACE_BYTES) {
                setStep(steps, 2, "fail", "Insufficient storage (" + formatMb(freeBytes) + " free).");
                return failJob("Insufficient storage space (" + formatMb(freeBytes) + " free). Free at least 256 MB.", activeRepoUrl, componentStatuses, diagnostics, steps);
            }
            setStep(steps, 2, "pass", freeBytes >= 0 ? formatMb(freeBytes) + " free" : "Storage check ok");

            // Check internet connectivity before remote fetch/download
            if (!hasInternetConnection(context)) {
                setStep(steps, 4, "fail", "No active internet connection.");
                return failJob("No active internet connection. Connect to Wi-Fi or mobile data and retry.", activeRepoUrl, componentStatuses, diagnostics, steps);
            }

            // Load manifest (custom HTTPS repository or bundled default)
            ComponentManifest manifest;
            if (manifestUrl != null && !manifestUrl.trim().isEmpty()) {
                try {
                    manifest = ComponentManifest.fetchFromHttps(manifestUrl.trim());
                    WinEngineInstaller.appendLog(context, "Fetched remote repository manifest: " + manifest.repositoryName);
                } catch (ComponentManifest.ManifestFetchException mfe) {
                    setStep(steps, 4, "fail", "HTTP " + mfe.httpStatus + ": " + mfe.getMessage());
                    putDiagnostic(diagnostics, "manifest", "Repository Manifest", mfe.url, mfe.httpStatus, "http", mfe.getMessage(), 0);
                    return failJob("Gagal mengambil manifest (HTTP " + mfe.httpStatus + "): " + mfe.getMessage(), activeRepoUrl, componentStatuses, diagnostics, steps);
                } catch (Exception me) {
                    setStep(steps, 4, "fail", me.getMessage());
                    putDiagnostic(diagnostics, "manifest", "Repository Manifest", activeRepoUrl, null, "network", me.getMessage(), 0);
                    return failJob("Gagal mengambil manifest: " + me.getMessage(), activeRepoUrl, componentStatuses, diagnostics, steps);
                }
            } else {
                manifest = ComponentManifest.loadFromBundledAsset(context);
                WinEngineInstaller.appendLog(context, "Loaded bundled repository manifest: " + manifest.repositoryName);
            }

            // Step 4: Check already-installed valid components & build queue
            JSONObject installedState = WinEngineInstaller.loadInstalledState(context);
            List<String> requestedIds = new ArrayList<>();
            if (idsRaw != null && !idsRaw.trim().isEmpty()) {
                JSONArray arr = new JSONArray(idsRaw);
                for (int i = 0; i < arr.length(); i++) {
                    requestedIds.add(arr.getString(i));
                }
            }

            List<ComponentManifest.ComponentEntry> queue = new ArrayList<>();
            int skippedValidCount = 0;
            boolean missingBaseRepo = false;

            // Check optional single combined base-bundle archive fallback
            ComponentManifest.BundleEntry baseBundle = manifest.findBaseBundle();
            boolean useBaseBundleArchive = baseBundle != null && baseBundle.isConfigured();

            for (ComponentManifest.ComponentEntry entry : manifest.components) {
                if (!requestedIds.isEmpty() && !requestedIds.contains(entry.id)) continue;

                // Optional 32-bit Box86 gating
                if ("box86".equals(entry.id) && !includeBox86) {
                    putCompStatus(componentStatuses, entry.id, "skipped", 100, 0L, null, false, null);
                    continue;
                }

                // Box64 vs FEX-Emu mutual exclusivity guard
                if (!allowDual) {
                    if ("fex-emu".equals(translatorEngine) && "box64".equals(entry.translationEngine)) {
                        putCompStatus(componentStatuses, entry.id, "skipped", 100, 0L, null, false,
                                "Dilewati: FEX-Emu dipilih sebagai translator utama.");
                        continue;
                    }
                    if ("box64".equals(translatorEngine) && "fex-emu".equals(entry.translationEngine)) {
                        putCompStatus(componentStatuses, entry.id, "skipped", 100, 0L, null, false,
                                "Dilewati: Box64 dipilih sebagai translator utama.");
                        continue;
                    }
                }

                // Skip already-valid installed components (incremental reuse)
                if (skipValid && isAlreadyValidInstalled(installedState, entry)) {
                    putCompStatus(componentStatuses, entry.id, "installed", 100, 0L, entry.fileSizeBytes, true, null);
                    skippedValidCount++;
                    continue;
                }

                if (!ComponentManifest.isCompatibleWithDevice(context, entry)) {
                    String compatMsg = "Tidak kompatibel dengan ABI perangkat (" + abi + "), versi Android, atau dukungan Vulkan.";
                    putCompStatus(componentStatuses, entry.id, "unsupported", 0, 0L, null, false, compatMsg);
                    if (entry.required) {
                        putDiagnostic(diagnostics, entry.id, entry.name, entry.downloadUrl, null, "architecture", compatMsg, 0);
                    }
                    continue;
                }

                if ("builtin-config".equals(entry.packageType)) {
                    queue.add(entry);
                    continue;
                }

                // If the combined base-bundle archive supplies this component, defer it to the base-bundle download.
                if (useBaseBundleArchive && !entry.isHttpsDownloadable() && baseBundle.includes.contains(entry.id)) {
                    putCompStatus(componentStatuses, entry.id, "queued", 0, 0L, null, false,
                            "Akan dipasang melalui arsip base-bundle.");
                    continue;
                }

                if ("source-archive".equals(entry.packageType)) {
                    if (entry.required) missingBaseRepo = true;
                    String srcMsg = "Paket hanya berisi source code (bukan binary prebuilt ARM64). Konfigurasi repositori HTTPS yang menyediakan binary terkompilasi.";
                    putCompStatus(componentStatuses, entry.id, "unsupported", 0, 0L, null, false, srcMsg);
                    if (entry.required) {
                        putDiagnostic(diagnostics, entry.id, entry.name, entry.downloadUrl, null, "repo-missing", srcMsg, 0);
                    }
                    continue;
                }

                if (!entry.isHttpsDownloadable()) {
                    if (entry.required) missingBaseRepo = true;
                    String repoMsg = "Repositori belum memiliki URL download HTTPS untuk binary prebuilt.";
                    putCompStatus(componentStatuses, entry.id, "unsupported", 0, 0L, null, false, repoMsg);
                    if (entry.required) {
                        putDiagnostic(diagnostics, entry.id, entry.name, entry.officialSource, null, "repo-missing", repoMsg, 0);
                    }
                    continue;
                }

                if (entry.required && (entry.sha256 == null || !entry.sha256.trim().matches("^[0-9a-fA-F]{64}$"))) {
                    // Record warning but allow checksum computation if user supplies custom HTTPS repo without pinned hash
                    WinEngineInstaller.appendLog(context, "WARN: " + entry.id + " has no pinned SHA-256 in manifest; will compute & verify archive integrity.");
                }
                queue.add(entry);
            }

            // Prepend base-bundle synthetic entry when configured
            if (useBaseBundleArchive) {
                ComponentManifest.ComponentEntry bundleSynthetic = new ComponentManifest.ComponentEntry(
                        "base-bundle",
                        baseBundle.name,
                        baseBundle.version,
                        "Core Engine",
                        baseBundle.downloadUrl,
                        baseBundle.downloadUrl,
                        baseBundle.supportedArchitectures,
                        baseBundle.fileSizeBytes,
                        baseBundle.sha256,
                        "Android 9.0 (API 28)",
                        28,
                        new ArrayList<>(),
                        "LGPL/MIT",
                        baseBundle.archiveFormat,
                        "prebuilt-runtime",
                        "runtime/base-bundle",
                        true,
                        "verified",
                        baseBundle.compatibilityNote,
                        "base-bundle",
                        "none"
                );
                queue.add(0, bundleSynthetic);
            }

            setStep(steps, 3, "pass", skippedValidCount + " valid component(s) reused; " + queue.size() + " queued.");

            if (missingBaseRepo && queue.isEmpty()) {
                setStep(steps, 4, "fail", "Repositori binary ARM64 belum dikonfigurasi.");
                saveProgress("repository-not-configured", "Gagal", null, null, 0.0, 0L, null, 0L, null, 0, false,
                        "Repositori belum menyediakan binary ARM64 prebuilt (Wine/Box64). Tambahkan URL manifest HTTPS tepercaya di Engine Settings.",
                        "Tidak ada URL download palsu yang ditanamkan.", activeRepoUrl, componentStatuses, diagnostics, steps);
                return Result.failure();
            }

            if (queue.isEmpty()) {
                setStep(steps, 4, "pass", "Tidak ada unduhan baru yang diperlukan.");
                setStep(steps, 5, "pass", "File terverifikasi dipertahankan.");
                setStep(steps, 6, "pass", "Instalasi yang ada dipertahankan.");
            }

            File cacheDir = WinEngineInstaller.getCacheDir(context);
            File engineRoot = WinEngineInstaller.getEngineRoot(context);
            int totalItems = Math.max(1, queue.size());
            int completedItems = 0;

            for (ComponentManifest.ComponentEntry entry : queue) {
                if (isStopped() || isCancelledFlag(context)) {
                    return handleCancelled(activeRepoUrl, componentStatuses, diagnostics, steps);
                }
                if (isPaused(context)) {
                    return handlePaused(entry, activeRepoUrl, componentStatuses, diagnostics, steps, completedItems, totalItems);
                }

                if ("builtin-config".equals(entry.packageType)) {
                    putCompStatus(componentStatuses, entry.id, "configuring", 50, 0L, 0L, false, null);
                    WinEngineInstaller.provisionDefaultPrefix(context);
                    File prefixDir = new File(engineRoot, entry.installSubdir);
                    WinEngineInstaller.recordInstalledComponent(context, entry, prefixDir, null, false, 0L);
                    putCompStatus(componentStatuses, entry.id, "installed", 100, 0L, 0L, false, null);
                    completedItems++;
                    continue;
                }

                if (!hasInternetConnection(context)) {
                    setStep(steps, 4, "paused", "Koneksi terputus saat menyiapkan " + entry.name);
                    saveProgress("paused", "Gagal", entry.id, entry.name, null, 0L, entry.fileSizeBytes, 0L, null,
                            Math.round((completedItems * 100f) / totalItems), true,
                            "Koneksi terputus saat menyiapkan " + entry.name + ". Lanjutkan saat online.", null,
                            activeRepoUrl, componentStatuses, diagnostics, steps);
                    return Result.retry();
                }

                File finalArchive = new File(cacheDir, entry.id + entry.getArchiveExtension());
                File partFile = new File(cacheDir, entry.id + entry.getArchiveExtension() + ".part");

                // Step 5: Download with automatic retry (up to 3 attempts for transient errors)
                setStep(steps, 4, "running", "Mengunduh " + entry.name + "...");
                DownloadOutcome outcome = downloadWithRetry(entry, partFile, finalArchive, activeRepoUrl, componentStatuses, diagnostics, steps, completedItems, totalItems);
                if (outcome.paused) {
                    return handlePaused(entry, activeRepoUrl, componentStatuses, diagnostics, steps, completedItems, totalItems);
                }
                if (outcome.cancelled) {
                    return handleCancelled(activeRepoUrl, componentStatuses, diagnostics, steps);
                }
                if (!outcome.ok) {
                    String errCat = outcome.errorCategory != null ? outcome.errorCategory : "network";
                    setStep(steps, 4, "fail", "Gagal (" + errCat + "): " + outcome.error);
                    putCompStatus(componentStatuses, entry.id, "failed", 0, outcome.downloadedBytes, outcome.totalBytes, false, outcome.error);
                    putDiagnostic(diagnostics, entry.id, entry.name, entry.downloadUrl, outcome.httpStatus, errCat, outcome.error, outcome.retryCount);
                    if (snapshotId != null) WinEngineInstaller.rollbackSnapshot(context, snapshotId);
                    return failJob("Unduhan gagal untuk " + entry.name + ": " + outcome.error, activeRepoUrl, componentStatuses, diagnostics, steps);
                }

                // Step 6: Verify SHA-256 & archive integrity
                setStep(steps, 5, "running", "Memverifikasi " + entry.name + "...");
                putCompStatus(componentStatuses, entry.id, "verifying", 100, outcome.downloadedBytes, outcome.totalBytes, false, null);
                setForegroundAsync(createForegroundInfo("Memverifikasi " + entry.name + "...", 100, true));
                saveProgress("verifying", "Sedang Menginstal", entry.id, entry.name, 100.0, outcome.downloadedBytes, outcome.totalBytes, 0L, null,
                        Math.round((completedItems * 100f) / totalItems), outcome.supportsRange,
                        "Memverifikasi SHA-256 & integritas arsip " + entry.name + "...", null,
                        activeRepoUrl, componentStatuses, diagnostics, steps);

                WinEngineVerifier.VerificationResult vRes = WinEngineVerifier.verify(
                        finalArchive, entry.fileSizeBytes, entry.sha256, entry.archiveFormat
                );
                if (!vRes.ok) {
                    finalArchive.delete();
                    String vCat = vRes.errorCategory != null ? vRes.errorCategory : "checksum";
                    setStep(steps, 5, "fail", vRes.message);
                    putCompStatus(componentStatuses, entry.id, "failed", 0, outcome.downloadedBytes, outcome.totalBytes, false, vRes.message);
                    putDiagnostic(diagnostics, entry.id, entry.name, entry.downloadUrl, outcome.httpStatus, vCat, vRes.message, outcome.retryCount);
                    if (snapshotId != null) WinEngineInstaller.rollbackSnapshot(context, snapshotId);
                    return failJob("Verifikasi gagal untuk " + entry.name + ": " + vRes.message, activeRepoUrl, componentStatuses, diagnostics, steps);
                }

                // Step 7: Extract & install safely (atomic staging + safe relative symlinks)
                setStep(steps, 6, "running", "Mengekstrak " + entry.name + "...");
                putCompStatus(componentStatuses, entry.id, "installing", 100, outcome.downloadedBytes, outcome.totalBytes, vRes.sha256Verified, null);
                setForegroundAsync(createForegroundInfo("Menginstal " + entry.name + "...", 100, true));
                saveProgress("installing", "Sedang Menginstal", entry.id, entry.name, 100.0, outcome.downloadedBytes, outcome.totalBytes, 0L, null,
                        Math.round((completedItems * 100f) / totalItems), outcome.supportsRange,
                        "Mengekstrak " + entry.name + " ke " + entry.installSubdir + "...", null,
                        activeRepoUrl, componentStatuses, diagnostics, steps);

                File installDir = new File(engineRoot, entry.installSubdir);
                try {
                    WinEngineInstaller.extractArchiveSafely(finalArchive, entry.archiveFormat, installDir);
                } catch (Exception exErr) {
                    String exMsg = exErr.getMessage() != null ? exErr.getMessage() : "Error ekstraksi arsip";
                    String exCat = exMsg.toLowerCase().contains("permission") || exMsg.toLowerCase().contains("eacces")
                            ? "permission" : "extraction";
                    finalArchive.delete();
                    setStep(steps, 6, "fail", exMsg);
                    putCompStatus(componentStatuses, entry.id, "failed", 0, outcome.downloadedBytes, outcome.totalBytes, vRes.sha256Verified, exMsg);
                    putDiagnostic(diagnostics, entry.id, entry.name, entry.downloadUrl, outcome.httpStatus, exCat, exMsg, outcome.retryCount);
                    if (snapshotId != null) WinEngineInstaller.rollbackSnapshot(context, snapshotId);
                    return failJob("Ekstraksi gagal untuk " + entry.name + ": " + exMsg, activeRepoUrl, componentStatuses, diagnostics, steps);
                }

                WinEngineInstaller.recordInstalledComponent(context, entry, installDir, vRes.sha256, vRes.sha256Verified, vRes.sizeBytes);
                WinEngineInstaller.appendLog(context, "Installed " + entry.id + " v" + entry.version + " (" + vRes.sizeBytes + " bytes)");

                // Clean temp archive immediately after successful extract
                finalArchive.delete();
                putCompStatus(componentStatuses, entry.id, "installed", 100, vRes.sizeBytes, vRes.sizeBytes, vRes.sha256Verified, null);
                completedItems++;
            }

            if (!missingBaseRepo) {
                setStep(steps, 4, "pass", "Unduhan selesai.");
                setStep(steps, 5, "pass", "Verifikasi SHA-256 & integritas lulus.");
                setStep(steps, 6, "pass", "Paket diekstrak & cache sementara dibersihkan.");
            } else {
                setStep(steps, 4, "fail", "URL repositori binary ARM64 belum lengkap.");
                setStep(steps, 5, "skipped", "Menunggu arsip runtime inti.");
                setStep(steps, 6, "skipped", "Menunggu arsip runtime inti.");
            }

            // Step 8: Configure isolated Wine prefix
            saveProgress("configuring-runtime", "Konfigurasi", null, null, 100.0, 0L, null, 0L, null, 85, true,
                    "Mengonfigurasi prefix Wine terisolasi & environment library...", null,
                    activeRepoUrl, componentStatuses, diagnostics, steps);
            WinEngineInstaller.provisionDefaultPrefix(context);
            WinEngineInstaller.cleanupTempArchives(context);
            setStep(steps, 7, "pass", "Prefix Wine terisolasi dikonfigurasi.");

            // Step 9: Run real binary self-test (Wine, Box64, & Integration)
            setStep(steps, 8, "running", "Menguji eksekusi binary Wine, Box64 & integrasi...");
            saveProgress("running-diagnostics", "Konfigurasi", null, null, 100.0, 0L, null, 0L, null, 92, true,
                    "Menjalankan uji eksekusi nyata (Wine / Box64 / Integrasi)...", null,
                    activeRepoUrl, componentStatuses, diagnostics, steps);
            JSONObject diag = WinEngineInstaller.runPostInstallDiagnostics(context);
            boolean ready = diag.optBoolean("ok", false);
            String diagSummary = diag.optString("summary", "Diagnostik selesai.");

            // Record per-component self-test failures into diagnostics
            JSONObject detailed = diag.optJSONObject("detailedTests");
            if (detailed != null) {
                String[] checkIds = new String[]{"wine", "box64", "box86", "integration"};
                for (String cid : checkIds) {
                    JSONObject t = detailed.optJSONObject(cid);
                    if (t != null && !t.optBoolean("passed", false)) {
                        String mappedId = "wine".equals(cid) ? "wine-core" : cid;
                        String tReason = t.optString("reason", "Self-test gagal.");
                        String tCat = t.optString("errorCategory", "exec");
                        putDiagnostic(diagnostics, mappedId, t.optString("label", cid), activeRepoUrl, null, tCat, tReason, 0);
                        if (!"integration".equals(cid)) {
                            putCompStatus(componentStatuses, mappedId, "failed", 0, 0L, null, false, tReason);
                        }
                    }
                }
            }

            // Step 10: Test results persisted in selftest.json
            setStep(steps, 8, ready ? "pass" : "fail", diagSummary);
            setStep(steps, 9, "pass", "Hasil uji mandiri disimpan ke selftest.json.");

            // Step 11: Display real status (never Terpasang unless self-test actually passed!)
            if (ready && !missingBaseRepo) {
                setStep(steps, 10, "pass", "Engine Terpasang & Terverifikasi.");
                setForegroundAsync(createForegroundInfo("Windows Runtime Terpasang & Terverifikasi", 100, false));
                saveProgress("ready", "Terpasang", null, null, 100.0, 0L, null, 0L, null, 100, true,
                        "Terpasang dan lulus uji eksekusi Wine/Box64. " + diagSummary, null,
                        activeRepoUrl, componentStatuses, diagnostics, steps);
                return Result.success();
            } else {
                String msg = missingBaseRepo
                        ? "Repositori belum menyediakan binary prebuilt Wine/Box64. " + diagSummary
                        : "Binary runtime tidak tersedia atau gagal uji eksekusi. " + diagSummary;
                setStep(steps, 10, "fail", msg);
                setForegroundAsync(createForegroundInfo("Instalasi Runtime Belum Lengkap", 100, false));
                saveProgress(missingBaseRepo ? "repository-not-configured" : "failed",
                        "Gagal",
                        null, null, 100.0, 0L, null, 0L, null,
                        Math.round((completedItems * 100f) / totalItems), true, msg, msg,
                        activeRepoUrl, componentStatuses, diagnostics, steps);
                return Result.failure();
            }
        } catch (Exception e) {
            if (snapshotId != null) {
                WinEngineInstaller.rollbackSnapshot(context, snapshotId);
            }
            String err = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            putDiagnostic(diagnostics, "installer", "Installer Backend", activeRepoUrl, null, "exec", err, 0);
            setStep(steps, 10, "fail", err);
            return failJob("Error tidak terduga pada installer: " + err, activeRepoUrl, componentStatuses, diagnostics, steps);
        }
    }

    private boolean isAlreadyValidInstalled(JSONObject installedState, ComponentManifest.ComponentEntry entry) {
        JSONObject rec = installedState.optJSONObject(entry.id);
        if (rec == null) return false;
        String ver = rec.optString("version", "");
        if (!entry.version.equals(ver)) return false;
        File path = new File(rec.optString("installPath", ""));
        if (!path.exists()) return false;
        if (entry.sha256 != null && !entry.sha256.isEmpty()) {
            return entry.sha256.equalsIgnoreCase(rec.optString("sha256", ""));
        }
        return true;
    }

    private JSONArray initPipelineSteps() {
        String[] labels = new String[]{
                "Detect CPU architecture",
                "Detect GPU & Vulkan support",
                "Check free storage",
                "Check installed components",
                "Download runtime bundle",
                "Verify SHA-256 & integrity",
                "Extract & install safely",
                "Create isolated Wine prefix",
                "Test Wine & translator binaries",
                "Persist self-test results",
                "Report real runtime status"
        };
        JSONArray arr = new JSONArray();
        for (int i = 0; i < labels.length; i++) {
            try {
                JSONObject s = new JSONObject();
                s.put("index", i + 1);
                s.put("label", labels[i]);
                s.put("status", "pending");
                s.put("detail", "");
                arr.put(s);
            } catch (Exception ignored) {
            }
        }
        return arr;
    }

    private void setStep(JSONArray steps, int idx, String status, String detail) {
        try {
            JSONObject s = steps.optJSONObject(idx);
            if (s != null) {
                s.put("status", status);
                s.put("detail", detail != null ? detail : "");
            }
        } catch (Exception ignored) {
        }
    }

    private static class DownloadOutcome {
        boolean ok;
        boolean paused;
        boolean cancelled;
        boolean supportsRange;
        boolean retryable;
        long downloadedBytes;
        Long totalBytes;
        Integer httpStatus;
        String errorCategory; // network | http | permission | exec
        int retryCount;
        String error;
    }

    private DownloadOutcome downloadWithRetry(
            ComponentManifest.ComponentEntry entry,
            File partFile,
            File finalFile,
            String activeRepoUrl,
            JSONObject componentStatuses,
            JSONArray diagnostics,
            JSONArray steps,
            int completedItems,
            int totalItems
    ) {
        final int maxAttempts = 3;
        DownloadOutcome last = null;
        for (int attempt = 0; attempt < maxAttempts; attempt++) {
            if (attempt > 0) {
                WinEngineInstaller.appendLog(context, "Retrying download (" + (attempt + 1) + "/" + maxAttempts + ") for " + entry.id);
                try {
                    Thread.sleep(attempt * 1500L);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
                if (isStopped() || isCancelledFlag(context)) {
                    DownloadOutcome c = new DownloadOutcome();
                    c.cancelled = true;
                    return c;
                }
                if (isPaused(context)) {
                    DownloadOutcome p = new DownloadOutcome();
                    p.paused = true;
                    return p;
                }
            }
            last = downloadWithRange(entry, partFile, finalFile, activeRepoUrl, componentStatuses, diagnostics, steps, completedItems, totalItems);
            last.retryCount = attempt;
            if (last.ok || last.paused || last.cancelled || !last.retryable) {
                return last;
            }
        }
        return last != null ? last : new DownloadOutcome();
    }

    private DownloadOutcome downloadWithRange(
            ComponentManifest.ComponentEntry entry,
            File partFile,
            File finalFile,
            String activeRepoUrl,
            JSONObject componentStatuses,
            JSONArray diagnostics,
            JSONArray steps,
            int completedItems,
            int totalItems
    ) {
        DownloadOutcome out = new DownloadOutcome();
        long existingBytes = partFile.exists() ? partFile.length() : 0L;
        out.downloadedBytes = existingBytes;
        out.totalBytes = entry.fileSizeBytes;

        try {
            if (!ComponentManifest.isSafeResolvedHttpsUrl(entry.downloadUrl)) {
                out.errorCategory = "http";
                out.error = "Blocked disallowed or non-HTTPS download URL.";
                return out;
            }
            URL url = new URL(entry.downloadUrl);

            Request.Builder reqBuilder = new Request.Builder()
                    .url(url)
                    .header("User-Agent", "ArtDeskWinEngine/2.0 (Android)")
                    .header("Accept-Encoding", "identity");

            if (existingBytes > 0L) {
                reqBuilder.header("Range", "bytes=" + existingBytes + "-");
            }

            try (Response response = httpClient.newCall(reqBuilder.build()).execute()) {
                int code = response.code();
                out.httpStatus = code;
                String finalUrl = response.request().url().toString();
                if (!ComponentManifest.isSafeResolvedHttpsUrl(finalUrl)) {
                    out.errorCategory = "http";
                    out.error = "Server redirected to a disallowed or non-HTTPS host (blocked).";
                    return out;
                }

                if (code == 416 && existingBytes > 0L) {
                    if (!partFile.renameTo(finalFile)) {
                        out.errorCategory = "permission";
                        out.error = "Failed to finalize cached partial download.";
                        return out;
                    }
                    out.ok = true;
                    out.supportsRange = true;
                    out.downloadedBytes = finalFile.length();
                    out.totalBytes = finalFile.length();
                    return out;
                }
                if (!response.isSuccessful() && code != 206) {
                    out.errorCategory = "http";
                    out.retryable = code == 429 || (code >= 500 && code <= 599);
                    out.error = "HTTP " + code + " " + response.message();
                    return out;
                }

                String acceptRanges = response.header("Accept-Ranges", "");
                String contentRange = response.header("Content-Range", "");
                out.supportsRange = code == 206 || acceptRanges.toLowerCase().contains("bytes");

                ResponseBody body = response.body();
                if (body == null) {
                    out.error = "Server returned an empty response body.";
                    return out;
                }

                long startOffset = 0L;
                Long totalBytes = null;
                if (code == 206 && contentRange != null && contentRange.contains("/")) {
                    startOffset = existingBytes;
                    String totalStr = contentRange.substring(contentRange.lastIndexOf('/') + 1).trim();
                    if (!"*".equals(totalStr)) {
                        try { totalBytes = Long.parseLong(totalStr); } catch (NumberFormatException ignored) {}
                    }
                } else {
                    if (existingBytes > 0L && partFile.exists()) partFile.delete();
                    long cl = body.contentLength();
                    totalBytes = cl >= 0 ? cl : null;
                }

                out.totalBytes = totalBytes;
                long received = startOffset;
                long windowStartMs = System.currentTimeMillis();
                long windowBytes = 0L;
                long lastUiUpdateMs = 0L;
                long smoothedSpeed = 0L;

                try (InputStream is = body.byteStream();
                     RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                    raf.seek(startOffset);
                    byte[] buffer = new byte[65536];
                    int read;
                    while ((read = is.read(buffer)) != -1) {
                        if (isStopped() || isCancelledFlag(context)) {
                            out.cancelled = true;
                            out.downloadedBytes = received;
                            return out;
                        }
                        if (isPaused(context)) {
                            out.paused = true;
                            out.downloadedBytes = received;
                            return out;
                        }

                        raf.write(buffer, 0, read);
                        received += read;
                        windowBytes += read;

                        long now = System.currentTimeMillis();
                        long dtWindow = now - windowStartMs;
                        if (dtWindow >= 500L) {
                            long instantSpeed = Math.round((windowBytes * 1000.0) / Math.max(1L, dtWindow));
                            smoothedSpeed = smoothedSpeed == 0L
                                    ? instantSpeed
                                    : Math.round(smoothedSpeed * 0.65 + instantSpeed * 0.35);
                            windowStartMs = now;
                            windowBytes = 0L;
                        }

                        if (now - lastUiUpdateMs >= 450L) {
                            lastUiUpdateMs = now;
                            Double pct = (totalBytes != null && totalBytes > 0L)
                                    ? Math.min(100.0, (received * 100.0) / totalBytes)
                                    : null;
                            Long etaSec = (totalBytes != null && smoothedSpeed > 0L && totalBytes > received)
                                    ? (totalBytes - received) / smoothedSpeed
                                    : null;
                            int intPct = pct != null ? (int) Math.round(pct) : 0;

                            putCompStatus(componentStatuses, entry.id, "downloading", intPct, received, totalBytes, false, null);
                            saveProgress("downloading", "Sedang Mengunduh", entry.id, entry.name, pct, received, totalBytes,
                                    smoothedSpeed, etaSec, Math.round((completedItems * 100f) / totalItems),
                                    out.supportsRange,
                                    "Mengunduh " + entry.name + " (" + formatMb(received)
                                            + " / " + (totalBytes != null ? formatMb(totalBytes) : "Unknown") + ")...",
                                    null, activeRepoUrl, componentStatuses, diagnostics, steps);
                            setForegroundAsync(createForegroundInfo("Mengunduh " + entry.name, intPct, pct == null));
                        }
                    }
                }

                if (finalFile.exists()) finalFile.delete();
                if (!partFile.renameTo(finalFile)) {
                    out.errorCategory = "permission";
                    out.error = "Failed to move completed download into cache.";
                    return out;
                }

                out.ok = true;
                out.downloadedBytes = received;
                if (out.totalBytes == null) out.totalBytes = received;
                return out;
            }
        } catch (IOException e) {
            out.errorCategory = "network";
            out.retryable = true;
            out.error = e.getMessage() != null ? e.getMessage() : "Network I/O error";
            return out;
        } catch (Exception e) {
            out.errorCategory = "exec";
            out.error = e.getMessage() != null ? e.getMessage() : "Download error";
            return out;
        }
    }

    private Result handlePaused(ComponentManifest.ComponentEntry entry, String activeRepoUrl, JSONObject componentStatuses, JSONArray diagnostics, JSONArray steps, int completedItems, int totalItems) {
        File partFile = new File(WinEngineInstaller.getCacheDir(context), entry.id + entry.getArchiveExtension() + ".part");
        long partial = partFile.exists() ? partFile.length() : 0L;
        putCompStatus(componentStatuses, entry.id, "paused", 0, partial, entry.fileSizeBytes, false, null);
        saveProgress("paused", "Belum Diunduh", entry.id, entry.name, null, partial, entry.fileSizeBytes, 0L, null,
                Math.round((completedItems * 100f) / totalItems), true,
                "Dijeda pada " + formatMb(partial) + ". Tekan Lanjut untuk melanjutkan.", null, activeRepoUrl, componentStatuses, diagnostics, steps);
        return Result.success();
    }

    private Result handleCancelled(String activeRepoUrl, JSONObject componentStatuses, JSONArray diagnostics, JSONArray steps) {
        saveProgress("cancelled", "Belum Diunduh", null, null, 0.0, 0L, null, 0L, null, 0, true,
                "Unduhan dibatalkan oleh pengguna. Data parsial disimpan di cache untuk dilanjutkan.", null, activeRepoUrl, componentStatuses, diagnostics, steps);
        return Result.success();
    }

    private Result failJob(String message, String activeRepoUrl, JSONObject componentStatuses, JSONArray diagnostics, JSONArray steps) {
        WinEngineInstaller.appendLog(context, "FAILED: " + message);
        saveProgress("failed", "Gagal", null, null, 0.0, 0L, null, 0L, null, 0, true, message, message, activeRepoUrl, componentStatuses, diagnostics, steps);
        notificationManager.notify(NOTIFICATION_ID, buildNotification("Windows Engine Gagal", message, 0, false));
        return Result.failure();
    }

    private void putDiagnostic(
            JSONArray list, String componentId, String componentName, String repoUrl,
            Integer httpStatus, String errorCategory, String message, int retryCount
    ) {
        try {
            JSONObject d = new JSONObject();
            d.put("componentId", componentId);
            d.put("componentName", componentName != null ? componentName : componentId);
            d.put("repositoryUrl", repoUrl != null ? repoUrl : JSONObject.NULL);
            d.put("httpStatus", httpStatus != null ? httpStatus : JSONObject.NULL);
            d.put("errorCategory", errorCategory != null ? errorCategory : "exec");
            d.put("message", message != null ? message : "Unknown error");
            d.put("retryCount", retryCount);
            d.put("timestamp", System.currentTimeMillis());
            list.put(d);
        } catch (Exception ignored) {
        }
    }

    private void putCompStatus(
            JSONObject map, String id, String status, int progressPct,
            long downloadedBytes, Long totalBytes, boolean checksumVerified, String error
    ) {
        try {
            JSONObject item = new JSONObject();
            item.put("status", status);
            item.put("progressPct", progressPct);
            item.put("downloadedBytes", downloadedBytes);
            item.put("totalBytes", totalBytes != null ? totalBytes : JSONObject.NULL);
            item.put("checksumVerified", checksumVerified);
            item.put("cached", downloadedBytes > 0L);
            if (error != null) item.put("error", error);
            map.put(id, item);
        } catch (Exception ignored) {
        }
    }

    private void saveProgress(
            String phase, String statusLabel, String currentId, String currentName,
            Double downloadPct, long downloadedBytes, Long totalBytes, long speedBps,
            Long etaSeconds, int installPct, boolean supportsRange, String message,
            String errorDetail, String activeRepoUrl, JSONObject componentStatuses,
            JSONArray diagnostics, JSONArray steps
    ) {
        try {
            JSONObject state = new JSONObject();
            state.put("phase", phase);
            state.put("statusLabel", statusLabel);
            state.put("currentComponentId", currentId != null ? currentId : JSONObject.NULL);
            state.put("currentComponentName", currentName != null ? currentName : JSONObject.NULL);
            state.put("downloadPct", downloadPct != null ? downloadPct : JSONObject.NULL);
            state.put("installPct", installPct);
            state.put("downloadedBytes", downloadedBytes);
            state.put("totalBytes", totalBytes != null ? totalBytes : JSONObject.NULL);
            state.put("downloadedMb", Math.round((downloadedBytes / (1024.0 * 1024.0)) * 100.0) / 100.0);
            state.put("downloadSpeedBytesPerSec", speedBps);
            state.put("etaSeconds", etaSeconds != null ? etaSeconds : JSONObject.NULL);
            state.put("supportsRange", supportsRange);
            state.put("message", message);
            state.put("errorDetail", errorDetail != null ? errorDetail : JSONObject.NULL);
            state.put("activeRepositoryUrl", activeRepoUrl != null ? activeRepoUrl : JSONObject.NULL);
            state.put("componentStatuses", componentStatuses);
            state.put("diagnostics", diagnostics);
            state.put("steps", steps);
            state.put("updatedAt", System.currentTimeMillis());
            WinEngineInstaller.writeText(WinEngineInstaller.getProgressStateFile(context), state.toString());
        } catch (Exception ignored) {
        }
    }

    private ForegroundInfo createForegroundInfo(String title, int progressPct, boolean indeterminate) {
        Notification notification = buildNotification(title, indeterminate ? "In progress..." : progressPct + "%", progressPct, indeterminate);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return new ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        }
        return new ForegroundInfo(NOTIFICATION_ID, notification);
    }

    private Notification buildNotification(String title, String contentText, int progressPct, boolean indeterminate) {
        Intent openIntent = new Intent(context, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(context, 0, openIntent, flags);

        return new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(title)
                .setContentText(contentText)
                .setOngoing(indeterminate || (progressPct > 0 && progressPct < 100))
                .setProgress(100, Math.max(0, Math.min(100, progressPct)), indeterminate)
                .setContentIntent(pendingIntent)
                .setOnlyAlertOnce(true)
                .build();
    }

    private static String formatMb(long bytes) {
        if (bytes < 1024L * 1024L) {
            return (bytes / 1024L) + " KB";
        }
        return String.format("%.1f MB", bytes / (1024.0 * 1024.0));
    }
}
