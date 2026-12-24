package com.artdesk.launcher;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.ActivityOptions;
import android.app.PictureInPictureParams;
import android.bluetooth.BluetoothAdapter;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Rect;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;
import android.util.Rational;
import android.webkit.JavascriptInterface;

import com.artdesk.launcher.storage.ArtDeskStorageManager;
import com.artdesk.launcher.system.ArtDeskSystemStatusMonitor;
import com.artdesk.launcher.wallpaper.ArtDeskVideoWallpaperManager;
import com.artdesk.launcher.webview.ArtDeskWebViewManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Native Android bridge exposed to WebView as `window.ArtDeskBridge`.
 * Connects ArtDesk desktop shell with real Android APIs, device storage, immersive fullscreen,
 * and the Universal Native WebView Engine.
 */
public class ArtDeskAndroidBridge {

    private static final Pattern PACKAGE_NAME_PATTERN =
            Pattern.compile("^[a-zA-Z0-9_]+(\\.[a-zA-Z0-9_]+)+$");
    private static final int ICON_SIZE_PX = 96;
    private static final int MAX_ICON_CACHE_SIZE = 240;

    private final Activity activity;
    private final Context context;
    private final ArtDeskWebViewManager webViewManager;
    private final ArtDeskStorageManager storageManager;
    private ArtDeskVideoWallpaperManager videoWallpaperManager;
    private ArtDeskSystemStatusMonitor systemStatusMonitor;
    private final Map<String, String> iconCache = new HashMap<>();

    public ArtDeskAndroidBridge(
            Activity activity,
            ArtDeskWebViewManager webViewManager,
            ArtDeskStorageManager storageManager
    ) {
        this.activity = activity;
        this.context = activity.getApplicationContext();
        this.webViewManager = webViewManager;
        this.storageManager = storageManager;
    }

    public void setVideoWallpaperManager(ArtDeskVideoWallpaperManager manager) {
        this.videoWallpaperManager = manager;
    }

    public void setSystemStatusMonitor(ArtDeskSystemStatusMonitor monitor) {
        this.systemStatusMonitor = monitor;
    }

    @JavascriptInterface
    public boolean isNativeAndroid() {
        return true;
    }

    @JavascriptInterface
    public boolean supportsEmbeddedWebView() {
        return webViewManager != null;
    }

    @JavascriptInterface
    public boolean supportsNativeStorage() {
        return storageManager != null;
    }

