package com.artdesk.launcher.webview;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Reusable Android Native WebView Engine managing isolated floating browser windows.
 * Each windowId owns its own WebView, navigation stack, desktop/mobile UA, find-in-page state,
 * persistent cookie/DOM storage session, real DownloadManager listener, and error reporting.
 */
public class ArtDeskWebViewManager {

    private static final String DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    private static final String MOBILE_UA =
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    private static final int DEFAULT_DESKTOP_WIDTH_PX = 1280;

    public interface FileChooserDelegate {
        boolean onShowFileChooser(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params);
    }

    public interface EventEmitter {
        void emit(JSONObject payload);
    }

    private static class ManagedInstance {
        final String windowId;
        final WebView webView;
        boolean desktopMode;
        int desktopPageWidth = DEFAULT_DESKTOP_WIDTH_PX;
        int zoomPercent = 100;
        String customUserAgent = "";
        boolean requestedVisible;
        boolean pausedByVisibility = false;
        String lastTitle = "";
        String lastUrl = "";
        int lastProgress = 0;
        volatile boolean canGoBackCached = false;
        volatile boolean canGoForwardCached = false;

        ManagedInstance(String windowId, WebView webView, boolean desktopMode) {
            this.windowId = windowId;
            this.webView = webView;
            this.desktopMode = desktopMode;
            this.requestedVisible = true;
        }
    }

    private final Activity activity;
    private final FrameLayout overlayContainer;
    private final FrameLayout fullscreenContainer;
    private final EventEmitter emitter;
    private final FileChooserDelegate fileChooserDelegate;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<String, ManagedInstance> instances = new ConcurrentHashMap<>();
    private final Set<String> closedWindowIds = ConcurrentHashMap.newKeySet();

    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private View activePopupOverlay;
    private WebView activePopupWebView;
    private String activePopupParentWindowId;
    private String activeWindowId;

    public ArtDeskWebViewManager(
            Activity activity,
            FrameLayout overlayContainer,
            FrameLayout fullscreenContainer,
            EventEmitter emitter,
            FileChooserDelegate fileChooserDelegate
    ) {
        this.activity = activity;
        this.overlayContainer = overlayContainer;
        this.fullscreenContainer = fullscreenContainer;
        this.emitter = emitter;
        this.fileChooserDelegate = fileChooserDelegate;
        initGlobalCookies();
    }

