package com.artdesk.launcher.winengine;

import android.app.ActivityManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.StatFs;
import android.webkit.JavascriptInterface;

import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * Exposed to the Capacitor WebView as `window.ArtDeskWinEngineNative`.
 * Supports all legacy Runtime v1 APIs plus Universal Runtime Engine 2.0 endpoints:
 * Unified Installer, Repository Manager, Health Check, Adaptive Performance Engine,
 * safe Repair preserving user data, Roblox compatibility check, and APK Runtime separation.
 */
public class ArtDeskWinEngineBridge {

    private static final String PREFS_REPO = "artdesk_winengine_repo";
    private static final String PREF_REPO_URL = "custom_manifest_url";
    private static final String PREF_LAST_IDS = "last_component_ids_json";
    private static final String PREF_LAST_BOX86 = "last_include_box86";
    private static final String PREF_LAST_TRANSLATOR = "last_translator_engine";
    private static final String PREF_LAST_SKIP_VALID = "last_skip_valid";
    private static final String PREF_LAST_ALLOW_DUAL = "last_allow_dual";
    private static final String PREF_LAST_SNAPSHOT = "last_snapshot_id";

    private final Context context;
    private String lastManifestUrl = null;
    private String lastComponentIdsJson = null;
    private boolean lastIncludeBox86 = false;
    private String lastTranslatorEngine = "box64";
    private boolean lastSkipValid = true;
    private boolean lastAllowDual = false;
    private String lastSnapshotId = null;

    public ArtDeskWinEngineBridge(Context context) {
        this.context = context.getApplicationContext();
        SharedPreferences sp = context.getSharedPreferences(PREFS_REPO, Context.MODE_PRIVATE);
        String saved = sp.getString(PREF_REPO_URL, null);
        if (saved != null && !saved.trim().isEmpty()) {
            this.lastManifestUrl = saved.trim();
        }
        this.lastComponentIdsJson = sp.getString(PREF_LAST_IDS, null);
        this.lastIncludeBox86 = sp.getBoolean(PREF_LAST_BOX86, false);
        this.lastTranslatorEngine = sp.getString(PREF_LAST_TRANSLATOR, "box64");
        this.lastSkipValid = sp.getBoolean(PREF_LAST_SKIP_VALID, true);
        this.lastAllowDual = sp.getBoolean(PREF_LAST_ALLOW_DUAL, false);
        this.lastSnapshotId = sp.getString(PREF_LAST_SNAPSHOT, null);
    }

    private void persistLastJobState() {
        context.getSharedPreferences(PREFS_REPO, Context.MODE_PRIVATE)
                .edit()
                .putString(PREF_LAST_IDS, lastComponentIdsJson)
                .putBoolean(PREF_LAST_BOX86, lastIncludeBox86)
                .putString(PREF_LAST_TRANSLATOR, lastTranslatorEngine)
                .putBoolean(PREF_LAST_SKIP_VALID, lastSkipValid)
                .putBoolean(PREF_LAST_ALLOW_DUAL, lastAllowDual)
                .putString(PREF_LAST_SNAPSHOT, lastSnapshotId)
                .apply();
    }

    @JavascriptInterface
    public String getCpuAbi() {
        return Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown";
    }

    @JavascriptInterface
    public String getSupportedAbis() {
        JSONArray arr = new JSONArray();
        for (String abi : Build.SUPPORTED_ABIS) arr.put(abi);
        return arr.toString();
    }