    @JavascriptInterface
    public String getAndroidVersion() {
        return "Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")";
    }

    @JavascriptInterface
    public double getDeviceRamMb() {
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
    public String getSystemStatusJson() {
        if (systemStatusMonitor != null) {
            return systemStatusMonitor.buildSnapshotJson().toString();
        }
        return "{\"supported\":false}";
    }

    @JavascriptInterface
    public String getSystemPermissionsJson() {
        if (systemStatusMonitor != null) {
            return systemStatusMonitor.getPermissionsJson().toString();
        }
        return "{}";
    }

    @JavascriptInterface
    public boolean requestSystemPermissions() {
        if (activity instanceof MainActivity) {
            return ((MainActivity) activity).requestSystemStatusPermissions();
        }
        return false;
    }

    @JavascriptInterface
    public String getBatteryDetailsJson() {
        try {
            if (systemStatusMonitor != null) {
                JSONObject snap = systemStatusMonitor.buildSnapshotJson();
                snap.put("supported", snap.optBoolean("batterySupported", false));
                snap.put("level", snap.optInt("batteryLevel", -1));
                return snap.toString();
            }
            JSONObject obj = new JSONObject();
            IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent batteryStatus = context.registerReceiver(null, filter);
            if (batteryStatus != null) {
                int level = batteryStatus.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batteryStatus.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                int percent = (level >= 0 && scale > 0) ? Math.round((level * 100f) / scale) : -1;
                int status = batteryStatus.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                int plugged = batteryStatus.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                int tempTenths = batteryStatus.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
                int voltageMv = batteryStatus.getIntExtra(BatteryManager.EXTRA_VOLTAGE, -1);

                boolean isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL
                        || plugged != 0;
                boolean isFull = status == BatteryManager.BATTERY_STATUS_FULL || (isCharging && percent >= 100);

                String pluggedType = "none";
                if (plugged == BatteryManager.BATTERY_PLUGGED_AC) pluggedType = "ac";
                else if (plugged == BatteryManager.BATTERY_PLUGGED_USB) pluggedType = "usb";
                else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1
                        && plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS) pluggedType = "wireless";

                double currentMa = 0;
                boolean fastCharging = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    BatteryManager bm = (BatteryManager) context.getSystemService(Context.BATTERY_SERVICE);
                    if (bm != null) {
                        int ua = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);
                        if (ua != Integer.MIN_VALUE && ua != 0) {
                            currentMa = Math.abs(ua) / 1000.0;
                            if (isCharging && currentMa >= 2000.0) {
                                fastCharging = true;
                            }
                        }
                    }
                }
                if (!fastCharging && isCharging && plugged == BatteryManager.BATTERY_PLUGGED_AC && voltageMv >= 4150) {
                    fastCharging = true;
                }

                double tempC = tempTenths != Integer.MIN_VALUE ? tempTenths / 10.0 : -1;
                boolean overheating = tempC >= 41.0;

                obj.put("supported", percent >= 0);
                obj.put("level", Math.max(0, Math.min(100, percent)));
                obj.put("charging", isCharging);
                obj.put("full", isFull);
                obj.put("pluggedType", pluggedType);
                obj.put("fastCharging", fastCharging);
                obj.put("currentMa", Math.round(currentMa));
                if (tempC >= 0) obj.put("temperatureC", Math.round(tempC * 10.0) / 10.0);
                obj.put("overheating", overheating);
            } else {
                obj.put("supported", false);
            }

            boolean batterySaver = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) batterySaver = pm.isPowerSaveMode();
            }
            obj.put("batterySaver", batterySaver);

            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                if (mi.totalMem > 0) {
                    int usedPct = (int) Math.round(((mi.totalMem - mi.availMem) * 100.0) / mi.totalMem);
                    obj.put("ramUsedPercent", Math.max(0, Math.min(100, usedPct)));
                    obj.put("ramAvailMb", Math.round(mi.availMem / (1024.0 * 1024.0)));
                    obj.put("lowMemory", mi.lowMemory);
                }
            }
            return obj.toString();
        } catch (Exception e) {
            return "{\"supported\":false}";
        }
    }

    @JavascriptInterface
    public String getNetworkDetailsJson() {
        try {
            if (systemStatusMonitor != null) {
                return systemStatusMonitor.buildSnapshotJson().toString();
            }
            JSONObject obj = new JSONObject();
            boolean online = false;
            boolean wifi = false;
            boolean cellular = false;
            int downstreamKbps = -1;

            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Network active = cm.getActiveNetwork();
                    if (active != null) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                        if (caps != null) {
                            boolean hasInet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
                            online = hasInet && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                            wifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                            cellular = caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);
                            downstreamKbps = caps.getLinkDownstreamBandwidthKbps();
                        }
                    }
                } else {
                    android.net.NetworkInfo info = cm.getActiveNetworkInfo();
                    if (info != null && info.isConnected()) {
                        online = true;
                        wifi = info.getType() == ConnectivityManager.TYPE_WIFI;
                        cellular = info.getType() == ConnectivityManager.TYPE_MOBILE;
                    }
                }
            }

            boolean airplaneMode = false;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1) {
                    airplaneMode = Settings.Global.getInt(context.getContentResolver(), Settings.Global.AIRPLANE_MODE_ON, 0) != 0;
                } else {
                    airplaneMode = Settings.System.getInt(context.getContentResolver(), Settings.System.AIRPLANE_MODE_ON, 0) != 0;
                }
            } catch (Exception ignored) {
            }

            obj.put("supported", true);
            obj.put("online", online);
            obj.put("internetValidated", online);
            obj.put("wifiConnected", wifi);
            obj.put("cellularConnected", cellular);
            obj.put("airplaneMode", airplaneMode);
            if (downstreamKbps > 0) obj.put("downstreamKbps", downstreamKbps);

            try {
                BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                if (adapter != null) {
                    obj.put("bluetoothEnabled", adapter.isEnabled());
                }
            } catch (SecurityException ignored) {
            } catch (Exception ignored) {
            }

            return obj.toString();
        } catch (Exception e) {
            return "{\"supported\":false}";
        }
    }

    @JavascriptInterface
    public boolean setImmersiveFullscreen(boolean enabled) {
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).applyImmersiveFullscreen(enabled);
            return true;
        }
        return false;
    }

    // ===== Native Android File Manager & Storage Capacity APIs =====

    @JavascriptInterface
    public boolean hasStoragePermission() {
        return storageManager != null && storageManager.hasStoragePermission();
    }

    @JavascriptInterface
    public boolean requestStoragePermission() {
        return storageManager != null && storageManager.requestStoragePermission();
    }

    @JavascriptInterface
    public String getStorageInfo() {
        return storageManager != null ? storageManager.getStorageInfoJson() : "{\"available\":false}";
    }

    @JavascriptInterface
    public String listAndroidDirectory(String path, boolean showHidden) {
        return storageManager != null
                ? storageManager.listDirectoryJson(path, showHidden)
                : "{\"ok\":false,\"error\":\"Storage bridge unavailable\"}";
    }

    @JavascriptInterface
    public String searchAndroidFiles(String query, boolean showHidden) {
        return storageManager != null
                ? storageManager.searchFilesJson(query, showHidden)
                : "{\"ok\":false,\"error\":\"Storage bridge unavailable\"}";
    }

    @JavascriptInterface
    public boolean createAndroidFolder(String parentPath, String name) {
        return storageManager != null && storageManager.createFolder(parentPath, name);
    }

    @JavascriptInterface
    public boolean renameAndroidFile(String path, String newName) {
        return storageManager != null && storageManager.renameEntry(path, newName);
    }

    @JavascriptInterface
    public boolean deleteAndroidFile(String path) {
        return storageManager != null && storageManager.deleteEntry(path);
    }

    @JavascriptInterface
    public boolean openAndroidFile(String path) {
        return storageManager != null && storageManager.openFile(path);
    }

    @JavascriptInterface
    public boolean shareAndroidFile(String path) {
        return storageManager != null && storageManager.shareFile(path);
    }

    @JavascriptInterface
    public boolean supportsAndroidFreeform() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                && context.getPackageManager().hasSystemFeature("android.software.freeform_window_management");
    }

    @JavascriptInterface
    public boolean supportsAndroidSplitScreen() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.N;
    }

    @JavascriptInterface
    public String getAndroidLaunchCapabilities() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("freeform", supportsAndroidFreeform());
            obj.put("splitScreen", supportsAndroidSplitScreen());
            obj.put("nativeFullscreen", true);
            obj.put("embeddedWebView", webViewManager != null);
            obj.put("nativeStorage", storageManager != null);
            obj.put("androidApiLevel", Build.VERSION.SDK_INT);
            return obj.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    public void invalidatePackageIconCache(String packageName) {
        synchronized (iconCache) {
            if (packageName == null || packageName.isEmpty()) {
                iconCache.clear();
                return;
            }
            String prefix = packageName + ":";
            List<String> toRemove = new ArrayList<>();
            for (String key : iconCache.keySet()) {
                if (key.startsWith(prefix)) {
                    toRemove.add(key);
                }
            }
            for (String key : toRemove) {
                iconCache.remove(key);
            }
        }
    }

    private boolean isValidPackageName(String packageName) {
        return packageName != null
                && packageName.length() <= 200
                && PACKAGE_NAME_PATTERN.matcher(packageName).matches();
    }

    private String resolveAppCategory(ApplicationInfo appInfo, boolean isSystemApp) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && appInfo != null) {
            switch (appInfo.category) {
                case ApplicationInfo.CATEGORY_GAME:
                    return "Game";
                case ApplicationInfo.CATEGORY_AUDIO:
                    return "Audio";
                case ApplicationInfo.CATEGORY_VIDEO:
                    return "Video";
                case ApplicationInfo.CATEGORY_IMAGE:
                    return "Images";
                case ApplicationInfo.CATEGORY_SOCIAL:
                    return "Social";
                case ApplicationInfo.CATEGORY_NEWS:
                    return "News";
                case ApplicationInfo.CATEGORY_MAPS:
                    return "Maps";
                case ApplicationInfo.CATEGORY_PRODUCTIVITY:
                    return "Productivity";
                default:
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                            && appInfo.category == ApplicationInfo.CATEGORY_ACCESSIBILITY) {
                        return "Accessibility";
                    }
                    break;
            }
        }
        return isSystemApp ? "System" : "Other";
    }

    private String drawableToDataUrl(Drawable drawable) {
        if (drawable == null) return "";
        Bitmap bitmap = null;
        boolean ownsBitmap = false;
        try {
            if (drawable instanceof BitmapDrawable) {
                Bitmap src = ((BitmapDrawable) drawable).getBitmap();
                if (src != null && !src.isRecycled()) {
                    if (src.getWidth() > ICON_SIZE_PX || src.getHeight() > ICON_SIZE_PX) {
                        bitmap = Bitmap.createScaledBitmap(src, ICON_SIZE_PX, ICON_SIZE_PX, true);
                        ownsBitmap = bitmap != src;
                    } else {
                        bitmap = src;
                    }
                }
            }
            if (bitmap == null) {
                bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888);
                ownsBitmap = true;
                Canvas canvas = new Canvas(bitmap);
                drawable.setBounds(0, 0, canvas.getWidth(), canvas.getHeight());
                drawable.draw(canvas);
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 85, baos);
            String base64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            return "data:image/png;base64," + base64;
        } catch (OutOfMemoryError | Exception e) {
            return "";
        } finally {
            if (ownsBitmap && bitmap != null && !bitmap.isRecycled()) {
                bitmap.recycle();
            }
        }
    }

    private String getCachedIconDataUrl(PackageManager pm, ApplicationInfo appInfo, long lastUpdateTime) {
        if (appInfo == null || appInfo.packageName == null) return "";
        String key = appInfo.packageName + ":" + lastUpdateTime;
        synchronized (iconCache) {
            String cached = iconCache.get(key);
            if (cached != null) return cached;
        }
        String dataUrl = "";
        try {
            Drawable icon = pm.getApplicationIcon(appInfo);
            dataUrl = drawableToDataUrl(icon);
        } catch (Exception ignored) {
            dataUrl = "";
        }
        synchronized (iconCache) {
            if (iconCache.size() >= MAX_ICON_CACHE_SIZE) {
                iconCache.clear();
            }
            iconCache.put(key, dataUrl);
        }
        return dataUrl;
    }

    @JavascriptInterface
    public String getInstalledPackages() {
        return getInstalledPackagesJson(true);
    }

    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public String getInstalledPackagesJson(boolean includeSystem) {
        try {
            PackageManager pm = context.getPackageManager();
            String selfPackage = context.getPackageName();

            // Collect launchable packages via ACTION_MAIN + CATEGORY_LAUNCHER (works on Android 5+ and Android 11+ <queries>)
            Intent launcherIntent = new Intent(Intent.ACTION_MAIN);
            launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> resolvedLaunchers;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                resolvedLaunchers = pm.queryIntentActivities(
                        launcherIntent,
                        PackageManager.ResolveInfoFlags.of(0)
                );
            } else {
                resolvedLaunchers = pm.queryIntentActivities(launcherIntent, 0);
            }

            Set<String> launchablePackages = new HashSet<>();
            Map<String, ResolveInfo> launchResolveMap = new HashMap<>();
            if (resolvedLaunchers != null) {
                for (ResolveInfo ri : resolvedLaunchers) {
                    if (ri == null || ri.activityInfo == null || ri.activityInfo.packageName == null) continue;
                    String pkg = ri.activityInfo.packageName;
                    launchablePackages.add(pkg);
                    if (!launchResolveMap.containsKey(pkg)) {
                        launchResolveMap.put(pkg, ri);
                    }
                }
            }

            Map<String, PackageInfo> packageMap = new HashMap<>();
            List<PackageInfo> installed = null;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    installed = pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(0));
                } else {
                    installed = pm.getInstalledPackages(0);
                }
            } catch (Exception ignored) {
                installed = null;
            }

            if (installed != null) {
                for (PackageInfo pi : installed) {
                    if (pi != null && pi.packageName != null) {
                        packageMap.put(pi.packageName, pi);
                    }
                }
            }

            // Ensure launchable packages are always included even if getInstalledPackages is restricted
            for (String pkg : launchablePackages) {
                if (!packageMap.containsKey(pkg)) {
                    try {
                        PackageInfo pi;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            pi = pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0));
                        } else {
                            pi = pm.getPackageInfo(pkg, 0);
                        }
                        if (pi != null) {
                            packageMap.put(pkg, pi);
                        }
                    } catch (Exception ignored) {
                    }
                }
            }

            List<JSONObject> items = new ArrayList<>();
            for (PackageInfo pi : packageMap.values()) {
                if (pi == null || pi.packageName == null || pi.packageName.equals(selfPackage)) continue;
                ApplicationInfo appInfo = pi.applicationInfo;
                if (appInfo == null) continue;

                boolean isSystemApp = (appInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                boolean isLaunchable = launchablePackages.contains(pi.packageName);

                // Skip non-launchable background/overlay packages to keep library clean and relevant
                if (!isLaunchable) continue;
                if (!includeSystem && isSystemApp) continue;

                String label = pi.packageName;
                try {
                    CharSequence cs = pm.getApplicationLabel(appInfo);
                    if (cs != null && cs.toString().trim().length() > 0) {
                        label = cs.toString().trim();
                    }
                } catch (Exception ignored) {
                    ResolveInfo ri = launchResolveMap.get(pi.packageName);
                    if (ri != null) {
                        try {
                            CharSequence cs = ri.loadLabel(pm);
                            if (cs != null && cs.toString().trim().length() > 0) {
                                label = cs.toString().trim();
                            }
                        } catch (Exception ignored2) {
                        }
                    }
                }

                long versionCode;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    versionCode = pi.getLongVersionCode();
                } else {
                    versionCode = pi.versionCode;
                }

                String iconDataUrl = getCachedIconDataUrl(pm, appInfo, pi.lastUpdateTime);

                JSONObject obj = new JSONObject();
                obj.put("name", label);
                obj.put("packageName", pi.packageName);
                obj.put("versionName", pi.versionName != null ? pi.versionName : "");
                obj.put("versionCode", versionCode);
                obj.put("isSystemApp", isSystemApp);
                obj.put("category", resolveAppCategory(appInfo, isSystemApp));
                obj.put("installedAt", pi.firstInstallTime);
                obj.put("updatedAt", pi.lastUpdateTime);
                obj.put("launchable", isLaunchable);
                if (!iconDataUrl.isEmpty()) {
                    obj.put("iconDataUrl", iconDataUrl);
                }
                items.add(obj);
            }

            Collections.sort(items, (a, b) ->
                    a.optString("name", "").compareToIgnoreCase(b.optString("name", ""))
            );

            JSONArray result = new JSONArray();
            for (JSONObject obj : items) {
                result.put(obj);
            }
            return result.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public boolean isPackageInstalled(String packageName) {
        if (!isValidPackageName(packageName)) return false;
        try {
            PackageManager pm = context.getPackageManager();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0));
            } else {
                pm.getPackageInfo(packageName, 0);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean launchPackage(String packageName) {
        if (!isValidPackageName(packageName)) return false;
        try {
            Intent intent = context.getPackageManager().getLaunchIntentForPackage(packageName);
            if (intent == null) return false;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean launchPackageFreeform(String packageName) {
        return launchPackagePopup(packageName, null);
    }

    @JavascriptInterface
    public boolean launchPackagePopup(String packageName, String boundsJson) {
        if (!isValidPackageName(packageName) || !supportsAndroidFreeform()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        try {
            Intent intent = context.getPackageManager().getLaunchIntentForPackage(packageName);
            if (intent == null) return false;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);

            ActivityOptions options = ActivityOptions.makeBasic();
            int left = 80;
            int top = 80;
            int width = 560;
            int height = 780;
            if (boundsJson != null && !boundsJson.isEmpty()) {
                try {
                    JSONObject b = new JSONObject(boundsJson);
                    left = Math.max(0, b.optInt("x", left));
                    top = Math.max(0, b.optInt("y", top));
                    width = Math.max(320, b.optInt("width", width));
                    height = Math.max(400, b.optInt("height", height));
                } catch (Exception ignored) {
                }
            }
            options.setLaunchBounds(new Rect(left, top, left + width, top + height));

            // Request freeform windowing mode (WINDOWING_MODE_FREEFORM = 5) on API 28+ when allowed
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                try {
                    Method setWindowingMode = ActivityOptions.class.getMethod("setLaunchWindowingMode", int.class);
                    setWindowingMode.invoke(options, 5);
                } catch (Exception ignored) {
                    // Proceed with launch bounds only if OEM restricts hidden API
                }
            }

            context.startActivity(intent, options.toBundle());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean launchPackageSplitScreen(String packageName) {
        if (!isValidPackageName(packageName) || !supportsAndroidSplitScreen()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        try {
            Intent intent = context.getPackageManager().getLaunchIntentForPackage(packageName);
            if (intent == null) return false;
            intent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT
                            | Intent.FLAG_ACTIVITY_MULTIPLE_TASK
            );
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean openAppInfo(String packageName) {
        if (!isValidPackageName(packageName)) return false;
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", packageName, null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean uninstallPackage(String packageName) {
        if (!isValidPackageName(packageName)) return false;
        if (packageName.equals(context.getPackageName())) return false;
        try {
            Intent intent = new Intent(Intent.ACTION_DELETE);
            intent.setData(Uri.fromParts("package", packageName, null));
            intent.putExtra(Intent.EXTRA_RETURN_RESULT, false);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean openExternalUrl(String rawUrl) {
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) {
                return false;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean openBrowserUrl(String rawUrl) {
        return openExternalUrl(rawUrl);
    }

    @JavascriptInterface
    public boolean openWebViewUrl(String rawUrl) {
        if (webViewManager == null) return openExternalUrl(rawUrl);
        return webViewManager.openOrNavigate("win-global-webview", rawUrl, true, null);
    }

    @JavascriptInterface
    public boolean openFloatingWebView(String rawUrl, String optionsJson) {
        if (webViewManager == null) return false;
        try {
            JSONObject opts = optionsJson != null && !optionsJson.isEmpty()
                    ? new JSONObject(optionsJson)
                    : new JSONObject();
            String windowId = opts.optString("windowId", "win-global-webview");
            boolean desktopMode = opts.optBoolean("desktopMode", true);
            int pageWidth = opts.optInt("pageWidth", 1280);
            int zoomPercent = opts.optInt("zoomPercent", 100);
            String userAgent = opts.optString("userAgent", "");
            JSONObject bounds = opts.optJSONObject("bounds");
            return webViewManager.openOrNavigate(windowId, rawUrl, desktopMode, pageWidth, zoomPercent, userAgent, bounds);
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean setWebViewBounds(String windowId, String boundsJson) {
        if (webViewManager == null || boundsJson == null) return false;
        try {
            return webViewManager.setBounds(windowId, new JSONObject(boundsJson));
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean focusFloatingWebView(String windowId) {
        return webViewManager != null && webViewManager.focus(windowId);
    }

    @JavascriptInterface
    public boolean hideAllFloatingWebViews() {
        return webViewManager != null && webViewManager.hideAll();
    }

    @JavascriptInterface
    public boolean closeFloatingWebView(String windowId) {
        return webViewManager != null && webViewManager.close(windowId);
    }

    @JavascriptInterface
    public boolean webViewNavigate(String windowId, String url) {
        return webViewManager != null && webViewManager.navigate(windowId, url);
    }

    @JavascriptInterface
    public boolean webViewGoBack(String windowId) {
        return webViewManager != null && webViewManager.goBack(windowId);
    }

    @JavascriptInterface
    public boolean webViewGoForward(String windowId) {
        return webViewManager != null && webViewManager.goForward(windowId);
    }

    @JavascriptInterface
    public boolean webViewReload(String windowId) {
        return webViewManager != null && webViewManager.reload(windowId);
    }

    @JavascriptInterface
    public boolean webViewStop(String windowId) {
        return webViewManager != null && webViewManager.stopLoading(windowId);
    }

    @JavascriptInterface
    public boolean webViewSetDesktopMode(String windowId, boolean desktopMode) {
        return webViewManager != null && webViewManager.setDesktopMode(windowId, desktopMode);
    }

    @JavascriptInterface
    public boolean webViewSetDesktopConfig(String windowId, String configJson) {
        if (webViewManager == null || configJson == null) return false;
        try {
            return webViewManager.setDesktopConfig(windowId, new JSONObject(configJson));
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean webViewSetZoom(String windowId, int zoomPercent) {
        return webViewManager != null && webViewManager.setZoomPercent(windowId, zoomPercent);
    }

    @JavascriptInterface
    public boolean webViewFindInPage(String windowId, String query, boolean forward) {
        return webViewManager != null && webViewManager.findInPage(windowId, query, forward);
    }

    @JavascriptInterface
    public boolean webViewClearFind(String windowId) {
        return webViewManager != null && webViewManager.clearFind(windowId);
    }

    @JavascriptInterface
    public String webViewGetState(String windowId) {
        return webViewManager != null ? webViewManager.getState(windowId) : "{}";
    }

    @JavascriptInterface
    public boolean clearWebViewData() {
        return webViewManager != null && webViewManager.clearAllData();
    }

    @JavascriptInterface
    public boolean flushWebViewCookies() {
        return webViewManager != null && webViewManager.flushCookies();
    }

    @JavascriptInterface
    public String getWebViewCookieStatusJson(String rawUrl) {
        return webViewManager != null ? webViewManager.getCookieStatusJson(rawUrl) : "{\"supported\":false}";
    }

    @JavascriptInterface
    public boolean clearSiteCookies(String rawUrl) {
        return webViewManager != null && webViewManager.clearSiteCookies(rawUrl);
    }

    @JavascriptInterface
    public String getVideoWallpaperConfigJson() {
        return videoWallpaperManager != null ? videoWallpaperManager.getConfigJson() : "{}";
    }

    @JavascriptInterface
    public boolean setVideoWallpaperConfigJson(String rawJson) {
        return videoWallpaperManager != null && videoWallpaperManager.setConfigJson(rawJson);
    }

    @JavascriptInterface
    public boolean pauseVideoWallpaper() {
        return videoWallpaperManager != null && videoWallpaperManager.pause();
    }

    @JavascriptInterface
    public boolean resumeVideoWallpaper() {
        return videoWallpaperManager != null && videoWallpaperManager.resume();
    }

    @JavascriptInterface
    public String validateLocalVideoUriJson(String rawUri) {
        return videoWallpaperManager != null
                ? videoWallpaperManager.validateLocalVideoUriJson(rawUri)
                : "{\"valid\":false}";
    }

    @JavascriptInterface
    public boolean clearVideoWallpaper() {
        return videoWallpaperManager != null && videoWallpaperManager.clearConfig();
    }

    @JavascriptInterface
    public boolean webViewEnterPip() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                PictureInPictureParams params = new PictureInPictureParams.Builder()
                        .setAspectRatio(new Rational(16, 9))
                        .build();
                activity.runOnUiThread(() -> activity.enterPictureInPictureMode(params));
                return true;
            } catch (Exception e) {
                return false;
            }
        }
        return false;
    }

    @JavascriptInterface
    public boolean shareUrl(String rawUrl, String title) {
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) {
                return false;
            }
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType("text/plain");
            share.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : "ArtDesk Browser");
            share.putExtra(Intent.EXTRA_TEXT, rawUrl);
            Intent chooser = Intent.createChooser(share, "Bagikan URL");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void openAndroidSettings(String panel) {
        String key = panel != null ? panel : "";
        List<String> candidates = new ArrayList<>();
        switch (key) {
            case "internet":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    candidates.add(Settings.Panel.ACTION_INTERNET_CONNECTIVITY);
                }
                candidates.add(Settings.ACTION_WIFI_SETTINGS);
                candidates.add(Settings.ACTION_WIRELESS_SETTINGS);
                break;
            case "wifi":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    candidates.add(Settings.Panel.ACTION_WIFI);
                }
                candidates.add(Settings.ACTION_WIFI_SETTINGS);
                break;
            case "mobile_data":
                candidates.add(Settings.ACTION_DATA_ROAMING_SETTINGS);
                candidates.add(Settings.ACTION_NETWORK_OPERATOR_SETTINGS);
                candidates.add(Settings.ACTION_WIRELESS_SETTINGS);
                break;
            case "bluetooth":
                candidates.add(Settings.ACTION_BLUETOOTH_SETTINGS);
                break;
            case "airplane":
                candidates.add(Settings.ACTION_AIRPLANE_MODE_SETTINGS);
                candidates.add(Settings.ACTION_WIRELESS_SETTINGS);
                break;
            case "display":
                candidates.add(Settings.ACTION_DISPLAY_SETTINGS);
                break;
            case "sound":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    candidates.add(Settings.Panel.ACTION_VOLUME);
                }
                candidates.add(Settings.ACTION_SOUND_SETTINGS);
                break;
            case "battery_saver":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                    candidates.add(Settings.ACTION_BATTERY_SAVER_SETTINGS);
                }
                candidates.add(Intent.ACTION_POWER_USAGE_SUMMARY);
                break;
            case "battery":
                candidates.add(Intent.ACTION_POWER_USAGE_SUMMARY);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                    candidates.add(Settings.ACTION_BATTERY_SAVER_SETTINGS);
                }
                break;
            case "location":
                candidates.add(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
                break;
            case "storage":
                candidates.add(Settings.ACTION_INTERNAL_STORAGE_SETTINGS);
                break;
            case "apps":
                candidates.add(Settings.ACTION_APPLICATION_SETTINGS);
                break;
            case "write_settings":
                candidates.add(Settings.ACTION_MANAGE_WRITE_SETTINGS);
                break;
            default:
                candidates.add(Settings.ACTION_SETTINGS);
                break;
        }
        candidates.add(Settings.ACTION_SETTINGS);

        for (String action : candidates) {
            try {
                Intent intent = new Intent(action);
                if ("write_settings".equals(key) && Settings.ACTION_MANAGE_WRITE_SETTINGS.equals(action)) {
                    intent.setData(Uri.fromParts("package", context.getPackageName(), null));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
                return;
            } catch (Exception ignored) {
            }
        }
    }
}
