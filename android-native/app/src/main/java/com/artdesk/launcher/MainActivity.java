package com.artdesk.launcher;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.artdesk.launcher.storage.ArtDeskStorageManager;
import com.artdesk.launcher.system.ArtDeskSystemStatusMonitor;
import com.artdesk.launcher.wallpaper.ArtDeskVideoWallpaperManager;
import com.artdesk.launcher.webview.ArtDeskWebViewManager;
import com.artdesk.launcher.winengine.ArtDeskWinEngineBridge;
import com.artdesk.launcher.winengine.WinEngineDownloadWorker;
import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

/**
 * Custom Capacitor BridgeActivity hosting:
 * - True sticky immersive fullscreen (hides Android status bar, clock, battery, and navigation buttons)
 * - ArtDesk UI shell (Capacitor WebView)
 * - Native Android Storage Manager (real device files & StatFs remaining capacity)
 * - Floating Native WebView overlay layer (Universal Real Website Engine)
 * - Fullscreen HTML5 video container (supports PiP)
 * - window.ArtDeskBridge & window.ArtDeskWinEngineNative JS interfaces
 */
public class MainActivity extends BridgeActivity {

    private static final int REQ_RUNTIME_PERMISSIONS = 1042;
    private static final int REQ_SYSTEM_STATUS_PERMISSIONS = 1043;