    private void initGlobalCookies() {
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
        } catch (Exception ignored) {
        }
    }

    private static boolean isAllowedHttpUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            return "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme);
        } catch (Exception e) {
            return false;
        }
    }

    private float density() {
        DisplayMetrics dm = activity.getResources().getDisplayMetrics();
        return dm != null && dm.density > 0 ? dm.density : 1f;
    }

    private void emitEvent(String windowId, String type, JSONObject extra) {
        if (windowId == null || closedWindowIds.contains(windowId)) return;
        try {
            JSONObject obj = extra != null ? extra : new JSONObject();
            obj.put("windowId", windowId);
            obj.put("type", type);
            emitter.emit(obj);
        } catch (Exception ignored) {
        }
    }

    private static String rewriteMobileUrlForDesktop(String rawUrl, boolean desktopMode) {
        if (!desktopMode || rawUrl == null || rawUrl.trim().isEmpty()) return rawUrl;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return rawUrl;
            String host = uri.getHost();
            if (host == null) return rawUrl;
            String lower = host.toLowerCase(java.util.Locale.US);
            String desktopHost = null;
            if ("m.youtube.com".equals(lower)) {
                desktopHost = "www.youtube.com";
            } else if ("m.facebook.com".equals(lower) || "mbasic.facebook.com".equals(lower) || "touch.facebook.com".equals(lower)) {
                desktopHost = "www.facebook.com";
            } else if ("mobile.twitter.com".equals(lower)) {
                desktopHost = "x.com";
            } else if ("m.wikipedia.org".equals(lower)) {
                desktopHost = "en.wikipedia.org";
            }
            if (desktopHost != null) {
                Uri.Builder builder = uri.buildUpon().authority(desktopHost);
                if ("m".equalsIgnoreCase(uri.getQueryParameter("app"))) {
                    builder.clearQuery();
                    for (String name : uri.getQueryParameterNames()) {
                        if ("app".equalsIgnoreCase(name)) continue;
                        for (String val : uri.getQueryParameters(name)) {
                            builder.appendQueryParameter(name, val);
                        }
                    }
                }
                return builder.build().toString();
            }
        } catch (Exception ignored) {
        }
        return rawUrl;
    }

    private static String extractInternalFallbackFromIntent(String intentUri, boolean desktopMode) {
        try {
            Intent parsed = Intent.parseUri(intentUri, Intent.URI_INTENT_SCHEME);
            if (parsed != null) {
                String fallback = parsed.getStringExtra("browser_fallback_url");
                if (fallback != null && isAllowedHttpUrl(fallback)) {
                    return rewriteMobileUrlForDesktop(fallback.trim(), desktopMode);
                }
                Uri data = parsed.getData();
                if (data != null && isAllowedHttpUrl(data.toString())) {
                    return rewriteMobileUrlForDesktop(data.toString(), desktopMode);
                }
            }
        } catch (Exception ignored) {
        }
        // Reconstruct https:// URL from intent://host/path#Intent;... when targeting web hosts (e.g. YouTube)
        try {
            int hashIdx = intentUri.indexOf('#');
            String base = hashIdx >= 0 ? intentUri.substring(0, hashIdx) : intentUri;
            if (base.toLowerCase(java.util.Locale.US).startsWith("intent://")) {
                String rest = base.substring("intent://".length());
                if (!rest.isEmpty() && rest.contains(".")) {
                    String candidate = "https://" + rest;
                    if (isAllowedHttpUrl(candidate)) {
                        return rewriteMobileUrlForDesktop(candidate, desktopMode);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private boolean handleUrlOverride(WebView view, Uri uri, ManagedInstance inst) {
        if (closedWindowIds.contains(inst.windowId)) return true;
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(java.util.Locale.US) : "";
        if ("https".equals(scheme) || "http".equals(scheme)) {
            String original = uri.toString();
            String desktopUrl = rewriteMobileUrlForDesktop(original, inst.desktopMode);
            if (!desktopUrl.equals(original)) {
                view.loadUrl(desktopUrl);
                return true;
            }
            return false; // Keep strictly inside this internal WebView
        }
        if ("about".equals(scheme) && "blank".equalsIgnoreCase(uri.getSchemeSpecificPart())) {
            return false;
        }
        if ("intent".equals(scheme)) {
            // NEVER auto-launch external apps (YouTube app / Chrome). Stay inside internal WebView.
            String fallback = extractInternalFallbackFromIntent(uri.toString(), inst.desktopMode);
            if (fallback != null) {
                view.loadUrl(fallback);
            }
            return true;
        }
        // Block external app redirects and untrusted javascript:/file:/data: top-level navigations
        return true;
    }

    private void emitNavState(ManagedInstance inst, String eventType) {
        if (inst == null || closedWindowIds.contains(inst.windowId)) return;
        try {
            JSONObject obj = new JSONObject();
            String url = inst.webView.getUrl();
            String title = inst.webView.getTitle();
            boolean back = inst.webView.canGoBack();
            boolean fwd = inst.webView.canGoForward();
            inst.canGoBackCached = back;
            inst.canGoForwardCached = fwd;
            if (url != null && !url.isEmpty()) inst.lastUrl = url;
            if (title != null && !title.isEmpty()) inst.lastTitle = title;
            obj.put("url", inst.lastUrl);
            obj.put("title", inst.lastTitle);
            obj.put("canGoBack", back);
            obj.put("canGoForward", fwd);
            obj.put("progress", inst.lastProgress);
            obj.put("desktopMode", inst.desktopMode);
            emitEvent(inst.windowId, eventType, obj);
        } catch (Exception ignored) {
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private ManagedInstance createInstance(String windowId, boolean desktopMode) {
        WebView webView = new WebView(activity);
        webView.setBackgroundColor(Color.WHITE);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSavePassword(false);
        settings.setSaveFormData(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            settings.setOffscreenPreRaster(false);
        }
        settings.setLayoutAlgorithm(WebSettings.LayoutAlgorithm.NORMAL);
        settings.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            // Strict HTTPS enforcement prevents mixed-content downgrade on login & cookie flows
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        }
        ManagedInstance inst = new ManagedInstance(windowId, webView, desktopMode);
        applyEffectiveSettings(inst);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrlOverride(view, request != null ? request.getUrl() : null, inst);
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrlOverride(view, url != null ? Uri.parse(url) : null, inst);
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (closedWindowIds.contains(inst.windowId)) return;
                inst.lastUrl = url != null ? url : "";
                inst.lastProgress = 5;
                emitNavState(inst, "pageStarted");
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (closedWindowIds.contains(inst.windowId)) return;
                inst.lastUrl = url != null ? url : inst.lastUrl;
                inst.lastProgress = 100;
                if (inst.desktopMode) {
                    applyDesktopViewportMeta(inst);
                }
                try {
                    CookieManager.getInstance().flush();
                } catch (Exception ignored) {
                }
                emitNavState(inst, "pageFinished");
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                if (closedWindowIds.contains(inst.windowId)) return;
                if (url != null && !url.isEmpty()) inst.lastUrl = url;
                emitNavState(inst, "historyUpdated");
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (closedWindowIds.contains(inst.windowId) || request == null || !request.isForMainFrame()) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("url", request.getUrl() != null ? request.getUrl().toString() : inst.lastUrl);
                    obj.put("code", error != null ? error.getErrorCode() : -1);
                    obj.put("description", error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : "Gagal memuat halaman website.");
                    obj.put("kind", "network");
                    emitEvent(inst.windowId, "error", obj);
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (!request.isForMainFrame() || errorResponse == null) return;
                int status = errorResponse.getStatusCode();
                if (status < 400) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("url", request.getUrl() != null ? request.getUrl().toString() : inst.lastUrl);
                    obj.put("code", status);
                    obj.put("description", "HTTP " + status + (errorResponse.getReasonPhrase() != null
                            ? " " + errorResponse.getReasonPhrase()
                            : ""));
                    obj.put("kind", "http");
                    emitEvent(inst.windowId, "httpError", obj);
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                // Always cancel invalid SSL certificates safely and surface honest error to UI
                handler.cancel();
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("url", error != null ? error.getUrl() : inst.lastUrl);
                    obj.put("code", error != null ? error.getPrimaryError() : -1);
                    obj.put("description", "Sertifikat SSL/TLS tidak valid atau kedaluwarsa. Koneksi dihentikan demi keamanan.");
                    obj.put("kind", "ssl");
                    emitEvent(inst.windowId, "error", obj);
                } catch (Exception ignored) {
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (closedWindowIds.contains(inst.windowId)) return;
                inst.lastProgress = newProgress;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("progress", newProgress);
                    obj.put("url", view.getUrl() != null ? view.getUrl() : inst.lastUrl);
                    emitEvent(inst.windowId, "progress", obj);
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                if (closedWindowIds.contains(inst.windowId)) return;
                if (title != null && !title.isEmpty()) {
                    inst.lastTitle = title;
                    emitNavState(inst, "title");
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }
                // Close any stale popup before mounting a new managed OAuth / dialog popup
                closeActivePopupInternal();

                final WebView popupWebView = new WebView(activity);
                popupWebView.setBackgroundColor(Color.WHITE);
                WebSettings pSettings = popupWebView.getSettings();
                pSettings.setJavaScriptEnabled(true);
                pSettings.setDomStorageEnabled(true);
                pSettings.setDatabaseEnabled(true);
                pSettings.setAllowFileAccess(false);
                pSettings.setAllowContentAccess(false);
                pSettings.setJavaScriptCanOpenWindowsAutomatically(true);
                pSettings.setSupportMultipleWindows(false);
                pSettings.setLoadWithOverviewMode(true);
                pSettings.setUseWideViewPort(true);
                pSettings.setSavePassword(false);
                pSettings.setSaveFormData(false);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    pSettings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
                    CookieManager.getInstance().setAcceptThirdPartyCookies(popupWebView, true);
                }
                pSettings.setUserAgentString(resolveEffectiveUa(inst));
                pSettings.setLayoutAlgorithm(WebSettings.LayoutAlgorithm.NORMAL);
                pSettings.setTextZoom(inst.zoomPercent);

                final TextView popupTitle = new TextView(activity);
                popupTitle.setText("Autentikasi / Jendela Pop-up");
                popupTitle.setTextColor(Color.WHITE);
                popupTitle.setTextSize(13f);
                popupTitle.setSingleLine(true);

                final Button closeBtn = new Button(activity);
                closeBtn.setText("Tutup");
                closeBtn.setAllCaps(false);
                closeBtn.setTextColor(Color.WHITE);
                closeBtn.setBackgroundColor(Color.TRANSPARENT);
                closeBtn.setOnClickListener(v -> closeActivePopupInternal());

                LinearLayout header = new LinearLayout(activity);
                header.setOrientation(LinearLayout.HORIZONTAL);
                header.setBackgroundColor(Color.parseColor("#0f172a"));
                header.setGravity(Gravity.CENTER_VERTICAL);
                int padH = Math.round(12 * density());
                int padV = Math.round(8 * density());
                header.setPadding(padH, padV, padH, padV);
                LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f
                );
                header.addView(popupTitle, titleLp);
                header.addView(closeBtn);

                LinearLayout container = new LinearLayout(activity);
                container.setOrientation(LinearLayout.VERTICAL);
                container.setBackgroundColor(Color.WHITE);
                container.addView(header, new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
                ));
                container.addView(popupWebView, new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
                ));

                popupWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        return handleUrlOverride(v, req != null ? req.getUrl() : null, inst);
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public boolean shouldOverrideUrlLoading(WebView v, String url) {
                        return handleUrlOverride(v, url != null ? Uri.parse(url) : null, inst);
                    }

                    @Override
                    public void onPageFinished(WebView v, String url) {
                        if (url != null && !url.isEmpty()) {
                            popupTitle.setText(url);
                        }
                        flushCookies();
                    }

                    @Override
                    public void onReceivedSslError(WebView v, SslErrorHandler handler, SslError error) {
                        handler.cancel();
                        try {
                            JSONObject obj = new JSONObject();
                            obj.put("url", error != null ? error.getUrl() : "");
                            obj.put("code", error != null ? error.getPrimaryError() : -1);
                            obj.put("description", "Sertifikat SSL/TLS pop-up tidak valid. Koneksi dihentikan.");
                            obj.put("kind", "ssl");
                            emitEvent(inst.windowId, "error", obj);
                        } catch (Exception ignored) {
                        }
                    }
                });

                popupWebView.setWebChromeClient(new WebChromeClient() {
                    @Override
                    public void onReceivedTitle(WebView v, String title) {
                        if (title != null && !title.isEmpty()) {
                            popupTitle.setText(title);
                        }
                    }

                    @Override
                    public void onCloseWindow(WebView window) {
                        flushCookies();
                        closeActivePopupInternal();
                    }
                });

                activePopupOverlay = container;
                activePopupWebView = popupWebView;
                activePopupParentWindowId = inst.windowId;
                fullscreenContainer.removeAllViews();
                fullscreenContainer.addView(container, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                fullscreenContainer.setVisibility(View.VISIBLE);
                overlayContainer.setVisibility(View.INVISIBLE);

                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popupWebView);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (request == null || request.getOrigin() == null) return;
                String scheme = request.getOrigin().getScheme();
                if (!"https".equalsIgnoreCase(scheme)) {
                    request.deny();
                    return;
                }
                List<String> granted = new ArrayList<>();
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(res)) {
                        granted.add(res);
                    } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                        if (ContextCompat.checkSelfPermission(activity, android.Manifest.permission.CAMERA)
                                == PackageManager.PERMISSION_GRANTED) {
                            granted.add(res);
                        }
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                        if (ContextCompat.checkSelfPermission(activity, android.Manifest.permission.RECORD_AUDIO)
                                == PackageManager.PERMISSION_GRANTED) {
                            granted.add(res);
                        }
                    }
                }
                if (granted.isEmpty()) {
                    request.deny();
                } else {
                    request.grant(granted.toArray(new String[0]));
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                boolean isHttps = origin != null && origin.toLowerCase().startsWith("https://");
                boolean hasFine = ContextCompat.checkSelfPermission(activity, android.Manifest.permission.ACCESS_FINE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED;
                callback.invoke(origin, isHttps && hasFine, false);
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (fileChooserDelegate != null) {
                    return fileChooserDelegate.onShowFileChooser(filePathCallback, fileChooserParams);
                }
                return false;
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customFullscreenView != null) {
                    onHideCustomView();
                }
                customFullscreenView = view;
                customViewCallback = callback;
                fullscreenContainer.removeAllViews();
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        Gravity.CENTER
                ));
                fullscreenContainer.setVisibility(View.VISIBLE);
                overlayContainer.setVisibility(View.INVISIBLE);
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("fullscreen", true);
                    emitEvent(inst.windowId, "fullscreen", obj);
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onHideCustomView() {
                if (customFullscreenView != null) {
                    fullscreenContainer.removeView(customFullscreenView);
                    customFullscreenView = null;
                }
                if (customViewCallback != null) {
                    try {
                        customViewCallback.onCustomViewHidden();
                    } catch (Exception ignored) {
                    }
                    customViewCallback = null;
                }
                fullscreenContainer.setVisibility(View.GONE);
                overlayContainer.setVisibility(View.VISIBLE);
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("fullscreen", false);
                    emitEvent(inst.windowId, "fullscreen", obj);
                } catch (Exception ignored) {
                }
            }
        });

        webView.setFindListener((activeMatchOrdinal, numberOfMatches, isDoneCounting) -> {
            try {
                JSONObject obj = new JSONObject();
                obj.put("active", activeMatchOrdinal);
                obj.put("total", numberOfMatches);
                obj.put("done", isDoneCounting);
                emitEvent(inst.windowId, "findResult", obj);
            } catch (Exception ignored) {
            }
        });

        webView.setDownloadListener((DownloadListener) (url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (!isAllowedHttpUrl(url)) return;
            try {
                String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setMimeType(mimeType);
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null && !cookies.isEmpty()) {
                    req.addRequestHeader("Cookie", cookies);
                }
                if (userAgent != null && !userAgent.isEmpty()) {
                    req.addRequestHeader("User-Agent", userAgent);
                }
                req.setTitle(filename);
                req.setDescription("Mengunduh melalui ArtDesk Browser");
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);

                DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm != null) {
                    long id = dm.enqueue(req);
                    JSONObject obj = new JSONObject();
                    obj.put("downloadId", id);
                    obj.put("fileName", filename);
                    obj.put("url", url);
                    obj.put("mimeType", mimeType != null ? mimeType : "");
                    obj.put("size", contentLength);
                    emitEvent(inst.windowId, "downloadStarted", obj);
                }
            } catch (Exception e) {
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("url", url);
                    obj.put("description", "Gagal memulai download: " + e.getMessage());
                    emitEvent(inst.windowId, "downloadError", obj);
                } catch (Exception ignored) {
                }
            }
        });

        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(1, 1, Gravity.TOP | Gravity.START);
        overlayContainer.addView(webView, params);
        webView.setVisibility(View.GONE);
        instances.put(windowId, inst);
        return inst;
    }

    public boolean openOrNavigate(String windowId, String url, boolean desktopMode, JSONObject bounds) {
        return openOrNavigate(windowId, url, desktopMode, DEFAULT_DESKTOP_WIDTH_PX, 100, "", bounds);
    }

    public boolean openOrNavigate(
            String windowId,
            String url,
            boolean desktopMode,
            int pageWidth,
            int zoomPercent,
            String customUserAgent,
            JSONObject bounds
    ) {
        if (windowId == null || windowId.isEmpty() || closedWindowIds.contains(windowId) || !isAllowedHttpUrl(url)) {
            return false;
        }
        final int safeWidth = sanitizePageWidth(pageWidth);
        final int safeZoom = clampZoom(zoomPercent);
        final String safeUa = sanitizeUserAgent(customUserAgent);
        mainHandler.post(() -> {
            if (closedWindowIds.contains(windowId)) return;
            ManagedInstance inst = instances.get(windowId);
            if (inst == null) {
                inst = createInstance(windowId, desktopMode);
                inst.desktopPageWidth = safeWidth;
                inst.zoomPercent = safeZoom;
                inst.customUserAgent = safeUa;
                applyEffectiveSettings(inst);
            } else {
                boolean changedUa = (inst.desktopMode != desktopMode) || !inst.customUserAgent.equals(safeUa);
                inst.desktopMode = desktopMode;
                inst.desktopPageWidth = safeWidth;
                inst.zoomPercent = safeZoom;
                inst.customUserAgent = safeUa;
                if (changedUa) {
                    applyEffectiveSettings(inst);
                } else {
                    inst.webView.getSettings().setTextZoom(safeZoom);
                }
            }
            if (inst.pausedByVisibility) {
                inst.pausedByVisibility = false;
                inst.webView.onResume();
            }
            activeWindowId = windowId;
            if (bounds != null) {
                applyBounds(inst, bounds);
            }
            inst.webView.bringToFront();
            String current = inst.webView.getUrl();
            if (current == null || !current.equals(url)) {
                inst.webView.loadUrl(url);
            }
        });
        return true;
    }

    public boolean setBounds(String windowId, JSONObject bounds) {
        if (windowId == null || bounds == null || closedWindowIds.contains(windowId)) return false;
        mainHandler.post(() -> {
            if (closedWindowIds.contains(windowId)) return;
            ManagedInstance inst = instances.get(windowId);
            if (inst != null) {
                applyBounds(inst, bounds);
            }
        });
        return true;
    }

    private void applyBounds(ManagedInstance inst, JSONObject bounds) {
        if (closedWindowIds.contains(inst.windowId)) return;
        float d = density();
        int x = Math.round((float) bounds.optDouble("x", 0) * d);
        int y = Math.round((float) bounds.optDouble("y", 0) * d);
        int w = Math.max(1, Math.round((float) bounds.optDouble("width", 1) * d));
        int h = Math.max(1, Math.round((float) bounds.optDouble("height", 1) * d));
        boolean visible = bounds.optBoolean("visible", true);

        inst.requestedVisible = visible;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h, Gravity.TOP | Gravity.START);
        lp.leftMargin = x;
        lp.topMargin = y;
        inst.webView.setLayoutParams(lp);
        boolean show = visible && w > 8 && h > 8;
        inst.webView.setVisibility(show ? View.VISIBLE : View.GONE);
        // Optimize 3 GB RAM devices: pause ONLY hidden background WebViews (never global pauseTimers!)
        if (!show && !inst.windowId.equals(activeWindowId) && !inst.pausedByVisibility) {
            inst.pausedByVisibility = true;
            inst.webView.onPause();
        } else if (show && inst.pausedByVisibility) {
            inst.pausedByVisibility = false;
            inst.webView.onResume();
        }
    }

    public boolean focus(String windowId) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        activeWindowId = windowId;
        mainHandler.post(() -> {
            if (closedWindowIds.contains(windowId) || instances.get(windowId) != inst) return;
            if (inst.pausedByVisibility) {
                inst.pausedByVisibility = false;
                inst.webView.onResume();
            }
            inst.webView.bringToFront();
            overlayContainer.invalidate();
        });
        return true;
    }

    public boolean hideAll() {
        mainHandler.post(() -> {
            for (ManagedInstance inst : instances.values()) {
                inst.webView.setVisibility(View.GONE);
                if (!inst.windowId.equals(activeWindowId) && !inst.pausedByVisibility) {
                    inst.pausedByVisibility = true;
                    inst.webView.onPause();
                }
            }
        });
        return true;
    }

    public boolean close(String windowId) {
        if (windowId == null || windowId.isEmpty()) return false;
        closedWindowIds.add(windowId);
        ManagedInstance inst = instances.remove(windowId);
        if (windowId.equals(activeWindowId)) {
            activeWindowId = null;
        }
        if (windowId.equals(activePopupParentWindowId)) {
            mainHandler.post(this::closeActivePopupInternal);
        }
        if (inst == null) return false;
        mainHandler.post(() -> {
            try {
                inst.requestedVisible = false;
                inst.webView.setVisibility(View.GONE);
                inst.webView.stopLoading();
                inst.webView.onPause();
                overlayContainer.removeView(inst.webView);
                inst.webView.destroy();
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    public boolean navigate(String windowId, String url) {
        if (windowId == null || closedWindowIds.contains(windowId) || !isAllowedHttpUrl(url)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                String target = rewriteMobileUrlForDesktop(url.trim(), inst.desktopMode);
                inst.webView.loadUrl(target);
            }
        });
        return true;
    }

    public boolean goBack(String windowId) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null || !inst.canGoBackCached) return false;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst && inst.webView.canGoBack()) {
                inst.webView.goBack();
            }
        });
        return true;
    }

    public boolean goForward(String windowId) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null || !inst.canGoForwardCached) return false;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst && inst.webView.canGoForward()) {
                inst.webView.goForward();
            }
        });
        return true;
    }

    public boolean reload(String windowId) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                inst.webView.reload();
            }
        });
        return true;
    }

    public boolean stopLoading(String windowId) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                inst.webView.stopLoading();
            }
        });
        return true;
    }

    private static String sanitizeUserAgent(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("[\\r\\n\\t\\0]", " ").replaceAll("\\s+", " ").trim();
        return cleaned.length() > 320 ? cleaned.substring(0, 320) : cleaned;
    }

    private static int clampZoom(int zoom) {
        return Math.max(50, Math.min(200, zoom));
    }

    private static int sanitizePageWidth(int width) {
        if (width == 0 || width == 1024 || width == 1280 || width == 1366 || width == 1440 || width == 1920) {
            return width;
        }
        return DEFAULT_DESKTOP_WIDTH_PX;
    }

    private String resolveEffectiveUa(ManagedInstance inst) {
        if (!inst.desktopMode) {
            return MOBILE_UA;
        }
        String custom = sanitizeUserAgent(inst.customUserAgent);
        return custom.isEmpty() ? DESKTOP_UA : custom;
    }

    private void applyEffectiveSettings(ManagedInstance inst) {
        WebSettings settings = inst.webView.getSettings();
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setLayoutAlgorithm(WebSettings.LayoutAlgorithm.NORMAL);
        settings.setUserAgentString(resolveEffectiveUa(inst));
        settings.setTextZoom(clampZoom(inst.zoomPercent));
    }

    private void applyDesktopViewportMeta(ManagedInstance inst) {
        if (!inst.desktopMode || inst.desktopPageWidth <= 0) return;
        int targetWidth = sanitizePageWidth(inst.desktopPageWidth);
        if (targetWidth <= 0) return;
        // Compute safe initial-scale relative to visible WebView CSS width
        float d = density();
        int viewPx = inst.webView.getWidth();
        float viewCss = viewPx > 0 ? (viewPx / d) : targetWidth;
        float fitScale = Math.min(1.0f, Math.max(0.25f, viewCss / (float) targetWidth));
        float effectiveScale = Math.min(2.0f, Math.max(0.25f, fitScale * (clampZoom(inst.zoomPercent) / 100f)));
        String scaleStr = String.format(java.util.Locale.US, "%.3f", effectiveScale);
        // Fixed static JS updating only the viewport meta tag (zero untrusted user data interpolated)
        String js = "(function(){"
                + "try{"
                + "var m=document.querySelector('meta[name=\"viewport\"]');"
                + "if(!m){m=document.createElement('meta');m.name='viewport';(document.head||document.documentElement).appendChild(m);}"
                + "m.setAttribute('content','width=" + targetWidth + ",initial-scale=" + scaleStr + ",minimum-scale=0.25,maximum-scale=4.0,user-scalable=yes');"
                + "}catch(e){}"
                + "})();";
        try {
            inst.webView.evaluateJavascript(js, null);
        } catch (Exception ignored) {
        }
    }

    public boolean setDesktopMode(String windowId, boolean desktopMode) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        inst.desktopMode = desktopMode;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                applyEffectiveSettings(inst);
                inst.webView.reload();
            }
        });
        return true;
    }

    public boolean setDesktopConfig(String windowId, JSONObject config) {
        if (windowId == null || config == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        boolean nextDesktop = config.optBoolean("desktopMode", inst.desktopMode);
        int nextWidth = sanitizePageWidth(config.optInt("pageWidth", inst.desktopPageWidth));
        int nextZoom = clampZoom(config.optInt("zoomPercent", inst.zoomPercent));
        String nextUa = config.has("userAgent") ? sanitizeUserAgent(config.optString("userAgent", "")) : inst.customUserAgent;
        boolean shouldReload = (inst.desktopMode != nextDesktop) || !inst.customUserAgent.equals(nextUa);
        inst.desktopMode = nextDesktop;
        inst.desktopPageWidth = nextWidth;
        inst.zoomPercent = nextZoom;
        inst.customUserAgent = nextUa;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                applyEffectiveSettings(inst);
                if (shouldReload) {
                    inst.webView.reload();
                } else if (inst.desktopMode) {
                    applyDesktopViewportMeta(inst);
                }
            }
        });
        return true;
    }

    public boolean setZoomPercent(String windowId, int zoomPercent) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        inst.zoomPercent = clampZoom(zoomPercent);
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                inst.webView.getSettings().setTextZoom(inst.zoomPercent);
                if (inst.desktopMode) {
                    applyDesktopViewportMeta(inst);
                }
            }
        });
        return true;
    }

    public boolean findInPage(String windowId, String query, boolean forward) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        mainHandler.post(() -> {
            if (closedWindowIds.contains(windowId) || instances.get(windowId) != inst) return;
            if (query == null || query.isEmpty()) {
                inst.webView.clearMatches();
            } else {
                inst.webView.findAllAsync(query);
                inst.webView.findNext(forward);
            }
        });
        return true;
    }

    public boolean clearFind(String windowId) {
        if (windowId == null || closedWindowIds.contains(windowId)) return false;
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return false;
        mainHandler.post(() -> {
            if (!closedWindowIds.contains(windowId) && instances.get(windowId) == inst) {
                inst.webView.clearMatches();
            }
        });
        return true;
    }

    public String getState(String windowId) {
        ManagedInstance inst = instances.get(windowId);
        if (inst == null) return "{}";
        try {
            JSONObject obj = new JSONObject();
            obj.put("url", inst.lastUrl);
            obj.put("title", inst.lastTitle);
            obj.put("progress", inst.lastProgress);
            obj.put("desktopMode", inst.desktopMode);
            obj.put("canGoBack", inst.webView.canGoBack());
            obj.put("canGoForward", inst.webView.canGoForward());
            return obj.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void closeActivePopupInternal() {
        try {
            if (activePopupWebView != null) {
                activePopupWebView.stopLoading();
                activePopupWebView.destroy();
                activePopupWebView = null;
            }
            if (activePopupOverlay != null) {
                fullscreenContainer.removeView(activePopupOverlay);
                activePopupOverlay = null;
            }
            activePopupParentWindowId = null;
            if (customFullscreenView == null) {
                fullscreenContainer.setVisibility(View.GONE);
                overlayContainer.setVisibility(View.VISIBLE);
            }
        } catch (Exception ignored) {
        }
    }

    public boolean flushCookies() {
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.flush();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public String getCookieStatusJson(String rawUrl) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("supported", true);
            CookieManager cm = CookieManager.getInstance();
            obj.put("acceptCookies", cm.acceptCookie());
            boolean thirdParty = Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP;
            if (thirdParty && activeWindowId != null) {
                ManagedInstance inst = instances.get(activeWindowId);
                if (inst != null) {
                    thirdParty = cm.acceptThirdPartyCookies(inst.webView);
                }
            }
            obj.put("thirdPartyCookies", thirdParty);
            String host = "";
            boolean isHttps = false;
            int cookieCount = 0;
            boolean hasCookies = false;
            if (rawUrl != null && isAllowedHttpUrl(rawUrl)) {
                Uri uri = Uri.parse(rawUrl.trim());
                host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                isHttps = "https".equalsIgnoreCase(uri.getScheme());
                String raw = cm.getCookie(rawUrl.trim());
                if (raw != null && !raw.trim().isEmpty()) {
                    hasCookies = true;
                    // Count keys only — NEVER expose raw cookie values or session tokens to JS
                    cookieCount = raw.split(";").length;
                }
            }
            obj.put("host", host);
            obj.put("isHttps", isHttps);
            obj.put("hasCookiesForSite", hasCookies);
            obj.put("cookieCount", cookieCount);
            obj.put("note", "Android System WebView menyimpan cookie secara persisten pada penyimpanan terisolasi aplikasi.");
        } catch (Exception e) {
            try {
                obj.put("supported", false);
                obj.put("error", e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return obj.toString();
    }

    public boolean clearSiteCookies(String rawUrl) {
        if (rawUrl == null || !isAllowedHttpUrl(rawUrl)) return false;
        Uri uri;
        try {
            uri = Uri.parse(rawUrl.trim());
        } catch (Exception e) {
            return false;
        }
        final String host = uri.getHost();
        if (host == null || host.isEmpty()) return false;
        final String originUrl = (uri.getScheme() != null ? uri.getScheme() : "https") + "://" + host + "/";
        mainHandler.post(() -> {
            try {
                CookieManager cm = CookieManager.getInstance();
                String existing = cm.getCookie(rawUrl.trim());
                if (existing == null || existing.trim().isEmpty()) {
                    existing = cm.getCookie(originUrl);
                }
                if (existing != null && !existing.trim().isEmpty()) {
                    String[] parts = existing.split(";");
                    String[] domains = new String[]{host, "." + host};
                    for (String part : parts) {
                        int eq = part.indexOf('=');
                        String name = (eq > 0 ? part.substring(0, eq) : part).trim();
                        if (name.isEmpty()) continue;
                        cm.setCookie(originUrl, name + "=; Max-Age=0; Path=/; Secure");
                        cm.setCookie(originUrl, name + "=; Max-Age=0; Path=/");
                        for (String dom : domains) {
                            cm.setCookie(originUrl, name + "=; Max-Age=0; Path=/; Domain=" + dom + "; Secure");
                            cm.setCookie(originUrl, name + "=; Max-Age=0; Path=/; Domain=" + dom);
                        }
                    }
                    cm.flush();
                }
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    public boolean clearAllData() {
        mainHandler.post(() -> {
            try {
                closeActivePopupInternal();
                CookieManager cm = CookieManager.getInstance();
                cm.removeAllCookies(null);
                cm.flush();
                WebStorage.getInstance().deleteAllData();
                for (ManagedInstance inst : instances.values()) {
                    inst.webView.clearCache(true);
                    inst.webView.clearHistory();
                }
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    public boolean handleBackPress() {
        if (activePopupOverlay != null) {
            mainHandler.post(() -> {
                if (activePopupWebView != null && activePopupWebView.canGoBack()) {
                    activePopupWebView.goBack();
                } else {
                    flushCookies();
                    closeActivePopupInternal();
                }
            });
            return true;
        }
        if (customFullscreenView != null) {
            mainHandler.post(() -> {
                if (customViewCallback != null) customViewCallback.onCustomViewHidden();
            });
            return true;
        }
        if (activeWindowId != null) {
            ManagedInstance inst = instances.get(activeWindowId);
            if (inst != null && inst.requestedVisible && inst.canGoBackCached) {
                mainHandler.post(() -> {
                    if (!closedWindowIds.contains(inst.windowId) && instances.get(inst.windowId) == inst && inst.webView.canGoBack()) {
                        inst.webView.goBack();
                    }
                });
                return true;
            }
        }
        return false;
    }

    public void destroyAll() {
        mainHandler.post(this::closeActivePopupInternal);
        for (String id : new ArrayList<>(instances.keySet())) {
            close(id);
        }
    }
}