    @JavascriptInterface
    public String getAndroidVersion() {
        return "Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")";
    }

    @JavascriptInterface
    public double getTotalRamMb() {
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            return mi.totalMem / (1024.0 * 1024.0);
        } catch (Exception e) {
            return -1;
        }
    }

    @JavascriptInterface
    public double getAvailableRamMb() {
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            return mi.availMem / (1024.0 * 1024.0);
        } catch (Exception e) {
            return -1;
        }
    }

    @JavascriptInterface
    public double getTotalStorageBytes() {
        try {
            StatFs stat = new StatFs(context.getFilesDir().getAbsolutePath());
            return stat.getTotalBytes();
        } catch (Exception e) {
            return -1;
        }
    }

    @JavascriptInterface
    public double getAvailableStorageBytes() {
        return WinEngineInstaller.getAvailableStorageBytes(context);
    }

    @JavascriptInterface
    public boolean supportsVulkan() {
        return ComponentManifest.deviceSupportsVulkan(context);
    }

    @JavascriptInterface
    public boolean hasInternetConnection() {
        return WinEngineDownloadWorker.hasInternetConnection(context);
    }

    @JavascriptInterface
    public boolean hasStoragePermission() {
        return true;
    }

    @JavascriptInterface
    public boolean isWineInstalled() {
        return WinEngineInstaller.hasExecutableBinary(context, "runtime/wine", "wine", "wine64");
    }

    @JavascriptInterface
    public boolean isBox64Installed() {
        return WinEngineInstaller.hasExecutableBinary(context, "runtime/box64", "box64");
    }

    @JavascriptInterface
    public boolean isBox86Installed() {
        return WinEngineInstaller.hasExecutableBinary(context, "runtime/box86", "box86");
    }

    @JavascriptInterface
    public boolean isFexInstalled() {
        return WinEngineInstaller.hasExecutableBinary(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
    }

    @JavascriptInterface
    public boolean isDxvkInstalled() {
        return new File(WinEngineInstaller.getEngineRoot(context), "runtime/dxvk").exists();
    }

    @JavascriptInterface
    public String getStorageDir() {
        return WinEngineInstaller.getEngineRoot(context).getAbsolutePath();
    }

    @JavascriptInterface
    public String getCacheDir() {
        return WinEngineInstaller.getCacheDir(context).getAbsolutePath();
    }

    // ===== Universal Runtime Engine 2.0: Hardware & Adaptive Performance =====

    @JavascriptInterface
    public String getHardwareProfileJson() {
        return WinEngineInstaller.getHardwareProfile(context).toString();
    }

    @JavascriptInterface
    public String getPerformanceRecommendationJson() {
        return WinEngineInstaller.getPerformanceRecommendation(context).toString();
    }

    // ===== Universal Runtime Engine 2.0: Repository Manager =====

    @JavascriptInterface
    public String getRepositoryConfigJson() {
        JSONObject out = new JSONObject();
        try {
            SharedPreferences sp = context.getSharedPreferences(PREFS_REPO, Context.MODE_PRIVATE);
            String url = sp.getString(PREF_REPO_URL, "");
            out.put("repositoryUrl", url != null ? url : "");
            out.put("configured", url != null && !url.trim().isEmpty());
        } catch (Exception ignored) {
        }
        return out.toString();
    }

    @JavascriptInterface
    public String setRepositoryUrlJson(String rawUrl) {
        JSONObject out = new JSONObject();
        try {
            String trimmed = rawUrl == null ? "" : rawUrl.trim();
            if (trimmed.isEmpty()) {
                context.getSharedPreferences(PREFS_REPO, Context.MODE_PRIVATE).edit().remove(PREF_REPO_URL).apply();
                lastManifestUrl = null;
                out.put("ok", true);
                out.put("repositoryUrl", "");
                return out.toString();
            }
            if (!ComponentManifest.isSafePublicHttpsUrl(trimmed)) {
                out.put("ok", false);
                out.put("error", "Repository URL must use a public HTTPS endpoint (local/private hosts blocked).");
                return out.toString();
            }
            context.getSharedPreferences(PREFS_REPO, Context.MODE_PRIVATE).edit().putString(PREF_REPO_URL, trimmed).apply();
            lastManifestUrl = trimmed;
            out.put("ok", true);
            out.put("repositoryUrl", trimmed);
        } catch (Exception e) {
            try { out.put("ok", false); out.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return out.toString();
    }

    @JavascriptInterface
    public String clearRepositoryUrlJson() {
        return setRepositoryUrlJson("");
    }

    @JavascriptInterface
    public String fetchRepositoryManifestJson(String optionalUrl) {
        JSONObject out = new JSONObject();
        try {
            String target = optionalUrl != null && !optionalUrl.trim().isEmpty()
                    ? optionalUrl.trim()
                    : lastManifestUrl;
            ComponentManifest manifest;
            if (target != null && !target.trim().isEmpty()) {
                manifest = ComponentManifest.fetchFromHttps(target.trim());
            } else {
                manifest = ComponentManifest.loadFromBundledAsset(context);
            }
            out.put("ok", true);
            out.put("schema", manifest.schema);
            out.put("repositoryName", manifest.repositoryName);
            out.put("manifest", new JSONObject(manifest.rawJson));
        } catch (Exception e) {
            try { out.put("ok", false); out.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return out.toString();
    }

    // ===== Unified Installer & Legacy Bundle Controls =====

    @JavascriptInterface
    public String startUnifiedInstallJson(String optionsJson) {
        return startBundleInstallJson(optionsJson);
    }

    @JavascriptInterface
    public String startBundleInstallJson(String optionsJson) {
        JSONObject resp = new JSONObject();
        try {
            JSONObject opts = new JSONObject(optionsJson);
            if (!opts.optBoolean("consentGranted", false)) {
                resp.put("ok", false);
                resp.put("error", "User consent is required before downloading.");
                return resp.toString();
            }
            if (!WinEngineDownloadWorker.hasInternetConnection(context)) {
                resp.put("ok", false);
                resp.put("error", "No internet connection detected. Connect and try again.");
                return resp.toString();
            }

            long freeBytes = WinEngineInstaller.getAvailableStorageBytes(context);
            if (freeBytes >= 0 && freeBytes < 256L * 1024L * 1024L) {
                resp.put("ok", false);
                resp.put("error", "Insufficient free storage (" + (freeBytes / (1024 * 1024)) + " MB free).");
                return resp.toString();
            }

            String explicitUrl = opts.isNull("manifestUrl") ? null : opts.optString("manifestUrl", null);
            if (explicitUrl != null && !explicitUrl.trim().isEmpty()) {
                if (!ComponentManifest.isSafePublicHttpsUrl(explicitUrl.trim())) {
                    resp.put("ok", false);
                    resp.put("error", "Repository URL blocked: must be a public HTTPS URL.");
                    return resp.toString();
                }
                lastManifestUrl = explicitUrl.trim();
            }

            JSONArray compIds = opts.optJSONArray("componentIds");
            lastComponentIdsJson = compIds != null ? compIds.toString() : "[]";
            lastIncludeBox86 = opts.optBoolean("includeBox86", false);
            lastTranslatorEngine = opts.optString("translatorEngine", "box64");
            lastSkipValid = opts.optBoolean("skipValidInstalled", true);
            lastAllowDual = opts.optBoolean("allowDualTranslators", false);
            lastSnapshotId = WinEngineInstaller.createRollbackSnapshot(context);
            persistLastJobState();

            enqueueWorker();

            resp.put("ok", true);
            resp.put("snapshotId", lastSnapshotId);
            return resp.toString();
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
            return resp.toString();
        }
    }

    private void enqueueWorker() {
        WinEngineDownloadWorker.setPaused(context, false);
        WinEngineDownloadWorker.setCancelled(context, false);

        Data input = new Data.Builder()
                .putString(WinEngineDownloadWorker.KEY_COMPONENT_IDS_JSON, lastComponentIdsJson != null ? lastComponentIdsJson : "[]")
                .putString(WinEngineDownloadWorker.KEY_MANIFEST_URL, lastManifestUrl != null ? lastManifestUrl : "")
                .putString(WinEngineDownloadWorker.KEY_SNAPSHOT_ID, lastSnapshotId != null ? lastSnapshotId : "")
                .putBoolean(WinEngineDownloadWorker.KEY_INCLUDE_BOX86, lastIncludeBox86)
                .putString(WinEngineDownloadWorker.KEY_TRANSLATOR_ENGINE, lastTranslatorEngine)
                .putBoolean(WinEngineDownloadWorker.KEY_SKIP_VALID, lastSkipValid)
                .putBoolean(WinEngineDownloadWorker.KEY_ALLOW_DUAL_TRANSLATORS, lastAllowDual)
                .build();

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(WinEngineDownloadWorker.class)
                .setInputData(input)
                .setConstraints(constraints)
                .build();

        WorkManager.getInstance(context).enqueueUniqueWork(
                WinEngineDownloadWorker.UNIQUE_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                req
        );
    }

    @JavascriptInterface
    public String pauseBundleInstallJson() {
        JSONObject resp = new JSONObject();
        try {
            WinEngineDownloadWorker.setPaused(context, true);
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp.toString();
    }

    @JavascriptInterface
    public String resumeBundleInstallJson() {
        JSONObject resp = new JSONObject();
        try {
            if (lastComponentIdsJson == null) {
                resp.put("ok", false);
                resp.put("error", "No paused download job available to resume.");
                return resp.toString();
            }
            enqueueWorker();
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp.toString();
    }

    @JavascriptInterface
    public String cancelBundleInstallJson() {
        JSONObject resp = new JSONObject();
        try {
            WinEngineDownloadWorker.setCancelled(context, true);
            WorkManager.getInstance(context).cancelUniqueWork(WinEngineDownloadWorker.UNIQUE_WORK_NAME);
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp.toString();
    }

    @JavascriptInterface
    public String retryBundleInstallJson() {
        return resumeBundleInstallJson();
    }

    @JavascriptInterface
    public String rollbackBundleInstallJson(String snapshotId) {
        JSONObject resp = new JSONObject();
        try {
            boolean ok = WinEngineInstaller.rollbackSnapshot(context, snapshotId);
            resp.put("ok", ok);
            if (!ok) resp.put("error", "Rollback snapshot could not be restored.");
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp.toString();
    }

    @JavascriptInterface
    public String repairSingleComponentJson(String componentId) {
        JSONObject resp = new JSONObject();
        try {
            if (componentId == null || componentId.trim().isEmpty()) {
                resp.put("ok", false);
                resp.put("error", "Component ID kosong.");
                return resp.toString();
            }
            if (!WinEngineDownloadWorker.hasInternetConnection(context)) {
                resp.put("ok", false);
                resp.put("error", "Tidak ada koneksi internet untuk memperbaiki/mengunduh ulang komponen.");
                return resp.toString();
            }
            JSONArray arr = new JSONArray();
            arr.put(componentId.trim());
            lastComponentIdsJson = arr.toString();
            lastSkipValid = false; // Force re-download & re-verification for repaired component
            lastSnapshotId = WinEngineInstaller.createRollbackSnapshot(context);
            persistLastJobState();
            enqueueWorker();
            resp.put("ok", true);
            resp.put("componentId", componentId.trim());
            return resp.toString();
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
            return resp.toString();
        }
    }

    @JavascriptInterface
    public String repairRuntimePreserveDataJson() {
        return WinEngineInstaller.repairRuntimePreserveData(context).toString();
    }

    @JavascriptInterface
    public String cleanTempCacheJson() {
        return clearPackageCacheJson();
    }

    @JavascriptInterface
    public String clearPackageCacheJson() {
        JSONObject resp = new JSONObject();
        try {
            long freed = WinEngineInstaller.cleanupTempArchives(context);
            resp.put("ok", true);
            resp.put("freedBytes", freed);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp.toString();
    }

    @JavascriptInterface
    public String getBundleInstallStateJson() {
        try {
            File f = WinEngineInstaller.getProgressStateFile(context);
            if (!f.exists()) return "null";
            return WinEngineInstaller.readText(f);
        } catch (Exception e) {
            return "null";
        }
    }

    @JavascriptInterface
    public String getInstalledStateJson() {
        return WinEngineInstaller.loadInstalledState(context).toString();
    }

    @JavascriptInterface
    public String runHealthCheckJson() {
        return WinEngineInstaller.runRuntimeHealthCheck(context).toString();
    }

    @JavascriptInterface
    public String runComponentSelfTestJson(String componentId) {
        return WinEngineInstaller.runComponentSelfTest(context, componentId).toString();
    }

    @JavascriptInterface
    public String getInstallerDiagnosticsJson() {
        JSONObject out = new JSONObject();
        try {
            File progressFile = WinEngineInstaller.getProgressStateFile(context);
            File selfTestFile = WinEngineInstaller.getSelfTestFile(context);
            out.put("abi", getCpuAbi());
            out.put("storageDir", WinEngineInstaller.getEngineRoot(context).getAbsolutePath());
            out.put("activeRepositoryUrl", lastManifestUrl != null ? lastManifestUrl : "bundled://public/winengine-manifest.json");
            out.put("filesDirExecRestricted", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    && context.getApplicationInfo().targetSdkVersion >= Build.VERSION_CODES.Q);
            out.put("targetSdkVersion", context.getApplicationInfo().targetSdkVersion);
            out.put("progress", progressFile.exists() ? new JSONObject(WinEngineInstaller.readText(progressFile)) : JSONObject.NULL);
            out.put("selfTest", selfTestFile.exists() ? new JSONObject(WinEngineInstaller.readText(selfTestFile)) : JSONObject.NULL);
            out.put("installed", WinEngineInstaller.loadInstalledState(context));
        } catch (Exception e) {
            try { out.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return out.toString();
    }

    @JavascriptInterface
    public String runPostInstallDiagnosticsJson() {
        return WinEngineInstaller.runPostInstallDiagnostics(context).toString();
    }

    @JavascriptInterface
    public String provisionNamedPrefixJson(String prefixId, String configJson) {
        JSONObject out = new JSONObject();
        try {
            JSONObject cfg = configJson != null && !configJson.isEmpty() ? new JSONObject(configJson) : new JSONObject();
            File dir = WinEngineInstaller.provisionNamedPrefix(context, prefixId, cfg);
            out.put("ok", true);
            out.put("prefixPath", dir.getAbsolutePath());
        } catch (Exception e) {
            try { out.put("ok", false); out.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return out.toString();
    }

    @JavascriptInterface
    public String checkRobloxCompatibilityJson() {
        return WinEngineInstaller.checkRobloxStudioCompatibility(context).toString();
    }

    // ===== Strict Android Native APK Runtime Separation =====

    @JavascriptInterface
    public String getInstalledApksJson(boolean includeSystem) {
        return WinEngineInstaller.listInstalledApks(context, includeSystem).toString();
    }

    @JavascriptInterface
    public String launchApkJson(String packageName) {
        return WinEngineInstaller.openApkPackage(context, packageName).toString();
    }

    @JavascriptInterface
    public String openApkInfoJson(String packageName) {
        return WinEngineInstaller.openApkInfo(context, packageName).toString();
    }

    @JavascriptInterface
    public String uninstallApkJson(String packageName) {
        return WinEngineInstaller.uninstallApkPackage(context, packageName).toString();
    }

    @JavascriptInterface
    public String installLocalApkJson(String path) {
        return WinEngineInstaller.launchApkInstaller(context, path).toString();
    }

    // ===== Real Windows Engine Lifecycle Controls =====
    @JavascriptInterface
    public String startEngineJson(String optionsJson) {
        try {
            JSONObject opts = optionsJson != null && !optionsJson.trim().isEmpty()
                    ? new JSONObject(optionsJson)
                    : new JSONObject();
            return WinEngineInstaller.startEngine(context, opts).toString();
        } catch (Exception e) {
            JSONObject err = new JSONObject();
            try {
                err.put("ok", false);
                err.put("status", "error");
                err.put("error", e.getMessage());
            } catch (Exception ignored) {
            }
            return err.toString();
        }
    }

    @JavascriptInterface
    public String stopEngineJson() {
        return WinEngineInstaller.stopEngine(context).toString();
    }

    @JavascriptInterface
    public String getEngineProcessStatusJson() {
        return WinEngineInstaller.getEngineProcessStatus(context).toString();
    }

    @JavascriptInterface
    public String getEngineVersionJson() {
        JSONObject out = new JSONObject();
        try {
            out.put("version", WinEngineInstaller.getEngineVersion(context));
        } catch (Exception ignored) {
        }
        return out.toString();
    }

    @JavascriptInterface
    public String getRuntimeLogsJson() {
        JSONArray arr = new JSONArray();
        try {
            File f = WinEngineInstaller.getLogsFile(context);
            if (f.exists()) {
                String[] lines = WinEngineInstaller.readText(f).split("\n");
                int start = Math.max(0, lines.length - 120);
                for (int i = start; i < lines.length; i++) {
                    if (!lines[i].trim().isEmpty()) arr.put(lines[i]);
                }
            }
        } catch (Exception ignored) {
        }
        return arr.toString();
    }
}