    private ArtDeskWebViewManager webViewManager;
    private ArtDeskStorageManager storageManager;
    private ArtDeskSystemStatusMonitor systemStatusMonitor;
    private ArtDeskVideoWallpaperManager videoWallpaperManager;
    private ArtDeskAndroidBridge androidBridge;
    private BroadcastReceiver packageChangeReceiver;
    private ValueCallback<Uri[]> pendingFileCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private boolean immersiveEnabled = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
        );

        applyImmersiveFullscreen(true);

        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (pendingFileCallback == null) return;
                    Uri[] uris = null;
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        uris = WebChromeClient.FileChooserParams.parseResult(
                                result.getResultCode(),
                                result.getData()
                        );
                    }
                    pendingFileCallback.onReceiveValue(uris);
                    pendingFileCallback = null;
                }
        );

        WinEngineDownloadWorker.ensureNotificationChannel(this);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_RUNTIME_PERMISSIONS
                );
            }
        }

        storageManager = new ArtDeskStorageManager(this);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView hostWebView = getBridge().getWebView();
            hostWebView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            hostWebView.setBackgroundColor(Color.TRANSPARENT);

            FrameLayout rootOverlay = new FrameLayout(this);
            rootOverlay.setLayoutParams(new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            FrameLayout fullscreenOverlay = new FrameLayout(this);
            fullscreenOverlay.setBackgroundColor(Color.BLACK);
            fullscreenOverlay.setVisibility(View.GONE);
            fullscreenOverlay.setLayoutParams(new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            addContentView(rootOverlay, rootOverlay.getLayoutParams());
            addContentView(fullscreenOverlay, fullscreenOverlay.getLayoutParams());

            webViewManager = new ArtDeskWebViewManager(
                    this,
                    rootOverlay,
                    fullscreenOverlay,
                    payload -> runOnUiThread(() -> emitWebViewEventToJs(hostWebView, payload)),
                    (callback, params) -> {
                        if (pendingFileCallback != null) {
                            pendingFileCallback.onReceiveValue(null);
                        }
                        pendingFileCallback = callback;
                        try {
                            Intent intent = params.createIntent();
                            fileChooserLauncher.launch(intent);
                            return true;
                        } catch (Exception e) {
                            pendingFileCallback = null;
                            return false;
                        }
                    }
            );

            videoWallpaperManager = new ArtDeskVideoWallpaperManager(this);
            systemStatusMonitor = new ArtDeskSystemStatusMonitor(
                    this,
                    snapshot -> runOnUiThread(() -> emitSystemStatusToJs(hostWebView, snapshot))
            );
            androidBridge = new ArtDeskAndroidBridge(this, webViewManager, storageManager);
            androidBridge.setVideoWallpaperManager(videoWallpaperManager);
            androidBridge.setSystemStatusMonitor(systemStatusMonitor);
            hostWebView.addJavascriptInterface(androidBridge, "ArtDeskBridge");
            hostWebView.addJavascriptInterface(new ArtDeskWinEngineBridge(this), "ArtDeskWinEngineNative");
            registerPackageChangeReceiver();
            systemStatusMonitor.start();
        }
    }

    /**
     * Hides Android system status bar (clock/battery/icons) and navigation bar (home/back/recents)
     * in sticky immersive fullscreen mode, extending cleanly into display cutouts.
     */
    @SuppressWarnings("deprecation")
    public void applyImmersiveFullscreen(boolean enabled) {
        this.immersiveEnabled = enabled;
        runOnUiThread(() -> {
            Window window = getWindow();
            if (window == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode = enabled
                        ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                        : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
                window.setAttributes(lp);
            }

            View decorView = window.getDecorView();
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);

            if (enabled) {
                WindowCompat.setDecorFitsSystemWindows(window, false);
                window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                window.clearFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN);

                if (controller != null) {
                    controller.setSystemBarsBehavior(
                            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                    controller.hide(WindowInsetsCompat.Type.systemBars());
                }

                // Legacy fallback for older Android WebView / OEM skins
                int uiFlags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN;
                decorView.setSystemUiVisibility(uiFlags);
            } else {
                WindowCompat.setDecorFitsSystemWindows(window, true);
                window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                if (controller != null) {
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
                decorView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            }
        });
    }

    private void emitWebViewEventToJs(WebView hostWebView, JSONObject payload) {
        if (hostWebView == null || payload == null) return;
        String script = "window.__artdeskWebViewEvent && window.__artdeskWebViewEvent(" + payload.toString() + ");";
        hostWebView.evaluateJavascript(script, null);
    }

    private void notifyStoragePermissionChanged() {
        if (getBridge() == null || getBridge().getWebView() == null || storageManager == null) return;
        boolean granted = storageManager.hasStoragePermission();
        WebView hostWebView = getBridge().getWebView();
        runOnUiThread(() -> hostWebView.evaluateJavascript(
                "window.__artdeskStoragePermissionChanged && window.__artdeskStoragePermissionChanged(" + granted + ");",
                null
        ));
    }

    private void registerPackageChangeReceiver() {
        if (packageChangeReceiver != null) return;
        packageChangeReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null || intent.getAction() == null) return;
                String rawAction = intent.getAction();
                Uri data = intent.getData();
                String packageName = data != null ? data.getSchemeSpecificPart() : "";
                boolean replacing = intent.getBooleanExtra(Intent.EXTRA_REPLACING, false);

                if (androidBridge != null && packageName != null && !packageName.isEmpty()) {
                    androidBridge.invalidatePackageIconCache(packageName);
                }

                String eventKind;
                if (Intent.ACTION_PACKAGE_ADDED.equals(rawAction)) {
                    eventKind = replacing ? "updated" : "added";
                } else if (Intent.ACTION_PACKAGE_REMOVED.equals(rawAction)) {
                    if (replacing) return; // Wait for ACTION_PACKAGE_REPLACED / ADDED with replacing=true
                    eventKind = "removed";
                } else if (Intent.ACTION_PACKAGE_REPLACED.equals(rawAction)) {
                    eventKind = "updated";
                } else if (Intent.ACTION_PACKAGE_CHANGED.equals(rawAction)) {
                    eventKind = "changed";
                } else {
                    return;
                }

                emitPackagesChangedToJs(eventKind, packageName != null ? packageName : "");
            }
        };

        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_PACKAGE_ADDED);
        filter.addAction(Intent.ACTION_PACKAGE_REMOVED);
        filter.addAction(Intent.ACTION_PACKAGE_REPLACED);
        filter.addAction(Intent.ACTION_PACKAGE_CHANGED);
        filter.addDataScheme("package");

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(packageChangeReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                registerReceiver(packageChangeReceiver, filter);
            }
        } catch (Exception ignored) {
            packageChangeReceiver = null;
        }
    }

    private void emitPackagesChangedToJs(String action, String packageName) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView hostWebView = getBridge().getWebView();
        try {
            JSONObject detail = new JSONObject();
            detail.put("action", action);
            detail.put("packageName", packageName);
            detail.put("timestamp", System.currentTimeMillis());
            String script = "window.dispatchEvent(new CustomEvent('artdesk:packages-changed', { detail: "
                    + detail.toString() + " }));";
            runOnUiThread(() -> hostWebView.evaluateJavascript(script, null));
        } catch (Exception ignored) {
        }
    }

    private void emitSystemStatusToJs(WebView hostWebView, JSONObject snapshot) {
        if (hostWebView == null || snapshot == null) return;
        try {
            String script = "window.dispatchEvent(new CustomEvent('artdesk:system-status', { detail: "
                    + snapshot.toString() + " }));";
            hostWebView.evaluateJavascript(script, null);
        } catch (Exception ignored) {
        }
    }

    public boolean requestSystemStatusPermissions() {
        if (systemStatusMonitor == null) return false;
        java.util.List<String> missing = systemStatusMonitor.getMissingRuntimePermissions();
        if (missing.isEmpty()) {
            systemStatusMonitor.refreshNow(true);
            return true;
        }
        try {
            ActivityCompat.requestPermissions(
                    this,
                    missing.toArray(new String[0]),
                    REQ_SYSTEM_STATUS_PERMISSIONS
            );
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (immersiveEnabled) {
            applyImmersiveFullscreen(true);
        }
        if (videoWallpaperManager != null) {
            videoWallpaperManager.onActivityResume();
        }
        notifyStoragePermissionChanged();
        if (systemStatusMonitor != null) {
            systemStatusMonitor.refreshNow(true);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && immersiveEnabled) {
            applyImmersiveFullscreen(true);
        }
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            @NonNull String[] permissions,
            @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == ArtDeskStorageManager.REQ_STORAGE_PERMISSION) {
            notifyStoragePermissionChanged();
        } else if (requestCode == REQ_SYSTEM_STATUS_PERMISSIONS && systemStatusMonitor != null) {
            systemStatusMonitor.refreshNow(true);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webViewManager != null && webViewManager.handleBackPress()) {
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onPause() {
        if (videoWallpaperManager != null) {
            videoWallpaperManager.onActivityPause();
        }
        if (webViewManager != null) {
            webViewManager.flushCookies();
        }
        super.onPause();
    }

    @Override
    public void onStop() {
        if (videoWallpaperManager != null) {
            videoWallpaperManager.onActivityStop();
        }
        if (webViewManager != null) {
            webViewManager.flushCookies();
        }
        super.onStop();
    }

    @Override
    public void onDestroy() {
        if (packageChangeReceiver != null) {
            try {
                unregisterReceiver(packageChangeReceiver);
            } catch (Exception ignored) {
            }
            packageChangeReceiver = null;
        }
        if (systemStatusMonitor != null) {
            systemStatusMonitor.stop();
            systemStatusMonitor = null;
        }
        androidBridge = null;
        if (videoWallpaperManager != null) {
            videoWallpaperManager.release();
            videoWallpaperManager = null;
        }
        if (webViewManager != null) {
            webViewManager.flushCookies();
            webViewManager.destroyAll();
            webViewManager = null;
        }
        super.onDestroy();
    }
}
