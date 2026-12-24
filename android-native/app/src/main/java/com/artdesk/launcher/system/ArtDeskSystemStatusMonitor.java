package com.artdesk.launcher.system;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.NetworkRequest;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.telephony.PhoneStateListener;
import android.telephony.SignalStrength;
import android.telephony.TelephonyCallback;
import android.telephony.TelephonyDisplayInfo;
import android.telephony.TelephonyManager;

import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Real-time native Android system status monitor for NEXORA.
 * Monitors actual OS hardware and connectivity state via:
 * - ConnectivityManager.NetworkCallback & NetworkCapabilities (NET_CAPABILITY_VALIDATED)
 * - WifiManager (enable state, SSID when permitted, RSSI, signal bars 0..4, link speed)
 * - TelephonyManager + TelephonyCallback (API 31+) / PhoneStateListener (API 21..30)
 * - BluetoothManager / BluetoothAdapter + ACL & profile connection broadcasts
 * - BatteryManager sticky/live broadcasts & PowerManager battery saver state
 * - Airplane Mode broadcast & Settings.Global
 *
 * Zero simulated values. All listeners, receivers, and callbacks are cleaned up in stop().
 */
public class ArtDeskSystemStatusMonitor {

    public interface StatusListener {
        void onStatusChanged(JSONObject snapshot);
    }

    private static final long EMIT_DEBOUNCE_MS = 150L;
    private static final int NETWORK_TYPE_LTE_CA_COMPAT = 19;
    private static final int NETWORK_TYPE_NR_COMPAT = 20;

    private final Context context;
    private final StatusListener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Object stateLock = new Object();

    private boolean started = false;
    private boolean receiversRegistered = false;
    private boolean defaultNetCallbackRegistered = false;
    private boolean allNetCallbackRegistered = false;
    private boolean telephonyRegistered = false;
    private boolean emitScheduled = false;

    private BroadcastReceiver statusReceiver;
    private ConnectivityManager.NetworkCallback defaultNetCallback;
    private ConnectivityManager.NetworkCallback allNetCallback;
    private Object api31TelephonyCallback;
    @SuppressWarnings("deprecation")
    private PhoneStateListener legacyPhoneStateListener;

    // Live event-driven caches populated strictly by Android OS callbacks/broadcasts
    private volatile int cachedCellularSignalLevel = -1; // 0..4, -1 = unknown
    private volatile int cachedOverrideNetworkType = 0; // TelephonyDisplayInfo override on API 30+
    private volatile WifiInfo cachedCallbackWifiInfo = null;
    private volatile int lastBtAclCount = 0;
    private final Set<String> connectedBtAddresses = Collections.synchronizedSet(new HashSet<>());
    private volatile String lastSignature = "";

    private final Runnable emitRunnable = new Runnable() {
        @Override
        public void run() {
            synchronized (stateLock) {
                emitScheduled = false;
            }
            pushSnapshot(false);
        }
    };

