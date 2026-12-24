package com.artdesk.launcher.wallpaper;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;

import org.json.JSONObject;

/**
 * Android Media3 ExoPlayer Live Video Wallpaper Manager.
 * - Uses hardware video decoding by default (with automatic fallback).
 * - Single shared ExoPlayer instance (never runs two decoders simultaneously).
 * - Loops seamlessly via Player.REPEAT_MODE_ONE.
 * - Caps decode resolution based on device RAM / user preference (480p / 720p / 1080p).
 * - Automatically pauses on screen off, onPause(), and onStop().
 * - Persists wallpaper config and URIs across app closes and device restarts.
 */
public class ArtDeskVideoWallpaperManager {

    private static final String PREFS_NAME = "nexora_video_wallpaper_prefs";
    private static final String KEY_CONFIG_JSON = "config_json";

    private final Activity activity;
    private final Context appContext;
    private final SharedPreferences prefs;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private ExoPlayer player;
    private BroadcastReceiver screenStateReceiver;
    private boolean screenOn = true;
    private boolean appForeground = true;
    private boolean receiverRegistered = false;
    private String currentActiveUri = null;
    private JSONObject lastConfig = new JSONObject();

    public ArtDeskVideoWallpaperManager(Activity activity) {
        this.activity = activity;
        this.appContext = activity.getApplicationContext();
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        loadSavedConfig();
        registerScreenReceiver();
    }

    private void loadSavedConfig() {
        String raw = prefs.getString(KEY_CONFIG_JSON, "{}");
        try {
            lastConfig = new JSONObject(raw);
        } catch (Exception e) {
            lastConfig = new JSONObject();
        }
    }

    private void registerScreenReceiver() {
        if (receiverRegistered) return;
        screenStateReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent != null ? intent.getAction() : null;
                if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                    screenOn = false;
                    pause();
                } else if (Intent.ACTION_SCREEN_ON.equals(action)) {
                    screenOn = true;
                    if (appForeground) {
                        resume();
                    }
                }
            }
        };
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            filter.addAction(Intent.ACTION_SCREEN_ON);
            appContext.registerReceiver(screenStateReceiver, filter);
            receiverRegistered = true;
        } catch (Exception ignored) {
        }
    }

    private void ensurePlayer() {
        if (player != null) return;
        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(appContext)
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF)
                .setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(appContext, renderersFactory).build();
        player.setRepeatMode(Player.REPEAT_MODE_ONE);
        player.setPlayWhenReady(false);
        player.setVolume(0f);
    }

    private void applyMaxResolutionCap(String maxResolution, boolean lowRamMode) {
        if (player == null) return;
        int maxW = 1920;
        int maxH = 1080;
        if (lowRamMode || "480p".equalsIgnoreCase(maxResolution)) {
            maxW = 854;
            maxH = 480;
        } else if ("720p".equalsIgnoreCase(maxResolution)) {
            maxW = 1280;
            maxH = 720;
        }
        TrackSelectionParameters params = player.getTrackSelectionParameters()
                .buildUpon()
                .setMaxVideoSize(maxW, maxH)
                .build();
        player.setTrackSelectionParameters(params);
    }

    public String getConfigJson() {
        return lastConfig.toString();
    }

    public boolean setConfigJson(String rawJson) {
        if (rawJson == null || rawJson.trim().isEmpty()) return false;
        try {
            JSONObject obj = new JSONObject(rawJson);
            lastConfig = obj;
            prefs.edit().putString(KEY_CONFIG_JSON, obj.toString()).apply();

            final boolean lowRam = obj.optBoolean("lowRamVideoMode", false);
            final String maxRes = obj.optString("maxResolution", "auto");
            mainHandler.post(() -> {
                if (player != null) {
                    applyMaxResolutionCap(maxRes, lowRam);
                }
            });
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean prepareUri(String rawUri, boolean muted, int volumePercent, String maxResolution, boolean lowRamMode) {
        if (rawUri == null || rawUri.trim().isEmpty()) {
            pause();
            return false;
        }
        final Uri uri;
        try {
            uri = Uri.parse(rawUri.trim());
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            if (!"content".equals(scheme) && !"file".equals(scheme)) {
                return false;
            }
        } catch (Exception e) {
            return false;
        }
        mainHandler.post(() -> {
            ensurePlayer();
            if (player == null) return;
            applyMaxResolutionCap(maxResolution, lowRamMode);
            float vol = muted ? 0f : Math.max(0f, Math.min(1f, volumePercent / 100f));
            player.setVolume(vol);
            if (!rawUri.equals(currentActiveUri)) {
                currentActiveUri = rawUri;
                player.setMediaItem(MediaItem.fromUri(uri));
                player.prepare();
            }
            if (screenOn && appForeground) {
                player.setPlayWhenReady(true);
            }
        });
        return true;
    }

    public String validateLocalVideoUriJson(String rawUri) {
        JSONObject result = new JSONObject();
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try {
            Uri uri = Uri.parse(rawUri);
            retriever.setDataSource(appContext, uri);
            String mime = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE);
            String wStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
            String hStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
            String dStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            int width = wStr != null ? Integer.parseInt(wStr) : 0;
            int height = hStr != null ? Integer.parseInt(hStr) : 0;
            long durationMs = dStr != null ? Long.parseLong(dStr) : 0L;
            boolean valid = width > 0 && height > 0 && (mime == null || mime.startsWith("video/"));
            result.put("valid", valid);
            result.put("mimeType", mime != null ? mime : "video/mp4");
            result.put("width", width);
            result.put("height", height);
            result.put("durationSec", Math.round(durationMs / 100.0) / 10.0);
        } catch (Exception e) {
            try {
                result.put("valid", false);
                result.put("error", e.getMessage());
            } catch (Exception ignored) {
            }
        } finally {
            try {
                retriever.release();
            } catch (Exception ignored) {
            }
        }
        return result.toString();
    }

    public boolean pause() {
        mainHandler.post(() -> {
            if (player != null) {
                player.setPlayWhenReady(false);
                player.pause();
            }
        });
        return true;
    }

    public boolean resume() {
        if (!screenOn || !appForeground) return false;
        mainHandler.post(() -> {
            if (player != null && currentActiveUri != null) {
                player.setPlayWhenReady(true);
                player.play();
            }
        });
        return true;
    }

    public void onActivityPause() {
        appForeground = false;
        pause();
    }

    public void onActivityStop() {
        appForeground = false;
        pause();
    }

    public void onActivityResume() {
        appForeground = true;
        if (screenOn && currentActiveUri != null) {
            resume();
        }
    }

    public boolean clearConfig() {
        lastConfig = new JSONObject();
        currentActiveUri = null;
        prefs.edit().remove(KEY_CONFIG_JSON).apply();
        mainHandler.post(() -> {
            if (player != null) {
                player.stop();
                player.clearMediaItems();
            }
        });
        return true;
    }

    public void release() {
        if (receiverRegistered && screenStateReceiver != null) {
            try {
                appContext.unregisterReceiver(screenStateReceiver);
            } catch (Exception ignored) {
            }
            receiverRegistered = false;
        }
        mainHandler.post(() -> {
            if (player != null) {
                try {
                    player.release();
                } catch (Exception ignored) {
                }
                player = null;
            }
        });
    }
}
