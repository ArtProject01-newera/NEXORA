package com.artdesk.launcher.winengine;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.ConfigurationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.StatFs;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.gzip.GzipCompressorInputStream;
import org.apache.commons.compress.compressors.xz.XZCompressorInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Real automatic installer & runtime health manager for ArtDesk Universal Runtime Engine 2.0:
 * - Safe TAR.GZ / TAR.XZ / ZIP extraction (canonical path traversal / Zip Slip protection)
 * - Isolated Wine prefix directory layout provisioning (default & named prefixes, never touches user data)
 * - Real binary self-test probe (never marks Installed unless actual execution succeeds)
 * - Dynamic hardware & Adaptive Performance profile (reserves OS RAM headroom on 8 GB devices)
 * - Safe Repair & Rollback preserving user data under drive_c/Users
 * - Strict runtime separation for Android APK PackageManager operations
 */
public class WinEngineInstaller {

    private static final Pattern SAFE_PREFIX_ID = Pattern.compile("^[a-zA-Z0-9_-]{1,48}$");
    private static final Pattern SAFE_PACKAGE_NAME = Pattern.compile("^[a-zA-Z0-9_]+(\\.[a-zA-Z0-9_]+)+$");

    public static File getEngineRoot(Context context) {
        return new File(context.getFilesDir(), "winengine");
    }