    public ArtDeskSystemStatusMonitor(Context context, StatusListener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    public synchronized void start() {
        if (started) return;
        started = true;
        registerBroadcastReceivers();
        registerNetworkCallbacks();
        registerTelephonyMonitor();
        // Push initial real OS state immediately
        pushSnapshot(true);
    }

    public synchronized void stop() {
        started = false;
        mainHandler.removeCallbacksAndMessages(null);
        synchronized (stateLock) {
            emitScheduled = false;
        }
        unregisterTelephonyMonitor();
        unregisterNetworkCallbacks();
        unregisterBroadcastReceivers();
        cachedCallbackWifiInfo = null;
        connectedBtAddresses.clear();
    }

    /**
     * Force an immediate re-read and push to JS (e.g. on Activity onResume or after permission grant).
     */
    public void refreshNow(boolean forceEmit) {
        if (!started) return;
        // Re-register telephony monitor if READ_PHONE_STATE was just granted
        if (!telephonyRegistered) {
            registerTelephonyMonitor();
        }
        pushSnapshot(forceEmit);
    }

    private void scheduleEmit(boolean immediate) {
        if (!started) return;
        if (immediate) {
            mainHandler.removeCallbacks(emitRunnable);
            synchronized (stateLock) {
                emitScheduled = false;
            }
            mainHandler.post(() -> pushSnapshot(false));
            return;
        }
        synchronized (stateLock) {
            if (emitScheduled) return;
            emitScheduled = true;
        }
        mainHandler.postDelayed(emitRunnable, EMIT_DEBOUNCE_MS);
    }

    private void pushSnapshot(boolean forceEmit) {
        if (!started || listener == null) return;
        try {
            JSONObject snapshot = buildSnapshotJson();
            String sig = buildChangeSignature(snapshot);
            if (!forceEmit && sig.equals(lastSignature)) {
                return;
            }
            lastSignature = sig;
            listener.onStatusChanged(snapshot);
        } catch (Exception ignored) {
        }
    }

    private String buildChangeSignature(JSONObject s) {
        return s.optBoolean("online") + "|"
                + s.optBoolean("hasInternetCapability") + "|"
                + s.optBoolean("internetValidated") + "|"
                + s.optBoolean("airplaneMode") + "|"
                + s.optString("activeTransport") + "|"
                + s.optBoolean("wifiEnabled") + "|"
                + s.optBoolean("wifiConnected") + "|"
                + s.optBoolean("wifiInternetValidated") + "|"
                + s.optString("wifiSsid") + "|"
                + s.optInt("wifiSignalLevel") + "|"
                + s.optBoolean("mobileDataEnabled") + "|"
                + s.optString("mobileDataState") + "|"
                + s.optBoolean("cellularAvailable") + "|"
                + s.optBoolean("cellularConnected") + "|"
                + s.optBoolean("cellularInternetValidated") + "|"
                + s.optString("cellularNetworkType") + "|"
                + s.optInt("cellularSignalLevel") + "|"
                + s.optBoolean("bluetoothEnabled") + "|"
                + s.optBoolean("bluetoothConnected") + "|"
                + s.optInt("bluetoothConnectedCount") + "|"
                + s.optInt("batteryLevel") + "|"
                + s.optBoolean("charging") + "|"
                + s.optBoolean("batterySaver") + "|"
                + s.optInt("downstreamKbps") + "|"
                + s.optString("permissionsSig");
    }

    private void registerBroadcastReceivers() {
        if (receiversRegistered) return;
        statusReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                if (intent == null || intent.getAction() == null) return;
                String action = intent.getAction();
                boolean immediate = true;

                if (WifiManager.RSSI_CHANGED_ACTION.equals(action)) {
                    immediate = false;
                } else if (BluetoothDevice.ACTION_ACL_CONNECTED.equals(action)) {
                    handleBluetoothAcl(intent, true);
                } else if (BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(action)) {
                    handleBluetoothAcl(intent, false);
                } else if (BluetoothAdapter.ACTION_STATE_CHANGED.equals(action)) {
                    int state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR);
                    if (state == BluetoothAdapter.STATE_OFF || state == BluetoothAdapter.STATE_TURNING_OFF) {
                        connectedBtAddresses.clear();
                        lastBtAclCount = 0;
                    }
                } else if (WifiManager.WIFI_STATE_CHANGED_ACTION.equals(action)) {
                    int wifiState = intent.getIntExtra(WifiManager.EXTRA_WIFI_STATE, WifiManager.WIFI_STATE_UNKNOWN);
                    if (wifiState == WifiManager.WIFI_STATE_DISABLED || wifiState == WifiManager.WIFI_STATE_DISABLING) {
                        cachedCallbackWifiInfo = null;
                    }
                }

                scheduleEmit(immediate);
            }
        };

        IntentFilter filter = new IntentFilter();
        filter.addAction(WifiManager.WIFI_STATE_CHANGED_ACTION);
        filter.addAction(WifiManager.NETWORK_STATE_CHANGED_ACTION);
        filter.addAction(WifiManager.RSSI_CHANGED_ACTION);
        filter.addAction(ConnectivityManager.CONNECTIVITY_ACTION);
        filter.addAction(Intent.ACTION_BATTERY_CHANGED);
        filter.addAction(Intent.ACTION_POWER_CONNECTED);
        filter.addAction(Intent.ACTION_POWER_DISCONNECTED);
        filter.addAction(Intent.ACTION_AIRPLANE_MODE_CHANGED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            filter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
        }
        filter.addAction(BluetoothAdapter.ACTION_STATE_CHANGED);
        filter.addAction(BluetoothAdapter.ACTION_CONNECTION_STATE_CHANGED);
        filter.addAction(BluetoothDevice.ACTION_ACL_CONNECTED);
        filter.addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(statusReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                context.registerReceiver(statusReceiver, filter);
            }
            receiversRegistered = true;
        } catch (Exception ignored) {
            statusReceiver = null;
            receiversRegistered = false;
        }
    }

    private void unregisterBroadcastReceivers() {
        if (!receiversRegistered || statusReceiver == null) return;
        try {
            context.unregisterReceiver(statusReceiver);
        } catch (Exception ignored) {
        }
        statusReceiver = null;
        receiversRegistered = false;
    }

    @SuppressLint("MissingPermission")
    private void handleBluetoothAcl(Intent intent, boolean connected) {
        try {
            BluetoothDevice device = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class);
            } else {
                device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
            }
            if (device != null && hasBluetoothConnectPermission()) {
                String addr = device.getAddress();
                if (addr != null && !addr.isEmpty()) {
                    if (connected) {
                        connectedBtAddresses.add(addr);
                    } else {
                        connectedBtAddresses.remove(addr);
                    }
                    lastBtAclCount = connectedBtAddresses.size();
                    return;
                }
            }
        } catch (SecurityException ignored) {
        } catch (Exception ignored) {
        }
        // Fallback counter when address cannot be read without permission
        if (connected) {
            lastBtAclCount = Math.max(1, lastBtAclCount + 1);
        } else {
            lastBtAclCount = Math.max(0, lastBtAclCount - 1);
        }
    }

    private void registerNetworkCallbacks() {
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return;

        if (!defaultNetCallbackRegistered && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    defaultNetCallback = Api31NetworkHelper.createCallback(this);
                } else {
                    defaultNetCallback = createStandardNetworkCallback();
                }
                cm.registerDefaultNetworkCallback(defaultNetCallback);
                defaultNetCallbackRegistered = true;
            } catch (Exception ignored) {
                defaultNetCallback = null;
                defaultNetCallbackRegistered = false;
            }
        }

        if (!allNetCallbackRegistered) {
            try {
                allNetCallback = createStandardNetworkCallback();
                NetworkRequest request = new NetworkRequest.Builder()
                        .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                        .build();
                cm.registerNetworkCallback(request, allNetCallback);
                allNetCallbackRegistered = true;
            } catch (Exception ignored) {
                allNetCallback = null;
                allNetCallbackRegistered = false;
            }
        }
    }

    private ConnectivityManager.NetworkCallback createStandardNetworkCallback() {
        return new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                scheduleEmit(true);
            }

            @Override
            public void onLost(@NonNull Network network) {
                scheduleEmit(true);
            }

            @Override
            public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                handleNetworkCapabilities(caps);
                scheduleEmit(false);
            }
        };
    }

    void handleNetworkCapabilities(NetworkCapabilities caps) {
        if (caps == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                Object info = caps.getTransportInfo();
                if (info instanceof WifiInfo) {
                    cachedCallbackWifiInfo = (WifiInfo) info;
                }
            }
        }
    }

    private void unregisterNetworkCallbacks() {
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return;

        if (defaultNetCallbackRegistered && defaultNetCallback != null) {
            try {
                cm.unregisterNetworkCallback(defaultNetCallback);
            } catch (Exception ignored) {
            }
            defaultNetCallback = null;
            defaultNetCallbackRegistered = false;
        }
        if (allNetCallbackRegistered && allNetCallback != null) {
            try {
                cm.unregisterNetworkCallback(allNetCallback);
            } catch (Exception ignored) {
            }
            allNetCallback = null;
            allNetCallbackRegistered = false;
        }
    }

    @SuppressWarnings("deprecation")
    private void registerTelephonyMonitor() {
        if (telephonyRegistered) return;
        TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
        if (tm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                api31TelephonyCallback = Api31TelephonyHelper.register(context, tm, this);
                telephonyRegistered = api31TelephonyCallback != null;
            } catch (SecurityException ignored) {
                api31TelephonyCallback = null;
                telephonyRegistered = false;
            } catch (Exception ignored) {
                api31TelephonyCallback = null;
                telephonyRegistered = false;
            }
            return;
        }

        try {
            legacyPhoneStateListener = new PhoneStateListener() {
                @Override
                public void onSignalStrengthsChanged(SignalStrength signalStrength) {
                    updateSignalStrength(signalStrength);
                }

                @Override
                public void onDataConnectionStateChanged(int state, int networkType) {
                    scheduleEmit(true);
                }

                @Override
                public void onDisplayInfoChanged(@NonNull TelephonyDisplayInfo displayInfo) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        cachedOverrideNetworkType = displayInfo.getOverrideNetworkType();
                        scheduleEmit(false);
                    }
                }
            };
            int events = PhoneStateListener.LISTEN_SIGNAL_STRENGTHS
                    | PhoneStateListener.LISTEN_DATA_CONNECTION_STATE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && hasPhoneStatePermission()) {
                events |= PhoneStateListener.LISTEN_DISPLAY_INFO_CHANGED;
            }
            tm.listen(legacyPhoneStateListener, events);
            telephonyRegistered = true;
        } catch (SecurityException ignored) {
            legacyPhoneStateListener = null;
            telephonyRegistered = false;
        } catch (Exception ignored) {
            legacyPhoneStateListener = null;
            telephonyRegistered = false;
        }
    }

    @SuppressWarnings("deprecation")
    private void unregisterTelephonyMonitor() {
        if (!telephonyRegistered) return;
        TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
        if (tm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && api31TelephonyCallback != null) {
                Api31TelephonyHelper.unregister(tm, api31TelephonyCallback);
            } else if (legacyPhoneStateListener != null) {
                try {
                    tm.listen(legacyPhoneStateListener, PhoneStateListener.LISTEN_NONE);
                } catch (Exception ignored) {
                }
            }
        }
        api31TelephonyCallback = null;
        legacyPhoneStateListener = null;
        telephonyRegistered = false;
    }

    void updateSignalStrength(SignalStrength signalStrength) {
        if (signalStrength == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                int lvl = signalStrength.getLevel();
                cachedCellularSignalLevel = Math.max(0, Math.min(4, lvl));
            } else {
                cachedCellularSignalLevel = -1;
            }
            scheduleEmit(false);
        } catch (Exception ignored) {
        }
    }

    void updateOverrideNetworkType(int overrideType) {
        cachedOverrideNetworkType = overrideType;
        scheduleEmit(false);
    }

    public boolean hasNetworkStatePermission() {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_NETWORK_STATE)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean hasWifiStatePermission() {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_WIFI_STATE)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean hasChangeWifiStatePermission() {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.CHANGE_WIFI_STATE)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean hasFineLocationPermission() {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean hasCoarseLocationPermission() {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean hasPhoneStatePermission() {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean isLocationServiceEnabled() {
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return lm.isLocationEnabled();
            }
            @SuppressWarnings("deprecation")
            int mode = Settings.Secure.getInt(context.getContentResolver(), Settings.Secure.LOCATION_MODE, 0);
            return mode != Settings.Secure.LOCATION_MODE_OFF;
        } catch (Exception e) {
            return false;
        }
    }

    public List<String> getMissingRuntimePermissions() {
        List<String> missing = new ArrayList<>();
        if (!hasFineLocationPermission()) {
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (!hasPhoneStatePermission()) {
            missing.add(Manifest.permission.READ_PHONE_STATE);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !hasBluetoothConnectPermission()) {
            missing.add(Manifest.permission.BLUETOOTH_CONNECT);
        }
        return missing;
    }

    public JSONObject getPermissionsJson() {
        JSONObject p = new JSONObject();
        try {
            p.put("networkState", hasNetworkStatePermission());
            p.put("wifiState", hasWifiStatePermission());
            p.put("changeWifiState", hasChangeWifiStatePermission());
            p.put("fineLocation", hasFineLocationPermission());
            p.put("coarseLocation", hasCoarseLocationPermission());
            p.put("phoneState", hasPhoneStatePermission());
            p.put("bluetoothConnect", hasBluetoothConnectPermission());
            p.put("locationServiceEnabled", isLocationServiceEnabled());
            p.put("androidApiLevel", Build.VERSION.SDK_INT);
            JSONArray missingArr = new JSONArray();
            for (String m : getMissingRuntimePermissions()) {
                missingArr.put(m);
            }
            p.put("missingRuntime", missingArr);
        } catch (Exception ignored) {
        }
        return p;
    }

    @SuppressWarnings("deprecation")
    public JSONObject buildSnapshotJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("supported", true);
            obj.put("timestamp", System.currentTimeMillis());
            obj.put("androidApiLevel", Build.VERSION.SDK_INT);

            // Airplane Mode
            boolean airplaneMode = readAirplaneMode();
            obj.put("airplaneMode", airplaneMode);

            // ConnectivityManager real network inspection
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            boolean activeHasInternetCap = false;
            boolean activeInternetValidated = false;
            boolean activeWifi = false;
            boolean activeCellular = false;
            boolean activeEthernet = false;
            boolean activeBluetoothNet = false;
            boolean anyWifiConnected = false;
            boolean anyWifiInternetValidated = false;
            boolean anyCellularConnected = false;
            boolean anyCellularInternetValidated = false;
            int downstreamKbps = -1;
            int upstreamKbps = -1;
            WifiInfo capsWifiInfo = cachedCallbackWifiInfo;

            if (cm != null && hasNetworkStatePermission()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Network active = cm.getActiveNetwork();
                    if (active != null) {
                        NetworkCapabilities activeCaps = cm.getNetworkCapabilities(active);
                        if (activeCaps != null) {
                            activeHasInternetCap = activeCaps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
                            activeInternetValidated = activeHasInternetCap
                                    && activeCaps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                            activeWifi = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                            activeCellular = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);
                            activeEthernet = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
                            activeBluetoothNet = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH);
                            downstreamKbps = activeCaps.getLinkDownstreamBandwidthKbps();
                            upstreamKbps = activeCaps.getLinkUpstreamBandwidthKbps();
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && activeWifi) {
                                Object tInfo = activeCaps.getTransportInfo();
                                if (tInfo instanceof WifiInfo) {
                                    capsWifiInfo = (WifiInfo) tInfo;
                                }
                            }
                        }
                    }

                    // Inspect ALL networks so Wi-Fi <-> Mobile Data availability is accurate
                    Network[] allNetworks = cm.getAllNetworks();
                    if (allNetworks != null) {
                        for (Network net : allNetworks) {
                            NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                            if (caps == null) continue;
                            boolean hasInet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
                            boolean validated = hasInet
                                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                                anyWifiConnected = true;
                                if (validated) anyWifiInternetValidated = true;
                            }
                            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
                                anyCellularConnected = true;
                                if (validated) anyCellularInternetValidated = true;
                            }
                        }
                    }
                } else {
                    NetworkInfo activeInfo = cm.getActiveNetworkInfo();
                    if (activeInfo != null && activeInfo.isConnected()) {
                        activeHasInternetCap = true;
                        activeInternetValidated = true;
                        int t = activeInfo.getType();
                        activeWifi = (t == ConnectivityManager.TYPE_WIFI);
                        activeCellular = (t == ConnectivityManager.TYPE_MOBILE);
                        activeEthernet = (t == ConnectivityManager.TYPE_ETHERNET);
                        activeBluetoothNet = (t == ConnectivityManager.TYPE_BLUETOOTH);
                        anyWifiConnected = activeWifi;
                        anyWifiInternetValidated = activeWifi;
                        anyCellularConnected = activeCellular;
                        anyCellularInternetValidated = activeCellular;
                    }
                }
            }

            // Wi-Fi Manager detailed state
            boolean wifiEnabled = false;
            boolean wifiHasInfo = false;
            String wifiSsid = "";
            int wifiRssi = Integer.MIN_VALUE;
            int wifiSignalLevel = -1; // 0..4
            int wifiLinkSpeedMbps = -1;
            boolean wifiSsidNeedsPermission = false;

            WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            if (wm != null && hasWifiStatePermission()) {
                try {
                    wifiEnabled = wm.isWifiEnabled();
                } catch (Exception ignored) {
                }
                if (wifiEnabled && (anyWifiConnected || activeWifi)) {
                    WifiInfo info = capsWifiInfo;
                    if (info == null) {
                        try {
                            info = wm.getConnectionInfo();
                        } catch (SecurityException ignored) {
                        } catch (Exception ignored) {
                        }
                    }
                    if (info != null) {
                        wifiHasInfo = true;
                        wifiRssi = info.getRssi();
                        if (wifiRssi != -127 && wifiRssi != Integer.MIN_VALUE && wifiRssi < 0) {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                int max = Math.max(1, wm.getMaxSignalLevel());
                                int raw = wm.calculateSignalLevel(wifiRssi);
                                wifiSignalLevel = Math.max(0, Math.min(4, Math.round((raw * 4f) / max)));
                            } else {
                                wifiSignalLevel = Math.max(0, Math.min(4, WifiManager.calculateSignalLevel(wifiRssi, 5)));
                            }
                        }
                        int speed = info.getLinkSpeed();
                        if (speed > 0) wifiLinkSpeedMbps = speed;

                        String rawSsid = info.getSSID();
                        if (rawSsid != null) {
                            String cleaned = rawSsid.trim();
                            if (cleaned.startsWith("\"") && cleaned.endsWith("\"") && cleaned.length() >= 2) {
                                cleaned = cleaned.substring(1, cleaned.length() - 1);
                            }
                            if (!cleaned.isEmpty()
                                    && !"<unknown ssid>".equalsIgnoreCase(cleaned)
                                    && !"0x".equalsIgnoreCase(cleaned)) {
                                wifiSsid = cleaned;
                            }
                        }
                        if (wifiSsid.isEmpty() && (!hasFineLocationPermission() || !isLocationServiceEnabled())) {
                            wifiSsidNeedsPermission = true;
                        }
                    }
                }
            }

            // Cellular / Telephony Manager detailed state
            boolean simReady = false;
            boolean mobileDataEnabled = false;
            boolean mobileDataStateKnown = false;
            String operatorName = "";
            String cellularNetworkType = "No Signal";
            int cellularSignalLevel = cachedCellularSignalLevel; // 0..4, -1 unknown
            boolean phonePermissionMissing = !hasPhoneStatePermission();

            TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
            if (tm != null) {
                try {
                    simReady = tm.getSimState() == TelephonyManager.SIM_STATE_READY;
                } catch (Exception ignored) {
                }
                try {
                    String op = tm.getNetworkOperatorName();
                    if (op != null && !op.trim().isEmpty()) {
                        operatorName = op.trim();
                    }
                } catch (Exception ignored) {
                }

                // Detect real Mobile Data enabled setting (never assume internet works just because enabled!)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && hasPhoneStatePermission()) {
                    try {
                        mobileDataEnabled = tm.isDataEnabled();
                        mobileDataStateKnown = true;
                    } catch (SecurityException ignored) {
                    } catch (Exception ignored) {
                    }
                }
                if (!mobileDataStateKnown) {
                    try {
                        int rawData = Settings.Global.getInt(context.getContentResolver(), "mobile_data", -1);
                        if (rawData >= 0) {
                            mobileDataEnabled = (rawData == 1);
                            mobileDataStateKnown = true;
                        }
                    } catch (Exception ignored) {
                    }
                }

                // Cellular signal strength fallback on API 28+ (getSignalStrength without listener wait)
                if (cellularSignalLevel < 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    try {
                        SignalStrength ss = tm.getSignalStrength();
                        if (ss != null) {
                            cellularSignalLevel = Math.max(0, Math.min(4, ss.getLevel()));
                        }
                    } catch (SecurityException ignored) {
                    } catch (Exception ignored) {
                    }
                }

                // Cellular network generation (2G/3G/4G/LTE/5G)
                if (airplaneMode) {
                    cellularNetworkType = "Airplane";
                } else if (!simReady) {
                    cellularNetworkType = "No SIM";
                } else {
                    int rawType = TelephonyManager.NETWORK_TYPE_UNKNOWN;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                        if (hasPhoneStatePermission()) {
                            try {
                                rawType = tm.getDataNetworkType();
                            } catch (SecurityException ignored) {
                                rawType = TelephonyManager.NETWORK_TYPE_UNKNOWN;
                            } catch (Exception ignored) {
                            }
                        }
                    } else {
                        try {
                            rawType = tm.getNetworkType();
                        } catch (Exception ignored) {
                        }
                    }

                    // Fallback via ConnectivityManager NetworkInfo subtype when available
                    if (rawType == TelephonyManager.NETWORK_TYPE_UNKNOWN && cm != null && hasNetworkStatePermission()) {
                        try {
                            NetworkInfo mobileInfo = cm.getNetworkInfo(ConnectivityManager.TYPE_MOBILE);
                            if (mobileInfo != null && mobileInfo.getSubtype() != TelephonyManager.NETWORK_TYPE_UNKNOWN) {
                                rawType = mobileInfo.getSubtype();
                            }
                        } catch (Exception ignored) {
                        }
                    }

                    cellularNetworkType = mapNetworkTypeLabel(rawType, cachedOverrideNetworkType, anyCellularConnected, cellularSignalLevel);
                }
            }

            boolean cellularAvailable = !airplaneMode && simReady && (cellularSignalLevel > 0 || anyCellularConnected);
            String mobileDataState;
            if (airplaneMode) {
                mobileDataState = "airplane";
            } else if (!simReady) {
                mobileDataState = "no_sim";
            } else if (anyCellularInternetValidated) {
                mobileDataState = "connected";
            } else if (anyCellularConnected) {
                mobileDataState = "connected_no_internet";
            } else if (!mobileDataEnabled && mobileDataStateKnown) {
                mobileDataState = "off";
            } else if (!cellularAvailable && cellularSignalLevel == 0) {
                mobileDataState = "no_signal";
            } else if (mobileDataEnabled) {
                mobileDataState = cellularAvailable ? "enabled_standby" : "no_signal";
            } else {
                mobileDataState = cellularAvailable ? "standby" : "no_signal";
            }

            String wifiStatus;
            if (airplaneMode && !wifiEnabled) {
                wifiStatus = "airplane";
            } else if (!wifiEnabled) {
                wifiStatus = "off";
            } else if (anyWifiInternetValidated) {
                wifiStatus = "connected";
            } else if (anyWifiConnected) {
                wifiStatus = "connected_no_internet";
            } else {
                wifiStatus = "enabled_disconnected";
            }

            String activeTransport = "none";
            if (activeWifi) activeTransport = "wifi";
            else if (activeCellular) activeTransport = "cellular";
            else if (activeEthernet) activeTransport = "ethernet";
            else if (activeBluetoothNet) activeTransport = "bluetooth";

            obj.put("online", activeInternetValidated);
            obj.put("hasInternetCapability", activeHasInternetCap);
            obj.put("internetValidated", activeInternetValidated);
            obj.put("activeTransport", activeTransport);

            // Wi-Fi fields
            obj.put("wifiEnabled", wifiEnabled);
            obj.put("wifiConnected", anyWifiConnected);
            obj.put("wifiInternetValidated", anyWifiInternetValidated);
            obj.put("wifiStatus", wifiStatus);
            obj.put("wifiSsid", wifiSsid);
            obj.put("wifiSsidNeedsPermission", wifiSsidNeedsPermission);
            obj.put("wifiHasInfo", wifiHasInfo);
            if (wifiRssi != Integer.MIN_VALUE && wifiRssi != -127 && wifiRssi < 0) {
                obj.put("wifiRssiDbm", wifiRssi);
            }
            if (wifiSignalLevel >= 0) {
                obj.put("wifiSignalLevel", wifiSignalLevel);
            }
            if (wifiLinkSpeedMbps > 0) {
                obj.put("wifiLinkSpeedMbps", wifiLinkSpeedMbps);
            }

            // Cellular fields
            obj.put("simReady", simReady);
            obj.put("mobileDataEnabled", mobileDataEnabled);
            obj.put("mobileDataStateKnown", mobileDataStateKnown);
            obj.put("mobileDataState", mobileDataState);
            obj.put("cellularAvailable", cellularAvailable);
            obj.put("cellularConnected", anyCellularConnected);
            obj.put("cellularInternetValidated", anyCellularInternetValidated);
            obj.put("cellularNetworkType", cellularNetworkType);
            obj.put("cellularSignalLevel", cellularSignalLevel);
            obj.put("operatorName", operatorName);
            obj.put("phonePermissionMissing", phonePermissionMissing);

            if (downstreamKbps > 0) obj.put("downstreamKbps", downstreamKbps);
            if (upstreamKbps > 0) obj.put("upstreamKbps", upstreamKbps);

            // Bluetooth detailed state
            fillBluetoothState(obj);

            // Battery & PowerManager detailed state
            fillBatteryAndMemoryState(obj);

            // Permission state snapshot
            JSONObject perms = getPermissionsJson();
            obj.put("permissions", perms);
            obj.put("permissionsSig",
                    perms.optBoolean("fineLocation") + ":"
                            + perms.optBoolean("phoneState") + ":"
                            + perms.optBoolean("bluetoothConnect") + ":"
                            + perms.optBoolean("locationServiceEnabled")
            );
        } catch (Exception ignored) {
        }
        return obj;
    }

    private String mapNetworkTypeLabel(int rawType, int overrideType, boolean anyCellularConnected, int signalLevel) {
        // TelephonyDisplayInfo override for NSA/Advanced 5G on API 30+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (overrideType == TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_NSA
                    || overrideType == TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_ADVANCED) {
                return "5G";
            }
            if (overrideType == TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_LTE_CA
                    || overrideType == TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_LTE_ADVANCED_PRO) {
                return "LTE+";
            }
        }
        switch (rawType) {
            case NETWORK_TYPE_NR_COMPAT:
                return "5G";
            case TelephonyManager.NETWORK_TYPE_LTE:
            case NETWORK_TYPE_LTE_CA_COMPAT:
                return "LTE";
            case TelephonyManager.NETWORK_TYPE_IWLAN:
                return "4G";
            case TelephonyManager.NETWORK_TYPE_UMTS:
            case TelephonyManager.NETWORK_TYPE_EVDO_0:
            case TelephonyManager.NETWORK_TYPE_EVDO_A:
            case TelephonyManager.NETWORK_TYPE_HSDPA:
            case TelephonyManager.NETWORK_TYPE_HSUPA:
            case TelephonyManager.NETWORK_TYPE_HSPA:
            case TelephonyManager.NETWORK_TYPE_EVDO_B:
            case TelephonyManager.NETWORK_TYPE_EHRPD:
            case TelephonyManager.NETWORK_TYPE_HSPAP:
            case TelephonyManager.NETWORK_TYPE_TD_SCDMA:
                return "3G";
            case TelephonyManager.NETWORK_TYPE_GPRS:
            case TelephonyManager.NETWORK_TYPE_EDGE:
            case TelephonyManager.NETWORK_TYPE_CDMA:
            case TelephonyManager.NETWORK_TYPE_1xRTT:
            case TelephonyManager.NETWORK_TYPE_IDEN:
            case TelephonyManager.NETWORK_TYPE_GSM:
                return "2G";
            default:
                if (signalLevel == 0 && !anyCellularConnected) return "No Signal";
                if (anyCellularConnected) return "Seluler";
                return signalLevel > 0 ? "Tersedia" : "No Signal";
        }
    }

    @SuppressLint("MissingPermission")
    private void fillBluetoothState(JSONObject obj) {
        try {
            BluetoothManager bm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
            if (adapter == null) {
                obj.put("bluetoothSupported", false);
                obj.put("bluetoothEnabled", false);
                obj.put("bluetoothConnected", false);
                obj.put("bluetoothConnectedCount", 0);
                obj.put("bluetoothNeedsPermission", false);
                return;
            }
            obj.put("bluetoothSupported", true);

            boolean btEnabled = false;
            boolean needsPerm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !hasBluetoothConnectPermission();
            try {
                btEnabled = adapter.isEnabled();
            } catch (SecurityException ignored) {
                needsPerm = true;
            }
            obj.put("bluetoothEnabled", btEnabled);
            obj.put("bluetoothNeedsPermission", needsPerm);

            boolean btConnected = false;
            int connectedCount = 0;

            if (btEnabled && hasBluetoothConnectPermission()) {
                try {
                    int a2dpState = adapter.getProfileConnectionState(BluetoothProfile.A2DP);
                    int headsetState = adapter.getProfileConnectionState(BluetoothProfile.HEADSET);
                    if (a2dpState == BluetoothProfile.STATE_CONNECTED
                            || headsetState == BluetoothProfile.STATE_CONNECTED) {
                        btConnected = true;
                    }
                    if (bm != null) {
                        Set<String> activeAddrs = new HashSet<>(connectedBtAddresses);
                        List<BluetoothDevice> gattDevices = bm.getConnectedDevices(BluetoothProfile.GATT);
                        if (gattDevices != null) {
                            for (BluetoothDevice d : gattDevices) {
                                if (d != null && d.getAddress() != null) {
                                    activeAddrs.add(d.getAddress());
                                }
                            }
                        }
                        connectedCount = activeAddrs.size();
                        if (connectedCount > 0) btConnected = true;
                    } else {
                        connectedCount = Math.max(connectedBtAddresses.size(), lastBtAclCount);
                    }
                    if (btConnected && connectedCount == 0) connectedCount = 1;
                } catch (SecurityException ignored) {
                    needsPerm = true;
                    obj.put("bluetoothNeedsPermission", true);
                } catch (Exception ignored) {
                }
            } else if (btEnabled && lastBtAclCount > 0) {
                btConnected = true;
                connectedCount = lastBtAclCount;
            }

            obj.put("bluetoothConnected", btEnabled && btConnected);
            obj.put("bluetoothConnectedCount", btEnabled ? connectedCount : 0);
        } catch (Exception ignored) {
        }
    }

    private void fillBatteryAndMemoryState(JSONObject obj) {
        try {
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
                else if (plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS) pluggedType = "wireless";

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

                obj.put("batterySupported", percent >= 0);
                obj.put("batteryLevel", Math.max(0, Math.min(100, percent)));
                obj.put("charging", isCharging);
                obj.put("full", isFull);
                obj.put("pluggedType", pluggedType);
                obj.put("fastCharging", fastCharging);
                obj.put("currentMa", Math.round(currentMa));
                if (tempC >= 0) obj.put("temperatureC", Math.round(tempC * 10.0) / 10.0);
                obj.put("overheating", overheating);
            } else {
                obj.put("batterySupported", false);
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
        } catch (Exception ignored) {
        }
    }

    private boolean readAirplaneMode() {
        try {
            ContentResolver cr = context.getContentResolver();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1) {
                return Settings.Global.getInt(cr, Settings.Global.AIRPLANE_MODE_ON, 0) != 0;
            }
            @SuppressWarnings("deprecation")
            int val = Settings.System.getInt(cr, Settings.System.AIRPLANE_MODE_ON, 0);
            return val != 0;
        } catch (Exception e) {
            return false;
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static class Api31NetworkHelper {
        static ConnectivityManager.NetworkCallback createCallback(ArtDeskSystemStatusMonitor monitor) {
            return new ConnectivityManager.NetworkCallback(ConnectivityManager.NetworkCallback.FLAG_INCLUDE_LOCATION_INFO) {
                @Override
                public void onAvailable(@NonNull Network network) {
                    monitor.scheduleEmit(true);
                }

                @Override
                public void onLost(@NonNull Network network) {
                    monitor.scheduleEmit(true);
                }

                @Override
                public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                    monitor.handleNetworkCapabilities(caps);
                    monitor.scheduleEmit(false);
                }
            };
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static class Api31TelephonyHelper {
        private static class CallbackImpl extends TelephonyCallback
                implements TelephonyCallback.SignalStrengthsListener,
                TelephonyCallback.DataConnectionStateListener,
                TelephonyCallback.DisplayInfoListener {
            private final ArtDeskSystemStatusMonitor monitor;

            CallbackImpl(ArtDeskSystemStatusMonitor monitor) {
                this.monitor = monitor;
            }

            @Override
            public void onSignalStrengthsChanged(@NonNull SignalStrength signalStrength) {
                monitor.updateSignalStrength(signalStrength);
            }

            @Override
            public void onDataConnectionStateChanged(int state, int networkType) {
                monitor.scheduleEmit(true);
            }

            @Override
            public void onDisplayInfoChanged(@NonNull TelephonyDisplayInfo displayInfo) {
                monitor.updateOverrideNetworkType(displayInfo.getOverrideNetworkType());
            }
        }

        static Object register(Context ctx, TelephonyManager tm, ArtDeskSystemStatusMonitor monitor) {
            CallbackImpl cb = new CallbackImpl(monitor);
            tm.registerTelephonyCallback(ctx.getMainExecutor(), cb);
            return cb;
        }

        static void unregister(TelephonyManager tm, Object callbackObj) {
            if (callbackObj instanceof TelephonyCallback) {
                try {
                    tm.unregisterTelephonyCallback((TelephonyCallback) callbackObj);
                } catch (Exception ignored) {
                }
            }
        }
    }
}