    public static File getCacheDir(Context context) {
        File dir = new File(getEngineRoot(context), "cache");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    public static File getStateDir(Context context) {
        File dir = new File(getEngineRoot(context), "state");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    public static File getRollbackDir(Context context, String snapshotId) {
        File safeParent = new File(getEngineRoot(context), "rollback");
        if (!safeParent.exists()) safeParent.mkdirs();
        String safeId = snapshotId.replaceAll("[^a-zA-Z0-9_-]", "");
        return new File(safeParent, safeId);
    }

    public static File getInstalledStateFile(Context context) {
        return new File(getStateDir(context), "installed.json");
    }

    public static File getProgressStateFile(Context context) {
        return new File(getStateDir(context), "progress.json");
    }

    public static File getSelfTestFile(Context context) {
        return new File(getStateDir(context), "selftest.json");
    }

    public static File getLogsFile(Context context) {
        return new File(getStateDir(context), "runtime.log");
    }

    public static File getEngineStateFile(Context context) {
        return new File(getStateDir(context), "engine_state.json");
    }

    private static volatile Process activeEngineProcess = null;
    private static volatile long activeEngineStartedAt = 0L;
    private static volatile String activeTranslatorName = "none";
    private static volatile boolean activeLowResource = false;

    private static synchronized boolean isProcessRunning() {
        Process p = activeEngineProcess;
        if (p == null) return false;
        try {
            p.exitValue();
            return false;
        } catch (IllegalThreadStateException alive) {
            return true;
        }
    }

    private static String extractSafePid(Process p) {
        if (p == null) return null;
        try {
            java.lang.reflect.Field f = p.getClass().getDeclaredField("pid");
            f.setAccessible(true);
            Object v = f.get(p);
            return v != null ? String.valueOf(v) : null;
        } catch (Throwable ignored) {
            return null;
        }
    }

    public static String getEngineVersion(Context context) {
        try {
            JSONObject installed = loadInstalledState(context);
            JSONObject wine = installed.optJSONObject("wine-core");
            if (wine != null) {
                String v = wine.optString("version", "").trim();
                if (!v.isEmpty()) return v;
            }
            if (hasExecutableBinary(context, "runtime/wine", "wine", "wine64")) {
                return "detected-local";
            }
        } catch (Exception ignored) {
        }
        return "uninstalled";
    }

    private static void saveEngineState(
            Context context,
            String status,
            String translator,
            boolean lowResource,
            long startedAt,
            String pid,
            String lastError
    ) {
        try {
            JSONObject s = new JSONObject();
            s.put("status", status);
            s.put("translator", translator != null ? translator : "none");
            s.put("lowResourceMode", lowResource);
            s.put("startedAt", startedAt);
            s.put("pid", pid != null ? pid : JSONObject.NULL);
            s.put("version", getEngineVersion(context));
            s.put("lastError", lastError != null ? lastError : JSONObject.NULL);
            s.put("updatedAt", System.currentTimeMillis());
            writeText(getEngineStateFile(context), s.toString());
        } catch (Exception ignored) {
        }
    }

    /**
     * Real Windows Engine startup sequence:
     * - Verifies CPU ABI & RAM headroom
     * - Verifies Wine + translation layer binaries exist on disk
     * - Provisions isolated prefix directory if missing
     * - Runs wineserver / wineboot startup check (never fakes running state when runtime is absent)
     */
    public static synchronized JSONObject startEngine(Context context, JSONObject options) {
        JSONObject out = new JSONObject();
        try {
            boolean lowResource = options != null && options.optBoolean("lowResourceMode", false);
            String requestedMode = options != null ? options.optString("adaptiveMode", lowResource ? "low" : "balanced") : "balanced";
            String requestedTranslator = options != null ? options.optString("translator", "box64") : "box64";
            int requestedCpuLimit = options != null ? Math.max(1, options.optInt("cpuLimit", lowResource ? 2 : 4)) : (lowResource ? 2 : 4);
            boolean powerSaver = options != null && options.optBoolean("powerSaver", lowResource);
            if ("low".equalsIgnoreCase(requestedMode)) {
                lowResource = true;
                powerSaver = true;
            }

            if (isProcessRunning()) {
                out.put("ok", true);
                out.put("status", "running");
                out.put("pid", extractSafePid(activeEngineProcess));
                out.put("startedAt", activeEngineStartedAt);
                out.put("version", getEngineVersion(context));
                out.put("translator", activeTranslatorName);
                out.put("lowResourceMode", activeLowResource);
                out.put("message", "Windows Engine is already running.");
                return out;
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
                String msg = "Android API " + Build.VERSION.SDK_INT + " is not supported. Minimum required is Android 5.0 (API 21).";
                saveEngineState(context, "error", "none", lowResource, 0L, null, msg);
                appendLog(context, "StartEngine FAILED: " + msg);
                out.put("ok", false);
                out.put("status", "error");
                out.put("errorCode", "OS_UNSUPPORTED");
                out.put("error", msg);
                return out;
            }

            String abi = Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown";
            boolean isArm64 = abi.contains("arm64") || abi.contains("aarch64");
            boolean isArm32 = !isArm64 && (abi.contains("armeabi") || abi.contains("armv7") || abi.contains("v7a"));
            boolean isX86_64 = abi.contains("x86_64");
            boolean isX86 = !isX86_64 && abi.contains("x86");
            if (!isArm64 && !isArm32 && !isX86_64 && !isX86) {
                String msg = "Unsupported CPU architecture (" + abi + "). Windows Engine supports ARM64, ARM32 (32-bit runtime), x86_64, or x86.";
                saveEngineState(context, "error", "none", lowResource, 0L, null, msg);
                appendLog(context, "StartEngine FAILED: " + msg);
                out.put("ok", false);
                out.put("status", "error");
                out.put("errorCode", "ARCH_UNSUPPORTED");
                out.put("error", msg);
                return out;
            }

            File wineBin = findExecutableBinary(context, "runtime/wine", "wine", "wine64");
            File wineserverBin = findExecutableBinary(context, "runtime/wine", "wineserver");
            File box64Bin = findExecutableBinary(context, "runtime/box64", "box64");
            File box86Bin = findExecutableBinary(context, "runtime/box86", "box86");
            File fexBin = findExecutableBinary(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
            File translatorBin = null;
            String chosenTranslator = "native";
            if (isArm64) {
                translatorBin = "fex-emu".equalsIgnoreCase(requestedTranslator) ? fexBin : box64Bin;
                chosenTranslator = "fex-emu".equalsIgnoreCase(requestedTranslator) ? "fex-emu" : "box64";
                if (translatorBin == null) {
                    if (box64Bin != null) {
                        translatorBin = box64Bin;
                        chosenTranslator = "box64";
                    } else if (fexBin != null) {
                        translatorBin = fexBin;
                        chosenTranslator = "fex-emu";
                    }
                }
            } else if (isArm32) {
                translatorBin = box86Bin;
                chosenTranslator = "box86";
                lowResource = true;
            }

            // Distinguish missing binaries (setup incomplete) vs corrupt/wrong-ABI files (real error)
            JSONArray invalidDetails = new JSONArray();
            if (wineBin == null) {
                String badWine = describeInvalidBinaryCandidate(context, "runtime/wine", "wine", "wine64");
                if (badWine != null) invalidDetails.put(badWine);
            }
            if (isArm64 && translatorBin == null) {
                String badBox64 = describeInvalidBinaryCandidate(context, "runtime/box64", "box64");
                String badFex = describeInvalidBinaryCandidate(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
                if (badBox64 != null) invalidDetails.put(badBox64);
                if (badFex != null) invalidDetails.put(badFex);
            }
            if (isArm32 && translatorBin == null) {
                String badBox86 = describeInvalidBinaryCandidate(context, "runtime/box86", "box86");
                if (badBox86 != null) invalidDetails.put(badBox86);
            }

            if (invalidDetails.length() > 0) {
                String msg = "Invalid or incompatible runtime binary detected: " + invalidDetails.toString() + ". Reinstall compatible runtime packages for " + abi + ".";
                saveEngineState(context, "error", "none", lowResource, 0L, null, msg);
                appendLog(context, "StartEngine FAILED (RUNTIME_INVALID): " + msg);
                out.put("ok", false);
                out.put("status", "error");
                out.put("errorCode", "RUNTIME_INVALID");
                out.put("invalidComponents", invalidDetails);
                out.put("error", msg);
                return out;
            }

            JSONArray missing = new JSONArray();
            if (wineBin == null) missing.put("wine-core");
            if (isArm64 && translatorBin == null) missing.put("box64 / fex-emu");
            if (isArm32 && translatorBin == null) missing.put("box86 (ARM32)");

            if (missing.length() > 0) {
                String msg = "Required runtime components are missing: " + missing.toString() + ".";
                saveEngineState(context, "stopped", "none", lowResource, 0L, null, msg);
                appendLog(context, "StartEngine BLOCKED (RUNTIME_MISSING): " + msg);
                out.put("ok", false);
                out.put("status", "stopped");
                out.put("errorCode", "RUNTIME_MISSING");
                out.put("missingComponents", missing);
                out.put("error", msg);
                return out;
            }

            // Adaptive safe free-RAM guard (never blindly locks out 2–3 GB devices in Low Mode!)
            long minFreeMb = "low".equalsIgnoreCase(requestedMode) || isArm32 ? 256L
                    : "balanced".equalsIgnoreCase(requestedMode) ? 384L
                    : "performance".equalsIgnoreCase(requestedMode) ? 512L : 768L;
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                long availMb = Math.round(mi.availMem / (1024.0 * 1024.0));
                if (availMb < minFreeMb || (mi.lowMemory && availMb < 180L)) {
                    String msg = "Free RAM too low (" + availMb + " MB free, safe minimum " + minFreeMb + " MB for " + requestedMode + " mode). Close background apps or switch to Low Mode.";
                    saveEngineState(context, "error", chosenTranslator, lowResource, 0L, null, msg);
                    appendLog(context, "StartEngine BLOCKED (LOW_MEMORY): " + msg);
                    out.put("ok", false);
                    out.put("status", "error");
                    out.put("errorCode", "LOW_MEMORY");
                    out.put("error", msg);
                    return out;
                }
            }

            provisionDefaultPrefix(context);
            File prefixDir = new File(getEngineRoot(context), "prefixes/default");

            File launchBin = wineserverBin != null ? wineserverBin : wineBin;
            int launchMachine = readElfMachine(launchBin);
            boolean launchNeedsTranslator = (isArm64 || isArm32) && (launchMachine == 62 || launchMachine == 3);
            ProcessBuilder pb;
            if (launchNeedsTranslator && translatorBin != null) {
                pb = new ProcessBuilder(
                        translatorBin.getAbsolutePath(),
                        launchBin.getAbsolutePath(),
                        wineserverBin != null ? "-p" : "--version"
                );
            } else {
                pb = new ProcessBuilder(
                        launchBin.getAbsolutePath(),
                        wineserverBin != null ? "-p" : "--version"
                );
            }
            pb.directory(prefixDir);
            pb.redirectErrorStream(true);
            applyRuntimeEnvironment(context, pb.environment(), prefixDir, (lowResource || powerSaver) ? "-all" : "err+all");
            int availCores = Math.max(1, Runtime.getRuntime().availableProcessors());
            int cappedCores = Math.min(availCores, requestedCpuLimit);
            pb.environment().put("WINE_CPU_TOPOLOGY", String.valueOf(cappedCores));
            if ("box64".equals(chosenTranslator)) {
                pb.environment().put("BOX64_MAXCPU", String.valueOf(cappedCores));
                pb.environment().put("BOX64_DYNAREC_SAFEFLAGS", (lowResource || powerSaver) ? "1" : "0");
                pb.environment().put("BOX64_DYNAREC_BIGBLOCK", (lowResource || powerSaver) ? "0" : "2");
            } else if ("box86".equals(chosenTranslator)) {
                pb.environment().put("BOX86_MAXCPU", String.valueOf(cappedCores));
                pb.environment().put("BOX86_DYNAREC_SAFEFLAGS", "1");
                pb.environment().put("BOX86_DYNAREC_BIGBLOCK", "0");
            }

            appendLog(context, "Starting Windows Engine (mode=" + requestedMode + ", arch=" + abi + ", translator=" + chosenTranslator + ", wrapped=" + launchNeedsTranslator + ", cpuCap=" + cappedCores + ", powerSaver=" + powerSaver + ")...");
            Process proc = pb.start();
            // Brief startup probe to catch immediate crashes/missing shared libs
            try {
                boolean exitedEarly = proc.waitFor(450, TimeUnit.MILLISECONDS);
                if (exitedEarly && proc.exitValue() != 0) {
                    ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
                    try (InputStream is = proc.getInputStream()) {
                        byte[] buf = new byte[1024];
                        int n;
                        while ((n = is.read(buf)) != -1 && errBuf.size() < 4096) {
                            errBuf.write(buf, 0, n);
                        }
                    }
                    String errText = new String(errBuf.toByteArray(), StandardCharsets.UTF_8).trim();
                    String msg = "Engine exited immediately (code " + proc.exitValue() + ")" + (errText.isEmpty() ? "." : ": " + errText);
                    saveEngineState(context, "error", chosenTranslator, lowResource, 0L, null, msg);
                    appendLog(context, "StartEngine FAILED: " + msg);
                    out.put("ok", false);
                    out.put("status", "error");
                    out.put("errorCode", "START_FAILED");
                    out.put("error", msg);
                    return out;
                }
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
            }

            long startedAt = System.currentTimeMillis();
            activeEngineProcess = proc;
            activeEngineStartedAt = startedAt;
            activeTranslatorName = chosenTranslator;
            activeLowResource = lowResource;
            String pid = extractSafePid(proc);
            saveEngineState(context, "running", chosenTranslator, lowResource, startedAt, pid, null);
            appendLog(context, "Windows Engine started (pid=" + (pid != null ? pid : "n/a") + ", translator=" + chosenTranslator + ").");

            out.put("ok", true);
            out.put("status", "running");
            out.put("pid", pid != null ? pid : JSONObject.NULL);
            out.put("startedAt", startedAt);
            out.put("version", getEngineVersion(context));
            out.put("translator", chosenTranslator);
            out.put("lowResourceMode", lowResource);
            out.put("message", "Windows Engine started successfully.");
            return out;
        } catch (Exception e) {
            String rawMsg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            String errorCode = isPermissionExecError(rawMsg) ? "PERMISSION_DENIED" : "START_FAILED";
            String msg = "PERMISSION_DENIED".equals(errorCode)
                    ? "Execution blocked by Android SELinux/permission policy (EACCES): " + rawMsg
                    : "Failed to start Windows Engine: " + rawMsg;
            saveEngineState(context, "error", "none", false, 0L, null, msg);
            appendLog(context, "StartEngine EXCEPTION (" + errorCode + "): " + msg);
            try {
                out.put("ok", false);
                out.put("status", "error");
                out.put("errorCode", errorCode);
                out.put("error", msg);
            } catch (Exception ignored) {
            }
            return out;
        }
    }

    public static synchronized JSONObject stopEngine(Context context) {
        JSONObject out = new JSONObject();
        try {
            boolean hadProcess = false;
            Process p = activeEngineProcess;
            if (p != null) {
                hadProcess = true;
                try {
                    p.destroy();
                    if (!p.waitFor(1500, TimeUnit.MILLISECONDS)) {
                        p.destroyForcibly();
                    }
                } catch (InterruptedException ie) {
                    p.destroyForcibly();
                    Thread.currentThread().interrupt();
                } catch (Throwable ignored) {
                }
            }
            // Attempt clean wineserver shutdown if binary exists
            File wineserver = findExecutableBinary(context, "runtime/wine", "wineserver");
            if (wineserver != null) {
                try {
                    Process stopServer = new ProcessBuilder(wineserver.getAbsolutePath(), "-k").start();
                    stopServer.waitFor(1500, TimeUnit.MILLISECONDS);
                } catch (Throwable ignored) {
                }
            }
            activeEngineProcess = null;
            activeEngineStartedAt = 0L;
            activeTranslatorName = "none";
            saveEngineState(context, "stopped", "none", activeLowResource, 0L, null, null);
            appendLog(context, hadProcess ? "Windows Engine process stopped cleanly." : "Windows Engine set to stopped.");
            out.put("ok", true);
            out.put("status", "stopped");
            out.put("stoppedAt", System.currentTimeMillis());
            out.put("message", hadProcess ? "Windows Engine stopped." : "Windows Engine is stopped.");
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("error", e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return out;
    }

    public static JSONObject getEngineProcessStatus(Context context) {
        JSONObject out = new JSONObject();
        try {
            boolean running = isProcessRunning();
            long uptimeSec = running && activeEngineStartedAt > 0
                    ? Math.max(0L, (System.currentTimeMillis() - activeEngineStartedAt) / 1000L)
                    : 0L;
            out.put("running", running);
            out.put("status", running ? "running" : "stopped");
            out.put("pid", running ? extractSafePid(activeEngineProcess) : JSONObject.NULL);
            out.put("startedAt", running ? activeEngineStartedAt : JSONObject.NULL);
            out.put("uptimeSeconds", uptimeSec);
            out.put("version", getEngineVersion(context));
            out.put("translator", running ? activeTranslatorName : "none");
            out.put("lowResourceMode", activeLowResource);
            out.put("storageUsedBytes", getFolderSizeBytes(getEngineRoot(context)));
            out.put("cacheSizeBytes", getFolderSizeBytes(getCacheDir(context)));
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                out.put("totalRamMb", Math.round(mi.totalMem / (1024.0 * 1024.0)));
                out.put("availableRamMb", Math.round(mi.availMem / (1024.0 * 1024.0)));
                out.put("lowMemory", mi.lowMemory);
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public static void appendLog(Context context, String line) {
        try {
            File logFile = getLogsFile(context);
            String stamped = "[" + System.currentTimeMillis() + "] " + line + "\n";
            try (FileOutputStream fos = new FileOutputStream(logFile, true)) {
                fos.write(stamped.getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException ignored) {
        }
    }

    public static long getAvailableStorageBytes(Context context) {
        try {
            StatFs stat = new StatFs(context.getFilesDir().getAbsolutePath());
            return stat.getAvailableBytes();
        } catch (Exception e) {
            return -1L;
        }
    }

    public static long getTotalStorageBytes(Context context) {
        try {
            StatFs stat = new StatFs(context.getFilesDir().getAbsolutePath());
            return stat.getTotalBytes();
        } catch (Exception e) {
            return -1L;
        }
    }

    public static long getFolderSizeBytes(File dir) {
        if (dir == null || !dir.exists()) return 0L;
        if (dir.isFile()) return dir.length();
        long total = 0L;
        File[] children = dir.listFiles();
        if (children != null) {
            for (File c : children) total += getFolderSizeBytes(c);
        }
        return total;
    }

    /**
     * Deletes temporary downloaded archives (.tar.gz, .tar.xz, .zip, .part) after installation succeeds.
     * Never touches runtime binaries or user prefix data.
     */
    public static long cleanupTempArchives(Context context) {
        File cacheDir = getCacheDir(context);
        long freed = 0L;
        File[] files = cacheDir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.isFile()) {
                    long len = f.length();
                    if (f.delete()) freed += len;
                }
            }
        }
        appendLog(context, "Cleaned temporary archives from cache (" + freed + " bytes freed).");
        return freed;
    }

    public static String createRollbackSnapshot(Context context) throws IOException {
        String snapshotId = "snap_" + System.currentTimeMillis();
        File snapDir = getRollbackDir(context, snapshotId);
        if (!snapDir.mkdirs()) {
            throw new IOException("Failed to create rollback snapshot directory.");
        }
        File installedJson = getInstalledStateFile(context);
        if (installedJson.exists()) {
            copyFile(installedJson, new File(snapDir, "installed.json"));
        }
        File runtimeDir = new File(getEngineRoot(context), "runtime");
        if (runtimeDir.exists()) {
            File backupMeta = new File(snapDir, "runtime_paths.json");
            JSONArray list = new JSONArray();
            File[] children = runtimeDir.listFiles();
            if (children != null) {
                for (File c : children) {
                    list.put(c.getName());
                }
            }
            writeText(backupMeta, list.toString());
        }
        appendLog(context, "Created rollback snapshot: " + snapshotId);
        return snapshotId;
    }

    /**
     * Rolls back runtime metadata and newly created runtime folders ONLY.
     * Never deletes user files inside prefixes/.
     */
    public static boolean rollbackSnapshot(Context context, String snapshotId) {
        try {
            File snapDir = getRollbackDir(context, snapshotId);
            if (!snapDir.exists()) {
                appendLog(context, "Rollback snapshot not found: " + snapshotId);
                return false;
            }
            File savedInstalled = new File(snapDir, "installed.json");
            File currentInstalled = getInstalledStateFile(context);
            if (savedInstalled.exists()) {
                copyFile(savedInstalled, currentInstalled);
            } else if (currentInstalled.exists()) {
                currentInstalled.delete();
            }

            File runtimeDir = new File(getEngineRoot(context), "runtime");
            File backupMeta = new File(snapDir, "runtime_paths.json");
            if (runtimeDir.exists() && backupMeta.exists()) {
                JSONArray previous = new JSONArray(readText(backupMeta));
                File[] currentChildren = runtimeDir.listFiles();
                if (currentChildren != null) {
                    for (File child : currentChildren) {
                        boolean existedBefore = false;
                        for (int i = 0; i < previous.length(); i++) {
                            if (child.getName().equals(previous.optString(i))) {
                                existedBefore = true;
                                break;
                            }
                        }
                        if (!existedBefore) {
                            deleteRecursively(child);
                        }
                    }
                }
            }
            appendLog(context, "Rollback completed cleanly for snapshot: " + snapshotId + " (user data preserved).");
            return true;
        } catch (Exception e) {
            appendLog(context, "Rollback failed: " + e.getMessage());
            return false;
        }
    }

    public static void extractArchiveSafely(File archiveFile, String archiveFormat, File targetDir) throws IOException {
        File parentDir = targetDir.getParentFile();
        if (parentDir != null && !parentDir.exists() && !parentDir.mkdirs()) {
            throw new IOException("Cannot create parent directory: " + parentDir.getAbsolutePath());
        }

        // Atomic staging extraction: never wipe an existing valid install if extraction fails mid-way.
        File stagingDir = new File(parentDir, targetDir.getName() + ".tmp_extract");
        File backupDir = new File(parentDir, targetDir.getName() + ".tmp_bak");
        if (stagingDir.exists()) deleteRecursively(stagingDir);
        if (backupDir.exists()) deleteRecursively(backupDir);
        if (!stagingDir.mkdirs()) {
            throw new IOException("Cannot create staging directory: " + stagingDir.getAbsolutePath());
        }

        String fmt = archiveFormat != null ? archiveFormat.trim().toLowerCase(Locale.US) : "";
        String canonicalBase = stagingDir.getCanonicalPath() + File.separator;

        try {
            if ("tar.gz".equals(fmt) || "tgz".equals(fmt)) {
                extractTar(new GzipCompressorInputStream(new BufferedInputStream(new FileInputStream(archiveFile), 65536)), stagingDir, canonicalBase);
            } else if ("tar.xz".equals(fmt) || "txz".equals(fmt)) {
                extractTar(new XZCompressorInputStream(new BufferedInputStream(new FileInputStream(archiveFile), 65536)), stagingDir, canonicalBase);
            } else if ("zip".equals(fmt)) {
                extractZip(archiveFile, stagingDir, canonicalBase);
            } else {
                throw new IOException("Unsupported archive format: " + archiveFormat);
            }

            boolean hadOld = targetDir.exists();
            if (hadOld && !targetDir.renameTo(backupDir)) {
                deleteRecursively(targetDir);
                hadOld = false;
            }
            if (!stagingDir.renameTo(targetDir)) {
                // Restore previous working install if swap fails
                if (hadOld && backupDir.exists()) {
                    backupDir.renameTo(targetDir);
                }
                throw new IOException("Failed to finalize extracted runtime directory: " + targetDir.getAbsolutePath());
            }
            if (backupDir.exists()) {
                deleteRecursively(backupDir);
            }
        } catch (IOException e) {
            deleteRecursively(stagingDir);
            throw e;
        } catch (RuntimeException e) {
            deleteRecursively(stagingDir);
            throw new IOException("Extraction error: " + e.getMessage(), e);
        }
    }

    private static class PendingLink {
        final File outFile;
        final String targetName;
        final boolean isHardLink;

        PendingLink(File outFile, String targetName, boolean isHardLink) {
            this.outFile = outFile;
            this.targetName = targetName;
            this.isHardLink = isHardLink;
        }
    }

    private static void extractTar(InputStream compressed, File targetDir, String canonicalBase) throws IOException {
        byte[] buffer = new byte[65536];
        List<PendingLink> deferredLinks = new ArrayList<>();
        try (TarArchiveInputStream tis = new TarArchiveInputStream(compressed)) {
            TarArchiveEntry entry;
            while ((entry = tis.getNextEntry()) != null) {
                File outFile = resolveSafeChild(targetDir, canonicalBase, entry.getName());
                if (entry.isDirectory()) {
                    if (!outFile.exists() && !outFile.mkdirs()) {
                        throw new IOException("Failed to create directory: " + outFile.getAbsolutePath());
                    }
                } else if (entry.isSymbolicLink() || entry.isLink()) {
                    String linkTarget = entry.getLinkName();
                    if (linkTarget != null && !linkTarget.trim().isEmpty()) {
                        deferredLinks.add(new PendingLink(outFile, linkTarget.trim(), entry.isLink()));
                    }
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IOException("Failed to create parent dir: " + parent.getAbsolutePath());
                    }
                    try (BufferedOutputStream bos = new BufferedOutputStream(new FileOutputStream(outFile), 65536)) {
                        int n;
                        while ((n = tis.read(buffer)) != -1) {
                            bos.write(buffer, 0, n);
                        }
                    }
                    if ((entry.getMode() & 0111) != 0) {
                        outFile.setExecutable(true, true);
                    }
                }
            }
        }

        // Apply safe internal relative symlinks/hardlinks (needed by Wine/Box64 .so sonames & wine64->wine).
        // Strictly reject absolute links or any target escaping canonicalBase.
        String rootCanonical = targetDir.getCanonicalPath();
        for (PendingLink link : deferredLinks) {
            if (link.targetName.startsWith("/") || link.targetName.startsWith("\\")) {
                continue;
            }
            File linkParent = link.outFile.getParentFile();
            if (linkParent == null) continue;
            File resolvedTarget = link.isHardLink
                    ? new File(targetDir, link.targetName)
                    : new File(linkParent, link.targetName);
            String canonicalTarget = resolvedTarget.getCanonicalPath();
            if (!canonicalTarget.equals(rootCanonical) && !canonicalTarget.startsWith(canonicalBase)) {
                continue;
            }
            if (!linkParent.exists() && !linkParent.mkdirs()) {
                continue;
            }
            if (link.outFile.exists()) {
                continue;
            }
            boolean linked = false;
            if (!link.isHardLink && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    java.nio.file.Files.createSymbolicLink(
                            link.outFile.toPath(),
                            java.nio.file.Paths.get(link.targetName)
                    );
                    linked = true;
                } catch (Throwable ignored) {
                    linked = false;
                }
            }
            if (!linked && resolvedTarget.exists() && resolvedTarget.isFile()) {
                try {
                    copyFile(resolvedTarget, link.outFile);
                    if (resolvedTarget.canExecute()) {
                        link.outFile.setExecutable(true, true);
                    }
                } catch (IOException ignored) {
                }
            }
        }
    }

    private static void extractZip(File zipFile, File targetDir, String canonicalBase) throws IOException {
        byte[] buffer = new byte[65536];
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile), 65536))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = resolveSafeChild(targetDir, canonicalBase, entry.getName());
                if (entry.isDirectory()) {
                    if (!outFile.exists() && !outFile.mkdirs()) {
                        throw new IOException("Failed to create directory: " + outFile.getAbsolutePath());
                    }
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IOException("Failed to create parent dir: " + parent.getAbsolutePath());
                    }
                    try (BufferedOutputStream bos = new BufferedOutputStream(new FileOutputStream(outFile), 65536)) {
                        int n;
                        while ((n = zis.read(buffer)) != -1) {
                            bos.write(buffer, 0, n);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static File resolveSafeChild(File targetDir, String canonicalBase, String entryName) throws IOException {
        File outFile = new File(targetDir, entryName);
        String canonicalOut = outFile.getCanonicalPath();
        if (!canonicalOut.equals(targetDir.getCanonicalPath()) && !canonicalOut.startsWith(canonicalBase)) {
            throw new IOException("Blocked unsafe archive path traversal entry: " + entryName);
        }
        return outFile;
    }

    public static void provisionDefaultPrefix(Context context) throws Exception {
        provisionNamedPrefix(context, "default", new JSONObject());
    }

    public static File provisionNamedPrefix(Context context, String rawPrefixId, JSONObject config) throws Exception {
        String prefixId = rawPrefixId == null ? "default" : rawPrefixId.trim();
        if (!SAFE_PREFIX_ID.matcher(prefixId).matches()) {
            throw new IllegalArgumentException("Invalid prefix ID (use letters, numbers, - or _).");
        }
        File root = getEngineRoot(context);
        File prefix = new File(root, "prefixes/" + prefixId);
        String[] subdirs = new String[]{
                "drive_c/Program Files",
                "drive_c/Program Files (x86)",
                "drive_c/Users/ArtDesk/Desktop",
                "drive_c/Users/ArtDesk/Documents",
                "drive_c/Users/ArtDesk/Downloads",
                "drive_c/Windows/System32",
                "drive_c/Windows/SysWOW64",
                "drive_c/Windows/Fonts",
                "drive_c/Temp",
                "drive_c/Downloads"
        };
        for (String sub : subdirs) {
            File d = new File(prefix, sub);
            if (!d.exists() && !d.mkdirs()) {
                throw new IOException("Failed to create Wine prefix directory: " + sub);
            }
        }

        boolean vulkan = ComponentManifest.deviceSupportsVulkan(context);
        JSONObject perf = getPerformanceRecommendation(context);
        int defaultRamMb = perf.optInt("recommendedRamLimitMb", 2048);

        JSONObject env = new JSONObject();
        env.put("PREFIX_ID", prefixId);
        env.put("WINEPREFIX", prefix.getAbsolutePath());
        env.put("WINEDEBUG", "-all");
        env.put("ARTDESK_RENDERER", config.optString("renderer", vulkan ? "dxvk" : "wined3d"));
        env.put("ARTDESK_TRANSLATOR", config.optString("translator", "box64"));
        env.put("ARTDESK_RAM_LIMIT_MB", config.optInt("ramLimitMb", defaultRamMb));
        env.put("ARTDESK_AUDIO", "oboe");
        env.put("ARTDESK_DEVICE_ABI", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown");
        env.put("ARTDESK_VULKAN", vulkan);
        env.put("ARTDESK_ISOLATED", true);
        env.put("UPDATED_AT", System.currentTimeMillis());
        writeText(new File(prefix, "env.json"), env.toString(2));
        appendLog(context, "Provisioned isolated Wine prefix '" + prefixId + "' at " + prefix.getAbsolutePath());
        return prefix;
    }

    /**
     * Repairs missing runtime configuration/prefix structure while strictly preserving user data
     * under drive_c/Users and drive_c/Downloads.
     */
    public static JSONObject repairRuntimePreserveData(Context context) {
        JSONObject out = new JSONObject();
        try {
            provisionDefaultPrefix(context);
            File cacheDir = getCacheDir(context);
            if (!cacheDir.exists()) cacheDir.mkdirs();
            File runtimeRoot = new File(getEngineRoot(context), "runtime");
            String[] runtimeSubs = new String[]{"wine", "box64", "box86", "fex", "dxvk"};
            for (String sub : runtimeSubs) {
                File dir = new File(runtimeRoot, sub);
                if (!dir.exists()) dir.mkdirs();
            }

            JSONObject state = loadInstalledState(context);
            JSONArray missing = new JSONArray();
            Iterator<String> keys = state.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                JSONObject rec = state.optJSONObject(k);
                if (rec != null) {
                    File p = new File(rec.optString("installPath", ""));
                    if (!p.exists()) {
                        missing.put(k);
                    }
                }
            }
            String abi = primaryAbi();
            boolean isArm64 = abi.contains("arm64") || abi.contains("aarch64");
            boolean isArm32 = !isArm64 && (abi.contains("armeabi") || abi.contains("armv7") || abi.contains("v7a"));
            boolean wineOk = hasExecutableBinary(context, "runtime/wine", "wine", "wine64");
            boolean box64Ok = hasExecutableBinary(context, "runtime/box64", "box64");
            boolean fexOk = hasExecutableBinary(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
            boolean box86Ok = hasExecutableBinary(context, "runtime/box86", "box86");
            if (!wineOk && !missing.toString().contains("\"wine-core\"")) missing.put("wine-core");
            if (isArm64 && !box64Ok && !fexOk && !missing.toString().contains("\"box64\"")) missing.put("box64/fex-emu");
            if (isArm32 && !box86Ok && !missing.toString().contains("\"box86\"")) missing.put("box86");

            JSONObject health = runRuntimeHealthCheck(context);
            if (!isProcessRunning()) {
                saveEngineState(context, "stopped", "none", activeLowResource, 0L, null, null);
            }
            cleanupTempArchives(context);
            out.put("ok", true);
            out.put("runtimeVerified", health.optBoolean("ok", false));
            out.put("userDataPreserved", true);
            out.put("missingOnDisk", missing);
            out.put("health", health);
            out.put("message", missing.length() > 0
                    ? "Struktur prefix & folder runtime diperbaiki (data pengguna aman). Komponen belum tersedia/perlu repositori HTTPS valid: " + missing.toString()
                    : "Struktur prefix & runtime diperbaiki dan terverifikasi. Data pengguna tetap aman.");
            appendLog(context, "Repair executed (user data preserved). Missing count=" + missing.length());
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("error", e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return out;
    }

    public static JSONObject loadInstalledState(Context context) {
        try {
            File f = getInstalledStateFile(context);
            if (f.exists()) {
                return new JSONObject(readText(f));
            }
        } catch (Exception ignored) {
        }
        return new JSONObject();
    }

    public static void recordInstalledComponent(
            Context context,
            ComponentManifest.ComponentEntry entry,
            File installDir,
            String sha256,
            boolean sha256Verified,
            long sizeBytes
    ) throws Exception {
        JSONObject state = loadInstalledState(context);
        JSONObject rec = new JSONObject();
        rec.put("id", entry.id);
        rec.put("name", entry.name);
        rec.put("version", entry.version);
        rec.put("packageType", entry.packageType);
        rec.put("bundleId", entry.bundleId != null ? entry.bundleId : JSONObject.NULL);
        rec.put("translationEngine", entry.translationEngine);
        rec.put("license", entry.license);
        rec.put("installPath", installDir.getAbsolutePath());
        rec.put("sizeBytes", sizeBytes);
        rec.put("sha256", sha256 != null ? sha256 : JSONObject.NULL);
        rec.put("sha256Verified", sha256Verified);
        rec.put("installedAt", System.currentTimeMillis());
        state.put(entry.id, rec);
        writeText(getInstalledStateFile(context), state.toString(2));
    }

    private static String primaryAbi() {
        return Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0].toLowerCase(java.util.Locale.US) : "unknown";
    }

    private static List<File> getCandidateSearchDirs(Context context, String subdir) {
        List<File> dirs = new ArrayList<>();
        File root = getEngineRoot(context);
        dirs.add(new File(root, subdir));
        if ("runtime/wine".equals(subdir)) {
            dirs.add(new File(root, "runtime/wine/bin"));
            dirs.add(new File(root, "runtime/wine/usr/bin"));
            dirs.add(new File(root, "runtime/base-bundle/wine/bin"));
            dirs.add(new File(root, "runtime/base-bundle/usr/bin"));
            dirs.add(new File(root, "runtime/base-bundle/bin"));
            dirs.add(new File(root, "usr/bin"));
            dirs.add(new File(root, "rootfs/usr/bin"));
        } else if ("runtime/box64".equals(subdir)) {
            dirs.add(new File(root, "runtime/box64/bin"));
            dirs.add(new File(root, "runtime/box64/usr/bin"));
            dirs.add(new File(root, "runtime/base-bundle/box64"));
            dirs.add(new File(root, "runtime/base-bundle/box64/bin"));
            dirs.add(new File(root, "runtime/base-bundle/usr/local/bin"));
            dirs.add(new File(root, "usr/local/bin"));
        } else if ("runtime/box86".equals(subdir)) {
            dirs.add(new File(root, "runtime/box86/bin"));
            dirs.add(new File(root, "runtime/box86/usr/bin"));
            dirs.add(new File(root, "runtime/base-bundle/box86"));
            dirs.add(new File(root, "runtime/base-bundle/box86/bin"));
            dirs.add(new File(root, "usr/local/bin"));
        } else if ("runtime/fex".equals(subdir)) {
            dirs.add(new File(root, "runtime/fex/bin"));
            dirs.add(new File(root, "runtime/fex/usr/bin"));
            dirs.add(new File(root, "runtime/base-bundle/fex"));
            dirs.add(new File(root, "runtime/base-bundle/fex/bin"));
        }
        return dirs;
    }

    /**
     * Reads ELF e_machine field (183=AArch64, 40=ARM32, 62=x86_64, 3=x86), or -1 if invalid.
     */
    public static int readElfMachine(File file) {
        if (file == null || !file.exists() || !file.isFile() || file.length() < 52L) {
            return -1;
        }
        byte[] header = new byte[20];
        try (FileInputStream fis = new FileInputStream(file)) {
            if (fis.read(header) < 20) return -1;
        } catch (IOException e) {
            return -1;
        }
        if (header[0] != 0x7F || header[1] != 'E' || header[2] != 'L' || header[3] != 'F') {
            return -1;
        }
        int elfClass = header[4] & 0xFF;
        int elfData = header[5] & 0xFF;
        if (elfData != 1 || (elfClass != 1 && elfClass != 2)) {
            return -1;
        }
        return (header[18] & 0xFF) | ((header[19] & 0xFF) << 8);
    }

    public static String describeElfMachine(int eMachine) {
        switch (eMachine) {
            case 183: return "arm64 (aarch64)";
            case 40: return "arm32 (armv7)";
            case 62: return "x86_64";
            case 3: return "x86 (i386)";
            default: return "unknown (" + eMachine + ")";
        }
    }

    private static boolean isPermissionExecError(String text) {
        if (text == null) return false;
        String low = text.toLowerCase(Locale.US);
        return low.contains("eacces")
                || low.contains("permission denied")
                || low.contains("error=13")
                || low.contains("noexec")
                || low.contains("selinux");
    }

    private static String classifyExecError(int exitCode, String output) {
        String low = output != null ? output.toLowerCase(Locale.US) : "";
        if (isPermissionExecError(low)) return "permission";
        if (low.contains("cannot link executable")
                || low.contains("error while loading shared libraries")
                || low.contains("library ") && low.contains("not found")
                || low.contains("no such file or directory")) {
            return "missing-library";
        }
        if (low.contains("exec format error") || low.contains("wrong elf class") || low.contains("incompatible")) {
            return "architecture";
        }
        return exitCode == 126 ? "permission" : exitCode == 127 ? "missing-library" : "exec";
    }

    public static String buildRuntimeLibraryPath(Context context) {
        File root = getEngineRoot(context);
        String[] candidates = new String[]{
                "runtime/wine/lib",
                "runtime/wine/lib64",
                "runtime/wine/lib/wine/aarch64-unix",
                "runtime/wine/lib/wine/x86_64-unix",
                "runtime/rootfs/lib",
                "runtime/rootfs/lib/aarch64-linux-gnu",
                "runtime/rootfs/usr/lib",
                "runtime/rootfs/usr/lib/aarch64-linux-gnu",
                "runtime/deps/lib",
                "runtime/deps/usr/lib",
                "runtime/deps/usr/lib/aarch64-linux-gnu",
                "runtime/box64/lib",
                "runtime/graphics/lib",
                "runtime/base-bundle/lib",
                "runtime/base-bundle/usr/lib"
        };
        StringBuilder sb = new StringBuilder();
        for (String rel : candidates) {
            File dir = new File(root, rel);
            if (dir.exists() && dir.isDirectory()) {
                if (sb.length() > 0) sb.append(':');
                sb.append(dir.getAbsolutePath());
            }
        }
        return sb.toString();
    }

    public static void applyRuntimeEnvironment(Context context, java.util.Map<String, String> env, File prefixDir, String wineDebug) {
        File root = getEngineRoot(context);
        env.put("WINEPREFIX", prefixDir.getAbsolutePath());
        env.put("WINEDEBUG", wineDebug != null ? wineDebug : "-all");
        env.put("HOME", prefixDir.getAbsolutePath());
        String libPath = buildRuntimeLibraryPath(context);
        if (!libPath.isEmpty()) {
            String existing = env.get("LD_LIBRARY_PATH");
            env.put("LD_LIBRARY_PATH", (existing != null && !existing.isEmpty()) ? libPath + ":" + existing : libPath);
        }
        File rootfsDir = new File(root, "runtime/rootfs");
        if (rootfsDir.exists() && rootfsDir.isDirectory()) {
            env.put("BOX64_ROOT", rootfsDir.getAbsolutePath());
        }
        env.put("BOX64_LOG", "0");
    }

    /**
     * Verifies real ELF binary magic bytes, little-endian class, and CPU ABI machine type.
     * Rejects empty files, text/HTML error pages, and wrong-architecture executables.
     * Allows x86_64/x86 Wine binaries on ARM64 (executed through Box64/FEX-Emu!).
     * Returns null when valid, or a descriptive failure reason otherwise.
     */
    public static String validateElfBinaryForDevice(File file, String subdir) {
        if (file == null || !file.exists() || !file.isFile()) {
            return "File does not exist.";
        }
        if (file.length() < 52L) {
            return file.getName() + " is too small (" + file.length() + " bytes) to be a valid ELF binary.";
        }
        byte[] header = new byte[20];
        int read;
        try (FileInputStream fis = new FileInputStream(file)) {
            read = fis.read(header);
        } catch (IOException e) {
            return file.getName() + " could not be read: " + e.getMessage();
        }
        if (read < 20) {
            return file.getName() + " header is truncated.";
        }
        // ELF magic: 0x7F 'E' 'L' 'F'
        if (header[0] != 0x7F || header[1] != 'E' || header[2] != 'L' || header[3] != 'F') {
            return file.getName() + " is not a valid ELF executable (invalid magic header).";
        }
        int elfClass = header[4] & 0xFF; // 1 = 32-bit, 2 = 64-bit
        int elfData = header[5] & 0xFF;  // 1 = little-endian
        if (elfData != 1 || (elfClass != 1 && elfClass != 2)) {
            return file.getName() + " uses an unsupported ELF class/endianness.";
        }
        int eMachine = (header[18] & 0xFF) | ((header[19] & 0xFF) << 8);
        String abi = primaryAbi();
        boolean isArm64 = abi.contains("arm64") || abi.contains("aarch64");
        boolean isArm32 = !isArm64 && (abi.contains("armeabi") || abi.contains("armv7") || abi.contains("v7a"));
        boolean isX86_64 = abi.contains("x86_64");
        boolean isX86 = !isX86_64 && abi.contains("x86");

        boolean isWineSubdir = "runtime/wine".equals(subdir);
        boolean allowArm32OnArm64 = "runtime/box86".equals(subdir) || isWineSubdir;
        boolean machineOk = false;
        if (isArm64) {
            // On ARM64, Wine can be native arm64 (Hangover/WoW64) OR x86_64/x86 executed via Box64/FEX/Box86.
            machineOk = (eMachine == 183)
                    || (allowArm32OnArm64 && eMachine == 40)
                    || (isWineSubdir && (eMachine == 62 || eMachine == 3));
        } else if (isArm32) {
            machineOk = (eMachine == 40) || (isWineSubdir && eMachine == 3);
        } else if (isX86_64) {
            machineOk = (eMachine == 62) || (eMachine == 3);
        } else if (isX86) {
            machineOk = (eMachine == 3);
        }
        if (!machineOk) {
            return file.getName() + " targets incompatible CPU architecture (" + describeElfMachine(eMachine) + ") for device ABI " + abi + ".";
        }
        if (!file.canExecute()) {
            file.setExecutable(true, true);
        }
        return null;
    }

    public static File findExecutableBinary(Context context, String subdir, String... candidateNames) {
        for (File base : getCandidateSearchDirs(context, subdir)) {
            if (!base.exists() || !base.isDirectory()) continue;
            File found = searchBinaryFile(base, subdir, candidateNames, 4);
            if (found != null) return found;
        }
        return null;
    }

    public static String describeInvalidBinaryCandidate(Context context, String subdir, String... candidateNames) {
        for (File base : getCandidateSearchDirs(context, subdir)) {
            if (!base.exists() || !base.isDirectory()) continue;
            File any = searchRawNameFile(base, candidateNames, 4);
            if (any != null) {
                String reason = validateElfBinaryForDevice(any, subdir);
                if (reason != null) return reason;
            }
        }
        return null;
    }

    public static boolean hasExecutableBinary(Context context, String subdir, String... candidateNames) {
        return findExecutableBinary(context, subdir, candidateNames) != null;
    }

    private static File searchRawNameFile(File dir, String[] names, int maxDepth) {
        if (maxDepth < 0 || !dir.isDirectory()) return null;
        File[] files = dir.listFiles();
        if (files == null) return null;
        for (File f : files) {
            if (f.isFile()) {
                for (String n : names) {
                    if (f.getName().equalsIgnoreCase(n)) {
                        return f;
                    }
                }
            } else if (f.isDirectory()) {
                File found = searchRawNameFile(f, names, maxDepth - 1);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static File searchBinaryFile(File dir, String subdir, String[] names, int maxDepth) {
        if (maxDepth < 0 || !dir.isDirectory()) return null;
        File[] files = dir.listFiles();
        if (files == null) return null;
        for (File f : files) {
            if (f.isFile()) {
                for (String n : names) {
                    if (f.getName().equalsIgnoreCase(n) && validateElfBinaryForDevice(f, subdir) == null) {
                        return f;
                    }
                }
            } else if (f.isDirectory()) {
                File found = searchBinaryFile(f, subdir, names, maxDepth - 1);
                if (found != null) return found;
            }
        }
        return null;
    }

    /**
     * Real self-test execution of installed Wine / Box64 / FEX binaries (--version) with strict timeout.
     * Uses WINEPREFIX, WINEDEBUG=-all, LD_LIBRARY_PATH, and optional Box64/FEX wrapper for x86_64 Wine.
     * Never fakes success if binary is missing, non-executable, or exits non-zero.
     */
    public static JSONObject runBinarySelfTest(Context context, File binary, String label) {
        return runBinarySelfTestWithEnv(context, binary, label, null);
    }

    public static JSONObject runBinarySelfTestWithEnv(Context context, File binary, String label, File wrapperTranslator) {
        JSONObject res = new JSONObject();
        long startMs = System.currentTimeMillis();
        try {
            res.put("label", label);
            if (binary == null || !binary.exists()) {
                res.put("passed", false);
                res.put("errorCategory", "not-found");
                res.put("reason", label + " binary not found on disk.");
                res.put("durationMs", System.currentTimeMillis() - startMs);
                return res;
            }
            int eMachine = readElfMachine(binary);
            res.put("binaryPath", binary.getAbsolutePath());
            res.put("elfMachine", describeElfMachine(eMachine));

            if (!binary.canExecute()) {
                binary.setExecutable(true, true);
            }
            if (!binary.canExecute()) {
                res.put("passed", false);
                res.put("errorCategory", "permission");
                res.put("reason", label + " binary lacks executable permission (Android SELinux/exec policy may block filesDir execution).");
                res.put("durationMs", System.currentTimeMillis() - startMs);
                return res;
            }

            List<String> cmd = new ArrayList<>();
            if (wrapperTranslator != null) {
                if (!wrapperTranslator.canExecute()) wrapperTranslator.setExecutable(true, true);
                if (!wrapperTranslator.canExecute()) {
                    res.put("passed", false);
                    res.put("errorCategory", "permission");
                    res.put("reason", "Translator " + wrapperTranslator.getName() + " lacks executable permission.");
                    res.put("durationMs", System.currentTimeMillis() - startMs);
                    return res;
                }
                cmd.add(wrapperTranslator.getAbsolutePath());
            }
            cmd.add(binary.getAbsolutePath());
            cmd.add("--version");
            StringBuilder cmdStr = new StringBuilder();
            for (int i = 0; i < cmd.size(); i++) {
                if (i > 0) cmdStr.append(' ');
                cmdStr.append(cmd.get(i));
            }
            res.put("command", cmdStr.toString());

            File prefixDir = new File(getEngineRoot(context), "prefixes/default");
            if (!prefixDir.exists()) prefixDir.mkdirs();

            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(true);
            pb.directory(getEngineRoot(context));
            applyRuntimeEnvironment(context, pb.environment(), prefixDir, "-all");
            res.put("libraryPath", pb.environment().get("LD_LIBRARY_PATH") != null ? pb.environment().get("LD_LIBRARY_PATH") : "");

            Process proc = pb.start();
            boolean finished = proc.waitFor(5, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                res.put("passed", false);
                res.put("errorCategory", "timeout");
                res.put("reason", label + " self-test timed out after 5 seconds.");
                res.put("durationMs", System.currentTimeMillis() - startMs);
                return res;
            }
            int code = proc.exitValue();
            String output = readStreamLimited(proc.getInputStream(), 1024).trim();
            res.put("exitCode", code);
            res.put("output", output);
            res.put("passed", code == 0);
            res.put("durationMs", System.currentTimeMillis() - startMs);
            if (code == 0) {
                res.put("errorCategory", JSONObject.NULL);
                res.put("reason", label + " self-test passed (" + (output.isEmpty() ? "exit 0" : output) + ").");
            } else {
                String cat = classifyExecError(code, output);
                res.put("errorCategory", cat);
                res.put("reason", label + " exited with code " + code + " [" + cat + "]" + (output.isEmpty() ? "" : ": " + output));
            }
            return res;
        } catch (Exception e) {
            try {
                String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                String cat = isPermissionExecError(msg) ? "permission"
                        : msg.toLowerCase(Locale.US).contains("exec format") ? "architecture"
                        : "exec";
                res.put("passed", false);
                res.put("errorCategory", cat);
                res.put("durationMs", System.currentTimeMillis() - startMs);
                res.put("reason", label + " could not execute [" + cat + "]: " + msg);
            } catch (Exception ignored) {
            }
            return res;
        }
    }

    /**
     * Separate live self-test endpoint for individual components ("wine", "box64", "box86", "fex", "integration").
     */
    public static JSONObject runComponentSelfTest(Context context, String componentId) {
        String id = componentId != null ? componentId.trim().toLowerCase(Locale.US) : "";
        String abi = primaryAbi();
        boolean isArm64 = abi.contains("arm64") || abi.contains("aarch64");
        File wineBin = findExecutableBinary(context, "runtime/wine", "wine", "wine64");
        File box64Bin = findExecutableBinary(context, "runtime/box64", "box64");
        File box86Bin = findExecutableBinary(context, "runtime/box86", "box86");
        File fexBin = findExecutableBinary(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
        File translator = box64Bin != null ? box64Bin : fexBin;

        if ("wine".equals(id) || "wine-core".equals(id)) {
            if (wineBin == null) {
                String bad = describeInvalidBinaryCandidate(context, "runtime/wine", "wine", "wine64");
                return makeFailedTest("Wine", bad != null ? "architecture" : "not-found",
                        bad != null ? bad : "Binary Wine tidak ditemukan di runtime/wine.");
            }
            int wineMachine = readElfMachine(wineBin);
            File wrapper = (isArm64 && (wineMachine == 62 || wineMachine == 3))
                    ? (wineMachine == 62 ? translator : box86Bin)
                    : null;
            if (isArm64 && wineMachine == 62 && wrapper == null) {
                return makeFailedTest("Wine", "missing-library",
                        "Wine x86_64 terdeteksi tetapi Box64/FEX-Emu belum terpasang untuk menjalankannya.");
            }
            return runBinarySelfTestWithEnv(context, wineBin, wrapper != null ? "Wine (via " + wrapper.getName() + ")" : "Wine", wrapper);
        }
        if ("box64".equals(id)) {
            if (box64Bin == null) {
                String bad = describeInvalidBinaryCandidate(context, "runtime/box64", "box64");
                return makeFailedTest("Box64", bad != null ? "architecture" : "not-found",
                        bad != null ? bad : "Binary Box64 ARM64 tidak ditemukan di runtime/box64.");
            }
            return runBinarySelfTestWithEnv(context, box64Bin, "Box64", null);
        }
        if ("box86".equals(id)) {
            if (box86Bin == null) {
                String bad = describeInvalidBinaryCandidate(context, "runtime/box86", "box86");
                return makeFailedTest("Box86", bad != null ? "architecture" : "not-found",
                        bad != null ? bad : "Binary Box86 ARM32 tidak ditemukan di runtime/box86.");
            }
            return runBinarySelfTestWithEnv(context, box86Bin, "Box86", null);
        }
        if ("fex".equals(id) || "fex-emu".equals(id)) {
            if (fexBin == null) {
                String bad = describeInvalidBinaryCandidate(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
                return makeFailedTest("FEX-Emu", bad != null ? "architecture" : "not-found",
                        bad != null ? bad : "Binary FEX-Emu ARM64 tidak ditemukan di runtime/fex.");
            }
            return runBinarySelfTestWithEnv(context, fexBin, "FEX-Emu", null);
        }
        if ("integration".equals(id)) {
            return runIntegrationSelfTest(context, wineBin, translator, isArm64);
        }
        return makeFailedTest(componentId, "not-found", "Unknown component self-test id: " + componentId);
    }

    private static JSONObject makeFailedTest(String label, String errorCategory, String reason) {
        JSONObject out = new JSONObject();
        try {
            out.put("label", label);
            out.put("passed", false);
            out.put("errorCategory", errorCategory);
            out.put("reason", reason);
            out.put("durationMs", 0L);
        } catch (Exception ignored) {
        }
        return out;
    }

    private static JSONObject runIntegrationSelfTest(Context context, File wineBin, File translator, boolean isArm64) {
        if (wineBin == null) {
            return makeFailedTest("Integrasi Wine + Box64", "not-found",
                    "Wine belum terpasang — uji integrasi tidak dapat dijalankan.");
        }
        if (isArm64 && translator == null) {
            return makeFailedTest("Integrasi Wine + Box64", "not-found",
                    "Box64 / FEX-Emu belum terpasang pada perangkat ARM64.");
        }
        int wineMachine = readElfMachine(wineBin);
        if (isArm64 && wineMachine == 62) {
            return runBinarySelfTestWithEnv(context, wineBin, "Integrasi " + translator.getName() + " + Wine", translator);
        }
        JSONObject tRes = isArm64 ? runBinarySelfTestWithEnv(context, translator, translator.getName(), null) : null;
        if (tRes != null && !tRes.optBoolean("passed", false)) {
            return makeFailedTest("Integrasi Wine + " + translator.getName(),
                    tRes.optString("errorCategory", "exec"),
                    "Translator gagal diuji: " + tRes.optString("reason", ""));
        }
        JSONObject wRes = runBinarySelfTestWithEnv(context, wineBin, "Integrasi Wine Native", null);
        if (!wRes.optBoolean("passed", false)) {
            return wRes;
        }
        try {
            wRes.put("label", isArm64 ? "Integrasi Wine + " + translator.getName() : "Integrasi Wine Native");
            wRes.put("reason", isArm64
                    ? "Wine (" + describeElfMachine(wineMachine) + ") dan " + translator.getName() + " keduanya lulus eksekusi nyata."
                    : "Wine native lulus eksekusi nyata.");
        } catch (Exception ignored) {
        }
        return wRes;
    }

    private static String readStreamLimited(InputStream is, int maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[256];
        int total = 0;
        int n;
        while ((n = is.read(buf)) != -1 && total < maxBytes) {
            int write = Math.min(n, maxBytes - total);
            out.write(buf, 0, write);
            total += write;
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    public static JSONObject getHardwareProfile(Context context) {
        JSONObject p = new JSONObject();
        try {
            String abi = Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown";
            JSONArray abis = new JSONArray();
            for (String a : Build.SUPPORTED_ABIS) abis.put(a);

            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            double totalRamMb = -1;
            double availRamMb = -1;
            boolean lowMemory = false;
            String glesVersion = "unknown";
            if (am != null) {
                am.getMemoryInfo(mi);
                totalRamMb = mi.totalMem / (1024.0 * 1024.0);
                availRamMb = mi.availMem / (1024.0 * 1024.0);
                lowMemory = mi.lowMemory;
                ConfigurationInfo ci = am.getDeviceConfigurationInfo();
                if (ci != null) glesVersion = ci.getGlEsVersion();
            }

            boolean vulkan = ComponentManifest.deviceSupportsVulkan(context);
            String vulkanVer = ComponentManifest.getVulkanHardwareVersion(context);

            String thermalLabel = "unknown";
            int thermalCode = -1;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    thermalCode = pm.getCurrentThermalStatus();
                    switch (thermalCode) {
                        case PowerManager.THERMAL_STATUS_NONE: thermalLabel = "normal"; break;
                        case PowerManager.THERMAL_STATUS_LIGHT: thermalLabel = "light"; break;
                        case PowerManager.THERMAL_STATUS_MODERATE: thermalLabel = "moderate"; break;
                        case PowerManager.THERMAL_STATUS_SEVERE: thermalLabel = "severe"; break;
                        case PowerManager.THERMAL_STATUS_CRITICAL: thermalLabel = "critical"; break;
                        case PowerManager.THERMAL_STATUS_EMERGENCY: thermalLabel = "emergency"; break;
                        case PowerManager.THERMAL_STATUS_SHUTDOWN: thermalLabel = "shutdown"; break;
                        default: thermalLabel = "unknown";
                    }
                }
            }

            p.put("cpuAbi", abi);
            p.put("supportedAbis", abis);
            p.put("isArm64", abi.contains("arm64") || abi.contains("aarch64"));
            p.put("cpuCores", Runtime.getRuntime().availableProcessors());
            p.put("androidRelease", Build.VERSION.RELEASE);
            p.put("androidSdk", Build.VERSION.SDK_INT);
            p.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
            p.put("hardware", Build.HARDWARE);
            p.put("totalRamMb", Math.round(totalRamMb));
            p.put("availableRamMb", Math.round(availRamMb));
            p.put("lowMemory", lowMemory);
            p.put("totalStorageBytes", getTotalStorageBytes(context));
            p.put("availableStorageBytes", getAvailableStorageBytes(context));
            p.put("cacheSizeBytes", getFolderSizeBytes(getCacheDir(context)));
            p.put("vulkanSupported", vulkan);
            p.put("vulkanVersion", vulkanVer != null ? vulkanVer : JSONObject.NULL);
            p.put("glesVersion", glesVersion);
            p.put("thermalStatusCode", thermalCode);
            p.put("thermalStatus", thermalLabel);
            p.put("performance", getPerformanceRecommendation(context));
        } catch (Exception ignored) {
        }
        return p;
    }

    /**
     * Adaptive Performance Engine tuned safely to reserve OS RAM headroom (never assigns all 8 GB).
     */
    public static JSONObject getPerformanceRecommendation(Context context) {
        JSONObject out = new JSONObject();
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            double totalMb = 4096;
            double availMb = 2048;
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                totalMb = mi.totalMem / (1024.0 * 1024.0);
                availMb = mi.availMem / (1024.0 * 1024.0);
            }
            // Universal Adaptive Mode calculation across Android 5.0+ (API 21+)
            String abi = Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown";
            boolean isArm32Only = !abi.contains("arm64") && !abi.contains("aarch64") && !abi.contains("x86_64");
            int cores = Math.max(1, Runtime.getRuntime().availableProcessors());
            boolean vulkan = ComponentManifest.deviceSupportsVulkan(context);
            String thermalLabel = "normal";
            boolean throttled = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    int tCode = pm.getCurrentThermalStatus();
                    if (tCode >= PowerManager.THERMAL_STATUS_SEVERE) {
                        throttled = true;
                        thermalLabel = "throttled";
                    } else if (tCode >= PowerManager.THERMAL_STATUS_MODERATE) {
                        thermalLabel = "moderate";
                    }
                }
            }

            String mode;
            if (totalMb <= 3584 || isArm32Only || Build.VERSION.SDK_INT < Build.VERSION_CODES.O || throttled || availMb < 1024) {
                mode = "low";
            } else if (totalMb < 7168) {
                mode = "balanced";
            } else if (totalMb >= 10752 || (totalMb >= 7680 && cores >= 8 && vulkan && !throttled)) {
                mode = "ultra";
            } else {
                mode = "performance";
            }

            long osReserveMb = totalMb <= 3584
                    ? Math.max(1024L, Math.round(totalMb * 0.48))
                    : Math.max(1536L, Math.round(totalMb * 0.35));
            long maxSafeCapMb = Math.max(512L, Math.round(totalMb) - osReserveMb);
            long capByMode = "low".equals(mode) ? 1280L : "balanced".equals(mode) ? 3072L : "performance".equals(mode) ? 4608L : 6144L;
            long recommendedMb = Math.max(512L, Math.min(maxSafeCapMb, Math.min(capByMode, Math.round(availMb * 0.65))));
            int cpuCap = "low".equals(mode) ? Math.min(cores, 2) : "balanced".equals(mode) ? Math.min(cores, 4) : "performance".equals(mode) ? Math.min(cores, 6) : Math.min(cores, 8);
            String res = "low".equals(mode) ? "800x450" : "balanced".equals(mode) ? "1280x720" : "performance".equals(mode) ? "1280x720" : "1920x1080";
            int fpsCap = ("low".equals(mode) || "balanced".equals(mode) || throttled) ? 30 : 60;

            out.put("totalRamMb", Math.round(totalMb));
            out.put("osReservedRamMb", osReserveMb);
            out.put("maxSafeRamLimitMb", Math.min(maxSafeCapMb, 6144L));
            out.put("recommendedRamLimitMb", recommendedMb);
            out.put("recommendedResolution", res);
            out.put("recommendedFpsLimit", fpsCap);
            out.put("recommendedRenderer", (vulkan && !"low".equals(mode)) ? "dxvk" : "wined3d");
            out.put("recommendedMode", mode);
            out.put("recommendedCpuCores", cpuCap);
            out.put("powerSaverRecommended", "low".equals(mode));
            out.put("androidMinSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP);
            out.put("thermalGuard", thermalLabel);
        } catch (Exception ignored) {
        }
        return out;
    }

    public static JSONObject runPostInstallDiagnostics(Context context) {
        JSONObject report = new JSONObject();
        JSONArray items = new JSONArray();
        JSONObject detailedTests = new JSONObject();
        boolean allRequiredPass = true;
        try {
            JSONObject installed = loadInstalledState(context);
            File prefixDir = new File(getEngineRoot(context), "prefixes/default/drive_c/Windows/System32");
            boolean prefixOk = prefixDir.exists() && prefixDir.isDirectory();
            String abi = primaryAbi();
            boolean isArm64 = abi.contains("arm64") || abi.contains("aarch64");
            boolean isArm32 = !isArm64 && (abi.contains("armeabi") || abi.contains("armv7") || abi.contains("v7a"));

            // 1. Dependency Integrity
            int validRecords = 0;
            Iterator<String> keys = installed.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                JSONObject r = installed.optJSONObject(k);
                if (r != null) {
                    File p = new File(r.optString("installPath", ""));
                    if (p.exists()) validRecords++;
                }
            }
            boolean depsOk = validRecords > 0 && prefixOk;
            items.put(diagItem("dependencies", "Dependency Integrity & Storage", true, depsOk ? "pass" : "fail",
                    depsOk ? validRecords + " component records verified on disk." : "Required runtime components are missing on disk."));
            if (!depsOk) allRequiredPass = false;

            // 2. Wine Runtime binary & self-test (uses Box64 wrapper automatically if x86_64 Wine on ARM64)
            JSONObject wineSelfTest = runComponentSelfTest(context, "wine");
            detailedTests.put("wine", wineSelfTest);
            boolean winePass = wineSelfTest.optBoolean("passed", false);
            items.put(diagItem("wine", "Wine Runtime Binary Self-Test", true, winePass ? "pass" : "fail",
                    wineSelfTest.optString("reason", "Wine binary self-test failed.")));
            if (!winePass) allRequiredPass = false;

            // 3. Translator binary self-test (Box64 / FEX-Emu on ARM64, Box86 on ARM32)
            File box64Bin = findExecutableBinary(context, "runtime/box64", "box64");
            File fexBin = findExecutableBinary(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
            if (isArm64) {
                JSONObject tTest;
                String tLabel;
                if (box64Bin != null) {
                    tTest = runComponentSelfTest(context, "box64");
                    tLabel = "Box64 Translation Self-Test";
                } else if (fexBin != null) {
                    tTest = runComponentSelfTest(context, "fex-emu");
                    tLabel = "FEX-Emu Translation Self-Test";
                } else {
                    tTest = runComponentSelfTest(context, "box64");
                    tLabel = "Box64 / FEX-Emu Translation Self-Test";
                }
                detailedTests.put("box64", tTest);
                boolean tPass = tTest.optBoolean("passed", false);
                items.put(diagItem("box64", tLabel, true, tPass ? "pass" : "fail",
                        tTest.optString("reason", "Translator self-test failed.")));
                if (!tPass) allRequiredPass = false;
            } else if (isArm32) {
                JSONObject b86Test = runComponentSelfTest(context, "box86");
                detailedTests.put("box86", b86Test);
                boolean b86Pass = b86Test.optBoolean("passed", false);
                items.put(diagItem("box86", "Box86 Translation Self-Test (ARM32)", true, b86Pass ? "pass" : "fail",
                        b86Test.optString("reason", "Box86 test failed.")));
                if (!b86Pass) allRequiredPass = false;
            } else {
                items.put(diagItem("box64", "x86-64 Translator Self-Test", false, "skipped",
                        "Not required on native x86/x86_64 ABI."));
            }

            // 3b. Combined Integration Test (Wine + Translator)
            JSONObject intTest = runComponentSelfTest(context, "integration");
            detailedTests.put("integration", intTest);
            boolean intPass = intTest.optBoolean("passed", false);
            items.put(diagItem("integration", "Wine + Box64 Integration Test", true, intPass ? "pass" : "fail",
                    intTest.optString("reason", "Integration self-test failed.")));
            if (!intPass) allRequiredPass = false;

            // 4. Graphics Bridge check
            boolean vulkan = ComponentManifest.deviceSupportsVulkan(context);
            String vkVer = ComponentManifest.getVulkanHardwareVersion(context);
            boolean dxvkPresent = new File(getEngineRoot(context), "runtime/dxvk").exists();
            items.put(diagItem("graphics", "Graphics & Vulkan Support", true, "pass",
                    vulkan ? "Hardware Vulkan detected" + (vkVer != null ? " (v" + vkVer + ")" : "") + "."
                            + (dxvkPresent ? " DXVK package extracted." : " DXVK not extracted yet.")
                            : "Vulkan unavailable; fallback configured to WineD3D / OpenGL ES."));

            // 5. Audio subsystem check
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            boolean audioOk = am != null;
            items.put(diagItem("audio", "Android Audio Subsystem", true, audioOk ? "pass" : "fail",
                    audioOk ? "AudioManager ready for audio bridge routing." : "Android AudioManager unavailable."));
            if (!audioOk) allRequiredPass = false;

            // 6. Prefix layout check
            items.put(diagItem("container", "Isolated Wine Prefix Layout", true, prefixOk ? "pass" : "fail",
                    prefixOk ? "Prefix drive_c layout verified at " + prefixDir.getParentFile().getParentFile().getAbsolutePath()
                            : "Prefix drive_c layout not initialized."));
            if (!prefixOk) allRequiredPass = false;

            report.put("ok", allRequiredPass);
            report.put("testedAt", System.currentTimeMillis());
            report.put("abi", abi);
            report.put("libraryPath", buildRuntimeLibraryPath(context));
            report.put("storageDir", getEngineRoot(context).getAbsolutePath());
            report.put("targetSdkVersion", context.getApplicationInfo().targetSdkVersion);
            report.put("filesDirExecRestricted", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && context.getApplicationInfo().targetSdkVersion >= Build.VERSION_CODES.Q);
            report.put("detailedTests", detailedTests);
            report.put("summary", allRequiredPass
                    ? "All required native checks, binary self-tests, and integration test passed. Engine is ready."
                    : "Required runtime binaries are missing or failed self-test. Status remains Not Ready.");
            report.put("items", items);

            // Persist real self-test report
            writeText(getSelfTestFile(context), report.toString(2));
        } catch (Exception e) {
            try {
                report.put("ok", false);
                report.put("summary", "Diagnostics error: " + e.getMessage());
                report.put("items", items);
            } catch (Exception ignored) {
            }
        }
        return report;
    }

    public static JSONObject runRuntimeHealthCheck(Context context) {
        JSONObject health = runPostInstallDiagnostics(context);
        try {
            health.put("hardware", getHardwareProfile(context));
            health.put("installedComponents", loadInstalledState(context));
            health.put("cacheSizeBytes", getFolderSizeBytes(getCacheDir(context)));
            health.put("prefixesDir", new File(getEngineRoot(context), "prefixes").getAbsolutePath());
        } catch (Exception ignored) {
        }
        return health;
    }

    public static JSONObject checkRobloxStudioCompatibility(Context context) {
        JSONObject out = new JSONObject();
        try {
            boolean isArm64 = Build.SUPPORTED_ABIS.length > 0 && Build.SUPPORTED_ABIS[0].contains("arm64");
            boolean wineOk = hasExecutableBinary(context, "runtime/wine", "wine", "wine64");
            boolean box64Ok = hasExecutableBinary(context, "runtime/box64", "box64");
            boolean fexOk = hasExecutableBinary(context, "runtime/fex", "FEXLoader", "FEXInterpreter", "fex");
            boolean vulkan = ComponentManifest.deviceSupportsVulkan(context);
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            double totalRamMb = 0;
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                totalRamMb = mi.totalMem / (1024.0 * 1024.0);
            }

            boolean compatible = wineOk && (box64Ok || fexOk) && !isArm64;
            JSONArray blockers = new JSONArray();
            if (isArm64) blockers.put("Roblox Studio ships as x86-64 Windows/macOS binary; ARM64 Android requires binary translation with significant overhead.");
            if (!wineOk) blockers.put("Prebuilt Wine ARM64 runtime is not installed.");
            if (!box64Ok && !fexOk) blockers.put("No x86-64 translation engine (Box64/FEX-Emu) is installed.");
            blockers.put("Roblox WebView2 and anti-tamper components are not reliably supported inside Wine on Android.");

            out.put("compatible", compatible);
            out.put("isArm64", isArm64);
            out.put("wineInstalled", wineOk);
            out.put("translatorInstalled", box64Ok || fexOk);
            out.put("vulkanSupported", vulkan);
            out.put("totalRamMb", Math.round(totalRamMb));
            out.put("recommendedRamMb", Math.min(4096, Math.max(2048, Math.round(totalRamMb * 0.5))));
            out.put("blockers", blockers);
            out.put("note", "ArtDesk never simulates Roblox Studio or claims it is native Android software.");
        } catch (Exception ignored) {
        }
        return out;
    }

    // ===== Strict Android Native APK Runtime Helpers (PackageManager) =====

    public static JSONArray listInstalledApks(Context context, boolean includeSystem) {
        JSONArray arr = new JSONArray();
        try {
            PackageManager pm = context.getPackageManager();
            List<ApplicationInfo> apps = pm.getInstalledApplications(0);
            for (ApplicationInfo info : apps) {
                boolean isSystem = (info.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                if (isSystem && !includeSystem) continue;
                if (pm.getLaunchIntentForPackage(info.packageName) == null) continue;
                JSONObject item = new JSONObject();
                item.put("packageName", info.packageName);
                item.put("name", String.valueOf(pm.getApplicationLabel(info)));
                item.put("isSystemApp", isSystem);
                try {
                    PackageInfo pi = pm.getPackageInfo(info.packageName, 0);
                    item.put("versionName", pi.versionName != null ? pi.versionName : "unknown");
                } catch (Exception e) {
                    item.put("versionName", "unknown");
                }
                arr.put(item);
            }
        } catch (Exception ignored) {
        }
        return arr;
    }

    public static JSONObject openApkPackage(Context context, String packageName) {
        JSONObject resp = new JSONObject();
        try {
            if (packageName == null || !SAFE_PACKAGE_NAME.matcher(packageName.trim()).matches()) {
                resp.put("ok", false);
                resp.put("error", "Invalid Android package name.");
                return resp;
            }
            Intent intent = context.getPackageManager().getLaunchIntentForPackage(packageName.trim());
            if (intent == null) {
                resp.put("ok", false);
                resp.put("error", "Application is not launchable or not installed.");
                return resp;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp;
    }

    public static JSONObject openApkInfo(Context context, String packageName) {
        JSONObject resp = new JSONObject();
        try {
            if (packageName == null || !SAFE_PACKAGE_NAME.matcher(packageName.trim()).matches()) {
                resp.put("ok", false);
                resp.put("error", "Invalid Android package name.");
                return resp;
            }
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", packageName.trim(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp;
    }

    public static JSONObject uninstallApkPackage(Context context, String packageName) {
        JSONObject resp = new JSONObject();
        try {
            if (packageName == null || !SAFE_PACKAGE_NAME.matcher(packageName.trim()).matches()) {
                resp.put("ok", false);
                resp.put("error", "Invalid Android package name.");
                return resp;
            }
            Intent intent = new Intent(Intent.ACTION_DELETE);
            intent.setData(Uri.fromParts("package", packageName.trim(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp;
    }

    public static JSONObject launchApkInstaller(Context context, String rawPath) {
        JSONObject resp = new JSONObject();
        try {
            if (rawPath == null || rawPath.trim().isEmpty()) {
                resp.put("ok", false);
                resp.put("error", "APK path is empty.");
                return resp;
            }
            File file = new File(rawPath.trim());
            if (!file.exists() || !file.isFile() || !file.getName().toLowerCase().endsWith(".apk")) {
                resp.put("ok", false);
                resp.put("error", "Target file is not a valid local APK file.");
                return resp;
            }
            Uri contentUri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    file.getCanonicalFile()
            );
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            context.startActivity(intent);
            resp.put("ok", true);
        } catch (Exception e) {
            try { resp.put("ok", false); resp.put("error", e.getMessage()); } catch (Exception ignored) {}
        }
        return resp;
    }

    private static JSONObject diagItem(String id, String label, boolean required, String status, String detail) throws Exception {
        JSONObject obj = new JSONObject();
        obj.put("id", id);
        obj.put("label", label);
        obj.put("required", required);
        obj.put("status", status);
        obj.put("detail", detail);
        obj.put("durationMs", JSONObject.NULL);
        return obj;
    }

    public static void writeText(File file, String content) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (FileOutputStream fos = new FileOutputStream(file)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
        }
    }

    public static String readText(File file) throws IOException {
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static void copyFile(File src, File dst) throws IOException {
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (FileInputStream in = new FileInputStream(src);
             FileOutputStream out = new FileOutputStream(dst)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
        }
    }

    public static void deleteRecursively(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        f.delete();
    }
}
