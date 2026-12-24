/**
 * Android / Browser hardware & system bridge adapter.
 * When wrapped in an Android WebView/Capacitor APK exposing `window.ArtDeskBridge`,
 * calls delegate to real Android APIs (PackageManager, SAF, System Settings).
 * In browser preview mode, it uses real Web APIs where supported and falls back
 * honestly without fabricating hardware switches.
 */

export interface AndroidPackageInfo {
  name: string;
  packageName: string;
  iconDataUrl?: string;
  versionName?: string;
  versionCode?: number;
  isSystemApp?: boolean;
  category?: string;
  installedAt?: number;
  updatedAt?: number;
  launchable?: boolean;
}

export interface AndroidPackageChangeEvent {
  action: 'added' | 'removed' | 'updated' | 'changed';
  packageName: string;
  timestamp: number;
}

export type AndroidSettingsPanel =
  | 'internet'
  | 'wifi'
  | 'mobile_data'
  | 'bluetooth'
  | 'airplane'
  | 'display'
  | 'sound'
  | 'battery'
  | 'battery_saver'
  | 'location'
  | 'storage'
  | 'apps'
  | 'write_settings';

export interface NativeAndroidBridge {
  isNativeAndroid?: boolean;
  openAndroidSettings?: (panel: AndroidSettingsPanel) => void;
  launchPackage?: (packageName: string) => boolean;
  launchPackageFreeform?: (packageName: string) => boolean;
  launchPackagePopup?: (
    packageName: string,
    boundsJson?: string
  ) => boolean;
  launchPackageSplitScreen?: (packageName: string) => boolean;
  openAppInfo?: (packageName: string) => boolean;
  uninstallPackage?: (packageName: string) => boolean;
  isPackageInstalled?: (packageName: string) => boolean;
  supportsAndroidFreeform?: () => boolean;
  supportsAndroidSplitScreen?: () => boolean;
  getAndroidLaunchCapabilities?: () =>
    | { freeform?: boolean; splitScreen?: boolean; nativeFullscreen?: boolean; androidApiLevel?: number }
    | string;
  updateNativeAppWindowBounds?: (
    windowId: string,
    bounds: { x: number; y: number; width: number; height: number; visible: boolean }
  ) => boolean;
  focusNativeAppWindow?: (windowId: string) => boolean;
  closeNativeAppWindow?: (windowId: string) => boolean;
  getInstalledPackages?: () => AndroidPackageInfo[] | string;
  getInstalledPackagesJson?: (includeSystem: boolean) => string;
  getAndroidVersion?: () => string;
  getDeviceRamMb?: () => number;
  lockOrientation?: (orientation: 'landscape' | 'portrait' | 'auto') => void;
  openWebViewUrl?: (url: string) => boolean;
  openFloatingWebView?: (url: string, optionsJson?: string | Record<string, unknown>) => boolean;
  setWebViewBounds?: (windowId: string, boundsJson: string | Record<string, unknown>) => boolean;
  focusFloatingWebView?: (windowId: string) => boolean;
  hideAllFloatingWebViews?: () => boolean;
  closeFloatingWebView?: (windowId: string) => boolean;
  webViewGoBack?: (windowId: string) => boolean;
  webViewGoForward?: (windowId: string) => boolean;
  webViewReload?: (windowId: string) => boolean;
  webViewStop?: (windowId: string) => boolean;
  webViewNavigate?: (windowId: string, url: string) => boolean;
  webViewSetDesktopMode?: (windowId: string, desktopMode: boolean) => boolean;
  webViewSetDesktopConfig?: (windowId: string, configJson: string) => boolean;
  webViewSetZoom?: (windowId: string, zoomPercent: number) => boolean;
  webViewFindInPage?: (windowId: string, query: string, forward: boolean) => boolean;
  webViewClearFind?: (windowId: string) => boolean;
  webViewGetState?: (windowId: string) => string;
  webViewEnterPip?: () => boolean;
  shareUrl?: (url: string, title?: string) => boolean;
  clearWebViewData?: () => boolean;
  flushWebViewCookies?: () => boolean;
  getWebViewCookieStatusJson?: (url: string) => string;
  clearSiteCookies?: (url: string) => boolean;
  supportsEmbeddedWebView?: () => boolean;
  openBrowserUrl?: (url: string) => boolean;
  openExternalUrl?: (url: string) => boolean;
  setSystemVolume?: (percent: number, muted: boolean) => boolean;
  getSystemVolume?: () => { volume: number; muted: boolean } | string | null;
  setSystemBrightness?: (percent: number) => boolean;
  getSystemBrightness?: () => number | null;
  hasWriteSettingsPermission?: () => boolean;
  requestWriteSettingsPermission?: () => void;
  supportsNativeStorage?: () => boolean;
  hasStoragePermission?: () => boolean;
  requestStoragePermission?: () => boolean;
  getStorageInfo?: () => string;
  listAndroidDirectory?: (path: string, showHidden: boolean) => string;
  searchAndroidFiles?: (query: string, showHidden: boolean) => string;
  createAndroidFolder?: (parentPath: string, name: string) => boolean;
  renameAndroidFile?: (path: string, newName: string) => boolean;
  deleteAndroidFile?: (path: string) => boolean;
  openAndroidFile?: (path: string) => boolean;
  shareAndroidFile?: (path: string) => boolean;
  setImmersiveFullscreen?: (enabled: boolean) => boolean;
  getSystemStatusJson?: () => string;
  getSystemPermissionsJson?: () => string;
  requestSystemPermissions?: () => boolean;
  getBatteryDetailsJson?: () => string;
  getNetworkDetailsJson?: () => string;
}

export interface NativeWebViewEvent {
  windowId: string;
  type:
    | 'pageStarted'
    | 'pageFinished'
    | 'progress'
    | 'title'
    | 'historyUpdated'
    | 'error'
    | 'httpError'
    | 'fullscreen'
    | 'findResult'
    | 'downloadStarted'
    | 'downloadError';
  url?: string;
  title?: string;
  progress?: number;
  canGoBack?: boolean;
  canGoForward?: boolean;
  desktopMode?: boolean;
  code?: number;
  description?: string;
  kind?: 'network' | 'http' | 'ssl';
  fullscreen?: boolean;
  active?: number;
  total?: number;
  done?: boolean;
  downloadId?: number;
  fileName?: string;
  mimeType?: string;
  size?: number;
}

declare global {
  interface Window {
    ArtDeskBridge?: NativeAndroidBridge;
    __artdeskWebViewEvent?: (event: NativeWebViewEvent) => void;
    __artdeskStoragePermissionChanged?: (granted: boolean) => void;
  }
}

const webViewListeners = new Set<(event: NativeWebViewEvent) => void>();

export function subscribeNativeWebViewEvents(
  listener: (event: NativeWebViewEvent) => void
): () => void {
  if (typeof window !== 'undefined' && !window.__artdeskWebViewEvent) {
    window.__artdeskWebViewEvent = (event: NativeWebViewEvent) => {
      if (!event || !event.windowId) return;
      webViewListeners.forEach((fn) => {
        try {
          fn(event);
        } catch {
          // Isolate listener errors
        }
      });
    };
  }
  webViewListeners.add(listener);
  return () => {
    webViewListeners.delete(listener);
  };
}

export interface BatteryStatus {
  level: number; // 0-100
  charging: boolean;
  supported: boolean;
}

export interface DeviceMemoryInfo {
  ramGb: number;
  maxWindows: number;
  isLowRam: boolean;
  source: 'bridge' | 'browser' | 'default';
}

export function getDeviceMemoryInfo(): DeviceMemoryInfo {
  if (typeof window !== 'undefined' && window.ArtDeskBridge?.getDeviceRamMb) {
    const mb = window.ArtDeskBridge.getDeviceRamMb();
    const gb = Math.max(1, Math.round((mb / 1024) * 10) / 10);
    return {
      ramGb: gb,
      maxWindows: gb <= 2 ? 5 : gb <= 3 ? 8 : gb <= 4 ? 12 : 16,
      isLowRam: gb <= 3,
      source: 'bridge',
    };
  }
  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { deviceMemory?: number };
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0) {
      const gb = nav.deviceMemory;
      return {
        ramGb: gb,
        maxWindows: gb <= 2 ? 5 : gb <= 3 ? 8 : gb <= 4 ? 12 : 16,
        isLowRam: gb <= 3,
        source: 'browser',
      };
    }
  }
  return { ramGb: 4, maxWindows: 12, isLowRam: false, source: 'default' };
}

export function supportsAndroidFreeform(): boolean {
  if (typeof window !== 'undefined' && window.ArtDeskBridge?.supportsAndroidFreeform) {
    return Boolean(window.ArtDeskBridge.supportsAndroidFreeform());
  }
  return false;
}

export function supportsAndroidSplitScreen(): boolean {
  if (typeof window !== 'undefined' && window.ArtDeskBridge?.supportsAndroidSplitScreen) {
    return Boolean(window.ArtDeskBridge.supportsAndroidSplitScreen());
  }
  return false;
}

export interface AndroidLaunchCapabilities {
  nativeAndroid: boolean;
  freeform: boolean;
  splitScreen: boolean;
  nativeFullscreen: boolean;
  androidApiLevel: number | null;
}

export function getAndroidLaunchCapabilities(): AndroidLaunchCapabilities {
  const native = isNativeAndroid();
  const bridge = typeof window !== 'undefined' ? window.ArtDeskBridge : undefined;
  if (native && bridge?.getAndroidLaunchCapabilities) {
    try {
      const raw = bridge.getAndroidLaunchCapabilities();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === 'object') {
        return {
          nativeAndroid: true,
          freeform: Boolean(parsed.freeform),
          splitScreen: Boolean(parsed.splitScreen),
          nativeFullscreen: parsed.nativeFullscreen !== false,
          androidApiLevel:
            typeof parsed.androidApiLevel === 'number' ? parsed.androidApiLevel : null,
        };
      }
    } catch {
      // Fall through to individual capability probes
    }
  }
  return {
    nativeAndroid: native,
    freeform: native && supportsAndroidFreeform(),
    splitScreen: native && supportsAndroidSplitScreen(),
    nativeFullscreen: native && Boolean(bridge?.launchPackage),
    androidApiLevel: null,
  };
}

export type AndroidLaunchResult =
  | 'freeform'
  | 'split-screen'
  | 'native-fullscreen'
  | 'unavailable'
  | 'failed';

const PACKAGE_NAME_RE = /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/;

export function isValidAndroidPackageName(packageName: string): boolean {
  return Boolean(packageName && packageName.length <= 200 && PACKAGE_NAME_RE.test(packageName));
}

export function launchAndroidPackageBestMode(
  packageName: string,
  preferredMode: 'freeform' | 'split-screen' | 'fullscreen',
  bounds?: { x: number; y: number; width: number; height: number; windowId?: string }
): AndroidLaunchResult {
  if (!isValidAndroidPackageName(packageName)) return 'failed';
  const bridge = typeof window !== 'undefined' ? window.ArtDeskBridge : undefined;
  if (!isNativeAndroid() || !bridge) return 'unavailable';

  if (preferredMode === 'freeform') {
    try {
      if (bounds && bridge.launchPackagePopup?.(packageName, JSON.stringify(bounds))) {
        return 'freeform';
      }
      if (bridge.launchPackageFreeform?.(packageName)) return 'freeform';
    } catch {
      return 'failed';
    }
    return 'failed';
  }

  if (preferredMode === 'split-screen') {
    try {
      if (bridge.launchPackageSplitScreen?.(packageName)) return 'split-screen';
    } catch {
      return 'failed';
    }
    return 'failed';
  }

  try {
    if (bridge.launchPackage?.(packageName)) return 'native-fullscreen';
  } catch {
    return 'failed';
  }
  return 'failed';
}

export function openAndroidAppInfo(packageName: string): boolean {
  if (!isValidAndroidPackageName(packageName)) return false;
  if (typeof window === 'undefined' || !isNativeAndroid() || !window.ArtDeskBridge?.openAppInfo) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.openAppInfo(packageName));
  } catch {
    return false;
  }
}

export function uninstallAndroidPackage(packageName: string): boolean {
  if (!isValidAndroidPackageName(packageName)) return false;
  if (typeof window === 'undefined' || !isNativeAndroid() || !window.ArtDeskBridge?.uninstallPackage) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.uninstallPackage(packageName));
  } catch {
    return false;
  }
}

export function subscribeAndroidPackageChanges(
  listener: (event: AndroidPackageChangeEvent | null) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<Partial<AndroidPackageChangeEvent> | undefined>;
    const d = custom?.detail;
    if (
      d &&
      typeof d.packageName === 'string' &&
      (d.action === 'added' || d.action === 'removed' || d.action === 'updated' || d.action === 'changed')
    ) {
      listener({
        action: d.action,
        packageName: d.packageName,
        timestamp: typeof d.timestamp === 'number' ? d.timestamp : Date.now(),
      });
      return;
    }
    listener(null);
  };
  window.addEventListener('artdesk:packages-changed', handler);
  return () => window.removeEventListener('artdesk:packages-changed', handler);
}

export function isNativeAndroid(): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge) return false;
  const flag = window.ArtDeskBridge.isNativeAndroid as unknown;
  if (typeof flag === 'function') {
    try {
      return Boolean((flag as () => boolean)());
    } catch {
      return false;
    }
  }
  return Boolean(flag);
}

export interface SystemPermissionsStatus {
  networkState: boolean;
  wifiState: boolean;
  changeWifiState: boolean;
  fineLocation: boolean;
  coarseLocation: boolean;
  phoneState: boolean;
  bluetoothConnect: boolean;
  locationServiceEnabled: boolean;
  androidApiLevel: number;
  missingRuntime: string[];
}

export type WifiConnectionStatus =
  | 'off'
  | 'airplane'
  | 'enabled_disconnected'
  | 'connected_no_internet'
  | 'connected'
  | 'unknown';

export type MobileDataConnectionStatus =
  | 'off'
  | 'airplane'
  | 'no_sim'
  | 'no_signal'
  | 'standby'
  | 'enabled_standby'
  | 'connected_no_internet'
  | 'connected'
  | 'unknown';

export interface SystemDeviceStatus {
  source: 'android-native' | 'web-preview';
  timestamp: number;
  androidApiLevel: number | null;
  online: boolean;
  hasInternetCapability: boolean;
  internetValidated: boolean;
  activeTransport: 'wifi' | 'cellular' | 'ethernet' | 'bluetooth' | 'none' | 'unknown';
  airplaneMode: boolean;
  wifiEnabled: boolean | null;
  wifiConnected: boolean | null;
  wifiInternetValidated: boolean | null;
  wifiStatus: WifiConnectionStatus;
  wifiSsid: string;
  wifiSsidNeedsPermission: boolean;
  wifiRssiDbm: number | null;
  wifiSignalLevel: number | null; // 0..4
  wifiLinkSpeedMbps: number | null;
  simReady: boolean | null;
  mobileDataEnabled: boolean | null;
  mobileDataStateKnown: boolean;
  mobileDataState: MobileDataConnectionStatus;
  cellularAvailable: boolean | null;
  cellularConnected: boolean | null;
  cellularInternetValidated: boolean | null;
  cellularNetworkType: string; // 2G, 3G, 4G, LTE, LTE+, 5G, No Signal, No SIM, Airplane, Unknown
  cellularSignalLevel: number | null; // 0..4
  operatorName: string;
  phonePermissionMissing: boolean;
  downstreamKbps: number | null;
  upstreamKbps: number | null;
  bluetoothSupported: boolean | null;
  bluetoothEnabled: boolean | null;
  bluetoothConnected: boolean | null;
  bluetoothConnectedCount: number;
  bluetoothNeedsPermission: boolean;
  batterySupported: boolean;
  batteryLevel: number | null;
  charging: boolean;
  full: boolean;
  pluggedType: 'ac' | 'usb' | 'wireless' | 'none';
  fastCharging: boolean;
  temperatureC: number | null;
  overheating: boolean;
  batterySaver: boolean | null;
  ramUsedPercent: number | null;
  lowMemory: boolean;
  permissions: SystemPermissionsStatus | null;
}

export function createDefaultSystemDeviceStatus(): SystemDeviceStatus {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : false;
  return {
    source: isNativeAndroid() ? 'android-native' : 'web-preview',
    timestamp: Date.now(),
    androidApiLevel: null,
    online: isOnline,
    hasInternetCapability: isOnline,
    internetValidated: isOnline,
    activeTransport: 'unknown',
    airplaneMode: false,
    wifiEnabled: null,
    wifiConnected: null,
    wifiInternetValidated: null,
    wifiStatus: 'unknown',
    wifiSsid: '',
    wifiSsidNeedsPermission: false,
    wifiRssiDbm: null,
    wifiSignalLevel: null,
    wifiLinkSpeedMbps: null,
    simReady: null,
    mobileDataEnabled: null,
    mobileDataStateKnown: false,
    mobileDataState: 'unknown',
    cellularAvailable: null,
    cellularConnected: null,
    cellularInternetValidated: null,
    cellularNetworkType: 'Unknown',
    cellularSignalLevel: null,
    operatorName: '',
    phonePermissionMissing: false,
    downstreamKbps: null,
    upstreamKbps: null,
    bluetoothSupported: null,
    bluetoothEnabled: null,
    bluetoothConnected: null,
    bluetoothConnectedCount: 0,
    bluetoothNeedsPermission: false,
    batterySupported: false,
    batteryLevel: null,
    charging: false,
    full: false,
    pluggedType: 'none',
    fastCharging: false,
    temperatureC: null,
    overheating: false,
    batterySaver: null,
    ramUsedPercent: null,
    lowMemory: false,
    permissions: null,
  };
}

function normalizeSystemStatusPayload(raw: Record<string, unknown>): SystemDeviceStatus {
  const base = createDefaultSystemDeviceStatus();
  const wifiStatusRaw = String(raw.wifiStatus ?? 'unknown');
  const wifiStatus: WifiConnectionStatus =
    wifiStatusRaw === 'off' ||
    wifiStatusRaw === 'airplane' ||
    wifiStatusRaw === 'enabled_disconnected' ||
    wifiStatusRaw === 'connected_no_internet' ||
    wifiStatusRaw === 'connected'
      ? wifiStatusRaw
      : 'unknown';

  const mobileRaw = String(raw.mobileDataState ?? 'unknown');
  const mobileDataState: MobileDataConnectionStatus =
    mobileRaw === 'off' ||
    mobileRaw === 'airplane' ||
    mobileRaw === 'no_sim' ||
    mobileRaw === 'no_signal' ||
    mobileRaw === 'standby' ||
    mobileRaw === 'enabled_standby' ||
    mobileRaw === 'connected_no_internet' ||
    mobileRaw === 'connected'
      ? mobileRaw
      : 'unknown';

  const transportRaw = String(raw.activeTransport ?? 'unknown');
  const activeTransport: SystemDeviceStatus['activeTransport'] =
    transportRaw === 'wifi' ||
    transportRaw === 'cellular' ||
    transportRaw === 'ethernet' ||
    transportRaw === 'bluetooth' ||
    transportRaw === 'none'
      ? transportRaw
      : 'unknown';

  const permsRaw = raw.permissions && typeof raw.permissions === 'object'
    ? (raw.permissions as Record<string, unknown>)
    : null;
  const permissions: SystemPermissionsStatus | null = permsRaw
    ? {
        networkState: Boolean(permsRaw.networkState),
        wifiState: Boolean(permsRaw.wifiState),
        changeWifiState: Boolean(permsRaw.changeWifiState),
        fineLocation: Boolean(permsRaw.fineLocation),
        coarseLocation: Boolean(permsRaw.coarseLocation),
        phoneState: Boolean(permsRaw.phoneState),
        bluetoothConnect: Boolean(permsRaw.bluetoothConnect),
        locationServiceEnabled: Boolean(permsRaw.locationServiceEnabled),
        androidApiLevel: typeof permsRaw.androidApiLevel === 'number' ? permsRaw.androidApiLevel : 0,
        missingRuntime: Array.isArray(permsRaw.missingRuntime)
          ? permsRaw.missingRuntime.filter((x): x is string => typeof x === 'string')
          : [],
      }
    : null;

  const batterySupported = Boolean(raw.batterySupported);
  const rawLevel = typeof raw.batteryLevel === 'number' && raw.batteryLevel >= 0
    ? Math.max(0, Math.min(100, Math.round(raw.batteryLevel)))
    : null;

  return {
    ...base,
    source: 'android-native',
    timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Date.now(),
    androidApiLevel: typeof raw.androidApiLevel === 'number' ? raw.androidApiLevel : null,
    online: Boolean(raw.internetValidated ?? raw.online),
    hasInternetCapability: Boolean(raw.hasInternetCapability ?? raw.online),
    internetValidated: Boolean(raw.internetValidated ?? raw.online),
    activeTransport,
    airplaneMode: Boolean(raw.airplaneMode),
    wifiEnabled: typeof raw.wifiEnabled === 'boolean' ? raw.wifiEnabled : null,
    wifiConnected: typeof raw.wifiConnected === 'boolean' ? raw.wifiConnected : null,
    wifiInternetValidated:
      typeof raw.wifiInternetValidated === 'boolean' ? raw.wifiInternetValidated : null,
    wifiStatus,
    wifiSsid: typeof raw.wifiSsid === 'string' ? raw.wifiSsid : '',
    wifiSsidNeedsPermission: Boolean(raw.wifiSsidNeedsPermission),
    wifiRssiDbm: typeof raw.wifiRssiDbm === 'number' ? raw.wifiRssiDbm : null,
    wifiSignalLevel:
      typeof raw.wifiSignalLevel === 'number' && raw.wifiSignalLevel >= 0
        ? Math.max(0, Math.min(4, Math.round(raw.wifiSignalLevel)))
        : null,
    wifiLinkSpeedMbps: typeof raw.wifiLinkSpeedMbps === 'number' ? raw.wifiLinkSpeedMbps : null,
    simReady: typeof raw.simReady === 'boolean' ? raw.simReady : null,
    mobileDataEnabled: typeof raw.mobileDataEnabled === 'boolean' ? raw.mobileDataEnabled : null,
    mobileDataStateKnown: Boolean(raw.mobileDataStateKnown),
    mobileDataState,
    cellularAvailable: typeof raw.cellularAvailable === 'boolean' ? raw.cellularAvailable : null,
    cellularConnected: typeof raw.cellularConnected === 'boolean' ? raw.cellularConnected : null,
    cellularInternetValidated:
      typeof raw.cellularInternetValidated === 'boolean' ? raw.cellularInternetValidated : null,
    cellularNetworkType:
      typeof raw.cellularNetworkType === 'string' && raw.cellularNetworkType.trim()
        ? raw.cellularNetworkType.trim()
        : 'Unknown',
    cellularSignalLevel:
      typeof raw.cellularSignalLevel === 'number' && raw.cellularSignalLevel >= 0
        ? Math.max(0, Math.min(4, Math.round(raw.cellularSignalLevel)))
        : null,
    operatorName: typeof raw.operatorName === 'string' ? raw.operatorName : '',
    phonePermissionMissing: Boolean(raw.phonePermissionMissing),
    downstreamKbps: typeof raw.downstreamKbps === 'number' && raw.downstreamKbps > 0 ? raw.downstreamKbps : null,
    upstreamKbps: typeof raw.upstreamKbps === 'number' && raw.upstreamKbps > 0 ? raw.upstreamKbps : null,
    bluetoothSupported: typeof raw.bluetoothSupported === 'boolean' ? raw.bluetoothSupported : null,
    bluetoothEnabled: typeof raw.bluetoothEnabled === 'boolean' ? raw.bluetoothEnabled : null,
    bluetoothConnected: typeof raw.bluetoothConnected === 'boolean' ? raw.bluetoothConnected : null,
    bluetoothConnectedCount:
      typeof raw.bluetoothConnectedCount === 'number' && raw.bluetoothConnectedCount >= 0
        ? Math.round(raw.bluetoothConnectedCount)
        : 0,
    bluetoothNeedsPermission: Boolean(raw.bluetoothNeedsPermission),
    batterySupported: batterySupported && rawLevel !== null,
    batteryLevel: rawLevel,
    charging: Boolean(raw.charging),
    full: Boolean(raw.full),
    pluggedType:
      raw.pluggedType === 'ac' || raw.pluggedType === 'usb' || raw.pluggedType === 'wireless'
        ? raw.pluggedType
        : 'none',
    fastCharging: Boolean(raw.fastCharging),
    temperatureC: typeof raw.temperatureC === 'number' && Number.isFinite(raw.temperatureC) ? raw.temperatureC : null,
    overheating: Boolean(raw.overheating),
    batterySaver: typeof raw.batterySaver === 'boolean' ? raw.batterySaver : null,
    ramUsedPercent:
      typeof raw.ramUsedPercent === 'number' && Number.isFinite(raw.ramUsedPercent)
        ? Math.max(0, Math.min(100, Math.round(raw.ramUsedPercent)))
        : null,
    lowMemory: Boolean(raw.lowMemory),
    permissions,
  };
}

export function readSystemDeviceStatusSync(): SystemDeviceStatus {
  const bridge = typeof window !== 'undefined' ? window.ArtDeskBridge : undefined;
  if (bridge?.getSystemStatusJson) {
    try {
      const parsed = JSON.parse(bridge.getSystemStatusJson()) as Record<string, unknown>;
      if (parsed && parsed.supported) {
        return normalizeSystemStatusPayload(parsed);
      }
    } catch {
      // Fallback below
    }
  }
  return createDefaultSystemDeviceStatus();
}

export function readNativeSystemPermissions(): SystemPermissionsStatus | null {
  const bridge = typeof window !== 'undefined' ? window.ArtDeskBridge : undefined;
  if (!bridge?.getSystemPermissionsJson) return null;
  try {
    const raw = JSON.parse(bridge.getSystemPermissionsJson()) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return null;
    return {
      networkState: Boolean(raw.networkState),
      wifiState: Boolean(raw.wifiState),
      changeWifiState: Boolean(raw.changeWifiState),
      fineLocation: Boolean(raw.fineLocation),
      coarseLocation: Boolean(raw.coarseLocation),
      phoneState: Boolean(raw.phoneState),
      bluetoothConnect: Boolean(raw.bluetoothConnect),
      locationServiceEnabled: Boolean(raw.locationServiceEnabled),
      androidApiLevel: typeof raw.androidApiLevel === 'number' ? raw.androidApiLevel : 0,
      missingRuntime: Array.isArray(raw.missingRuntime)
        ? raw.missingRuntime.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

export function requestAndroidSystemPermissions(): boolean {
  const bridge = typeof window !== 'undefined' ? window.ArtDeskBridge : undefined;
  if (!bridge?.requestSystemPermissions) return false;
  try {
    return Boolean(bridge.requestSystemPermissions());
  } catch {
    return false;
  }
}

export function subscribeSystemDeviceStatus(
  listener: (status: SystemDeviceStatus) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const onNativeEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
    if (detail && typeof detail === 'object' && detail.supported) {
      listener(normalizeSystemStatusPayload(detail));
      return;
    }
    listener(readSystemDeviceStatusSync());
  };

  window.addEventListener('artdesk:system-status', onNativeEvent);

  const onWebConnectivity = () => {
    if (isNativeAndroid()) {
      listener(readSystemDeviceStatusSync());
      return;
    }
    const base = createDefaultSystemDeviceStatus();
    const nav = navigator as Navigator & {
      connection?: {
        type?: string;
        effectiveType?: string;
        downlink?: number;
      };
    };
    const conn = nav.connection;
    if (conn) {
      if (typeof conn.downlink === 'number' && conn.downlink > 0) {
        base.downstreamKbps = Math.round(conn.downlink * 1000);
      }
      if (conn.type === 'wifi') {
        base.activeTransport = base.online ? 'wifi' : 'none';
        base.wifiConnected = base.online;
        base.wifiInternetValidated = base.online;
        base.wifiStatus = base.online ? 'connected' : 'off';
      } else if (conn.type === 'cellular') {
        base.activeTransport = base.online ? 'cellular' : 'none';
        base.cellularConnected = base.online;
        base.cellularInternetValidated = base.online;
        base.mobileDataState = base.online ? 'connected' : 'no_signal';
        if (conn.effectiveType) {
          const eff = conn.effectiveType.toUpperCase();
          base.cellularNetworkType = eff === '4G' ? 'LTE' : eff;
        }
      }
    }
    listener(base);
  };

  window.addEventListener('online', onWebConnectivity);
  window.addEventListener('offline', onWebConnectivity);

  const nav = navigator as Navigator & {
    connection?: {
      addEventListener?: (name: string, fn: () => void) => void;
      removeEventListener?: (name: string, fn: () => void) => void;
    };
  };
  nav.connection?.addEventListener?.('change', onWebConnectivity);

  return () => {
    window.removeEventListener('artdesk:system-status', onNativeEvent);
    window.removeEventListener('online', onWebConnectivity);
    window.removeEventListener('offline', onWebConnectivity);
    nav.connection?.removeEventListener?.('change', onWebConnectivity);
  };
}

export async function readBatteryStatus(): Promise<BatteryStatus> {
  if (typeof window !== 'undefined' && window.ArtDeskBridge?.getBatteryDetailsJson) {
    try {
      const parsed = JSON.parse(window.ArtDeskBridge.getBatteryDetailsJson()) as Record<string, unknown>;
      if (parsed && parsed.supported && typeof parsed.level === 'number' && parsed.level >= 0) {
        return {
          level: Math.max(0, Math.min(100, Math.round(parsed.level))),
          charging: Boolean(parsed.charging),
          supported: true,
        };
      }
      if (parsed && parsed.batterySupported && typeof parsed.batteryLevel === 'number' && parsed.batteryLevel >= 0) {
        return {
          level: Math.max(0, Math.min(100, Math.round(parsed.batteryLevel))),
          charging: Boolean(parsed.charging),
          supported: true,
        };
      }
    } catch {
      // Fall through honestly to Web Battery API
    }
  }
  if (typeof navigator === 'undefined') {
    return { level: 0, charging: false, supported: false };
  }
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
  };
  if (typeof nav.getBattery === 'function') {
    try {
      const battery = await nav.getBattery();
      return {
        level: Math.round(battery.level * 100),
        charging: Boolean(battery.charging),
        supported: true,
      };
    } catch {
      return { level: 0, charging: false, supported: false };
    }
  }
  return { level: 0, charging: false, supported: false };
}

export function openSystemSettingsPanel(
  panel: AndroidSettingsPanel,
  onFallbackNotice: (message: string) => void
): void {
  if (typeof window !== 'undefined' && window.ArtDeskBridge?.openAndroidSettings) {
    window.ArtDeskBridge.openAndroidSettings(panel);
    return;
  }
  const labels: Record<AndroidSettingsPanel, string> = {
    internet: 'Android Internet Connectivity Panel (ACTION_INTERNET_CONNECTIVITY)',
    wifi: 'Android Wi-Fi Settings (ACTION_WIFI_SETTINGS)',
    mobile_data: 'Android Mobile Data Settings (ACTION_DATA_ROAMING_SETTINGS)',
    bluetooth: 'Android Bluetooth Settings (ACTION_BLUETOOTH_SETTINGS)',
    airplane: 'Android Airplane Mode Settings (ACTION_AIRPLANE_MODE_SETTINGS)',
    display: 'Android Display Settings (ACTION_DISPLAY_SETTINGS)',
    sound: 'Android Sound Settings (ACTION_SOUND_SETTINGS)',
    battery: 'Android Battery Settings (ACTION_POWER_USAGE_SUMMARY)',
    battery_saver: 'Android Battery Saver Settings (ACTION_BATTERY_SAVER_SETTINGS)',
    location: 'Android Location Settings (ACTION_LOCATION_SOURCE_SETTINGS)',
    storage: 'Android Storage Settings (ACTION_INTERNAL_STORAGE_SETTINGS)',
    apps: 'Android App Info Settings (ACTION_APPLICATION_SETTINGS)',
    write_settings: 'Modify System Settings (ACTION_MANAGE_WRITE_SETTINGS)',
  };
  onFallbackNotice(
    `Mode pratinjau browser tidak dapat mengubah pengaturan perangkat secara langsung. Di APK Android NEXORA, ini membuka ${labels[panel]}.`
  );
}

export function playSubtleChime(volumePercent: number, muted: boolean): void {
  if (muted || volumePercent <= 0 || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.06);
    const level = Math.min(0.08, (volumePercent / 100) * 0.08);
    gain.gain.setValueAtTime(level, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 250);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

export function lockLandscapeOrientation(): void {
  if (typeof window === 'undefined') return;
  try {
    window.ArtDeskBridge?.lockOrientation?.('landscape');
  } catch {
    // Native bridge unavailable
  }
  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      orientation.lock('landscape').catch(() => {
        // Expected on browsers/contexts that restrict orientation lock outside fullscreen/APK
      });
    }
  } catch {
    // Screen Orientation API unavailable
  }
}

export function openExternalUrl(rawUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  const safeUrl = parsed.toString();
  try {
    if (window.ArtDeskBridge?.openExternalUrl?.(safeUrl)) {
      return true;
    }
  } catch {
    // Fall through to anchor click
  }
  try {
    const a = document.createElement('a');
    a.href = safeUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    return false;
  }
}

export type WebViewLaunchMode =
  | 'floating-webview'
  | 'native-webview'
  | 'android-browser'
  | 'external-tab'
  | 'failed';

export function supportsNativeFloatingWebView(): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge) return false;
  if (typeof window.ArtDeskBridge.supportsEmbeddedWebView === 'function') {
    try {
      return Boolean(window.ArtDeskBridge.supportsEmbeddedWebView());
    } catch {
      return false;
    }
  }
  return Boolean(window.ArtDeskBridge.openFloatingWebView);
}

export function openNativeWebViewUrl(
  rawUrl: string,
  options?: {
    windowId?: string;
    title?: string;
    desktopMode?: boolean;
    pageWidth?: number;
    zoomPercent?: number;
    userAgent?: string;
    bounds?: { x: number; y: number; width: number; height: number; visible: boolean };
  }
): WebViewLaunchMode {
  if (typeof window === 'undefined') return 'failed';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return 'failed';
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return 'failed';
  }
  const safeUrl = parsed.toString();
  const bridge = window.ArtDeskBridge;

  try {
    if (bridge?.openFloatingWebView) {
      const targetWinId = options?.windowId || 'win-global-webview';
      const payload = JSON.stringify({
        windowId: targetWinId,
        title: options?.title,
        javaScript: true,
        cookies: true,
        desktopMode: options?.desktopMode ?? true,
        pageWidth: options?.pageWidth ?? 1280,
        zoomPercent: options?.zoomPercent ?? 100,
        userAgent: options?.userAgent ?? '',
        bounds: options?.bounds,
      });
      if (bridge.openFloatingWebView(safeUrl, payload)) {
        return 'floating-webview';
      }
    }
  } catch {
    // Fall through
  }

  try {
    if (bridge?.openWebViewUrl?.(safeUrl)) return 'native-webview';
  } catch {
    // Fall through
  }

  try {
    if (bridge?.openBrowserUrl?.(safeUrl)) return 'android-browser';
  } catch {
    // Fall through
  }

  return openExternalUrl(safeUrl) ? 'external-tab' : 'failed';
}

export function syncNativeWebViewBounds(
  windowId: string,
  bounds: { x: number; y: number; width: number; height: number; visible: boolean }
): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.setWebViewBounds) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.setWebViewBounds(windowId, JSON.stringify(bounds)));
  } catch {
    return false;
  }
}

export function shareWebUrl(rawUrl: string, title?: string): boolean {
  if (typeof window === 'undefined') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const safeUrl = parsed.toString();
  try {
    if (window.ArtDeskBridge?.shareUrl?.(safeUrl, title)) return true;
  } catch {
    // Fall through
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator.share({ title: title || 'NEXORA Browser', url: safeUrl }).catch(() => {});
      return true;
    }
  } catch {
    // Fall through
  }
  return false;
}

export function clearNativeWebViewData(): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.clearWebViewData) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.clearWebViewData());
  } catch {
    return false;
  }
}

export interface NativeCookieStatus {
  supported: boolean;
  acceptCookies: boolean;
  thirdPartyCookies: boolean;
  host: string;
  isHttps: boolean;
  hasCookiesForSite: boolean;
  cookieCount: number;
  note: string;
}

export function flushNativeWebViewCookies(): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.flushWebViewCookies) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.flushWebViewCookies());
  } catch {
    return false;
  }
}

export function getNativeCookieStatus(url: string): NativeCookieStatus {
  const fallback: NativeCookieStatus = {
    supported: false,
    acceptCookies: typeof navigator !== 'undefined' ? Boolean(navigator.cookieEnabled) : true,
    thirdPartyCookies: false,
    host: '',
    isHttps: /^https:\/\//i.test(url || ''),
    hasCookiesForSite: false,
    cookieCount: 0,
    note: 'Status cookie per situs hanya dapat dibaca melalui Android System WebView di APK NEXORA.',
  };
  try {
    if (url) {
      const parsed = new URL(url);
      fallback.host = parsed.hostname.toLowerCase();
      fallback.isHttps = parsed.protocol === 'https:';
    }
  } catch {
    // Keep defaults
  }
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.getWebViewCookieStatusJson) {
    return fallback;
  }
  try {
    const raw = window.ArtDeskBridge.getWebViewCookieStatusJson(url || '');
    const parsed = JSON.parse(raw) as Partial<NativeCookieStatus>;
    if (!parsed || typeof parsed !== 'object' || !parsed.supported) {
      return fallback;
    }
    return {
      supported: true,
      acceptCookies: Boolean(parsed.acceptCookies),
      thirdPartyCookies: Boolean(parsed.thirdPartyCookies),
      host: typeof parsed.host === 'string' ? parsed.host : fallback.host,
      isHttps: typeof parsed.isHttps === 'boolean' ? parsed.isHttps : fallback.isHttps,
      hasCookiesForSite: Boolean(parsed.hasCookiesForSite),
      cookieCount: typeof parsed.cookieCount === 'number' && parsed.cookieCount >= 0 ? parsed.cookieCount : 0,
      note: typeof parsed.note === 'string' ? parsed.note : fallback.note,
    };
  } catch {
    return fallback;
  }
}

export function clearNativeSiteCookies(url: string): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.clearSiteCookies || !url) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.clearSiteCookies(url));
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '—';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${sizes[i]}`;
}

export function queryInstalledAndroidPackages(includeSystem = true): AndroidPackageInfo[] {
  if (typeof window === 'undefined' || !window.ArtDeskBridge) {
    return [];
  }
  const bridge = window.ArtDeskBridge;
  if (!bridge.getInstalledPackagesJson && !bridge.getInstalledPackages) {
    return [];
  }
  try {
    const raw = bridge.getInstalledPackagesJson
      ? bridge.getInstalledPackagesJson(includeSystem)
      : bridge.getInstalledPackages?.();
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.packageName === 'string' && isValidAndroidPackageName(p.packageName.trim()))
      .map((p) => {
        const pkg = p.packageName.trim();
        const isSystemApp = Boolean(p.isSystemApp);
        return {
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : pkg,
          packageName: pkg,
          iconDataUrl: typeof p.iconDataUrl === 'string' && p.iconDataUrl.length > 0 ? p.iconDataUrl : undefined,
          versionName: typeof p.versionName === 'string' && p.versionName.trim() ? p.versionName.trim() : undefined,
          versionCode: typeof p.versionCode === 'number' && Number.isFinite(p.versionCode) ? p.versionCode : undefined,
          isSystemApp,
          category: typeof p.category === 'string' && p.category.trim() ? p.category.trim() : isSystemApp ? 'System' : 'Other',
          installedAt: typeof p.installedAt === 'number' && Number.isFinite(p.installedAt) ? p.installedAt : undefined,
          updatedAt: typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : undefined,
          launchable: p.launchable !== false,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export function readSystemVolume(): { volume: number; muted: boolean } | null {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.getSystemVolume) return null;
  try {
    const raw = window.ArtDeskBridge.getSystemVolume();
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (typeof parsed?.volume !== 'number') return null;
    return {
      volume: Math.max(0, Math.min(100, Math.round(parsed.volume))),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return null;
  }
}

export function applySystemVolume(percent: number, muted: boolean): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.setSystemVolume) return false;
  try {
    return Boolean(window.ArtDeskBridge.setSystemVolume(Math.max(0, Math.min(100, Math.round(percent))), muted));
  } catch {
    return false;
  }
}

export function readSystemBrightness(): number | null {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.getSystemBrightness) return null;
  try {
    const val = window.ArtDeskBridge.getSystemBrightness();
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    return Math.max(10, Math.min(100, Math.round(val)));
  } catch {
    return null;
  }
}

export function hasWriteSettingsPermission(): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.hasWriteSettingsPermission) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.hasWriteSettingsPermission());
  } catch {
    return false;
  }
}

export function requestWriteSettingsPermission(): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.ArtDeskBridge?.requestWriteSettingsPermission) {
      window.ArtDeskBridge.requestWriteSettingsPermission();
      return;
    }
    window.ArtDeskBridge?.openAndroidSettings?.('write_settings');
  } catch {
    // Ignore bridge unavailability
  }
}

export function applySystemBrightness(percent: number): 'ok' | 'permission-required' | 'unavailable' {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.setSystemBrightness) {
    return 'unavailable';
  }
  if (window.ArtDeskBridge.hasWriteSettingsPermission && !hasWriteSettingsPermission()) {
    return 'permission-required';
  }
  try {
    const ok = window.ArtDeskBridge.setSystemBrightness(Math.max(10, Math.min(100, Math.round(percent))));
    return ok ? 'ok' : 'permission-required';
  } catch {
    return 'unavailable';
  }
}

// ===== Native Android Storage Manager & Immersive Fullscreen Helpers =====

export interface AndroidQuickFolder {
  key: string;
  label: string;
  path: string;
  exists: boolean;
}

export interface AndroidStorageInfo {
  available: boolean;
  rootPath: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  hasPermission: boolean;
  needsAllFilesAccess: boolean;
  androidApiLevel?: number;
  quickFolders: AndroidQuickFolder[];
  error?: string;
}

export interface AndroidFileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  lastModified: number;
  hidden: boolean;
  writable: boolean;
  fileType: 'folder' | 'image' | 'video' | 'audio' | 'document' | 'apk' | 'archive' | 'other';
  mimeType: string;
  extension?: string;
  childCount?: number;
}

export interface AndroidDirectoryResult {
  ok: boolean;
  path?: string;
  rootPath?: string;
  parentPath?: string | null;
  items: AndroidFileEntry[];
  totalCount?: number;
  truncated?: boolean;
  error?: string;
}

export function supportsNativeAndroidStorage(): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge) return false;
  if (typeof window.ArtDeskBridge.supportsNativeStorage === 'function') {
    try {
      return Boolean(window.ArtDeskBridge.supportsNativeStorage());
    } catch {
      return false;
    }
  }
  return typeof window.ArtDeskBridge.listAndroidDirectory === 'function';
}

export function hasAndroidStoragePermission(): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.hasStoragePermission?.());
  } catch {
    return false;
  }
}

export function requestAndroidStoragePermission(): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.requestStoragePermission?.());
  } catch {
    return false;
  }
}

export function subscribeAndroidStoragePermission(
  listener: (granted: boolean) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__artdeskStoragePermissionChanged;
  window.__artdeskStoragePermissionChanged = (granted: boolean) => {
    prev?.(granted);
    listener(Boolean(granted));
  };
  return () => {
    window.__artdeskStoragePermissionChanged = prev;
  };
}

export function getAndroidStorageInfo(): AndroidStorageInfo | null {
  if (!supportsNativeAndroidStorage() || !window.ArtDeskBridge?.getStorageInfo) return null;
  try {
    const raw = window.ArtDeskBridge.getStorageInfo();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      available: Boolean(parsed.available),
      rootPath: typeof parsed.rootPath === 'string' ? parsed.rootPath : '/storage/emulated/0',
      totalBytes: Number(parsed.totalBytes) || 0,
      freeBytes: Number(parsed.freeBytes) || 0,
      usedBytes: Number(parsed.usedBytes) || 0,
      hasPermission: Boolean(parsed.hasPermission),
      needsAllFilesAccess: Boolean(parsed.needsAllFilesAccess),
      androidApiLevel: typeof parsed.androidApiLevel === 'number' ? parsed.androidApiLevel : undefined,
      quickFolders: Array.isArray(parsed.quickFolders) ? parsed.quickFolders : [],
      error: typeof parsed.error === 'string' ? parsed.error : undefined,
    };
  } catch {
    return null;
  }
}

export function listAndroidDirectory(path: string, showHidden = false): AndroidDirectoryResult {
  if (!supportsNativeAndroidStorage() || !window.ArtDeskBridge?.listAndroidDirectory) {
    return { ok: false, items: [], error: 'Storage bridge unavailable' };
  }
  try {
    const raw = window.ArtDeskBridge.listAndroidDirectory(path, showHidden);
    const parsed = JSON.parse(raw);
    return {
      ok: Boolean(parsed?.ok),
      path: typeof parsed?.path === 'string' ? parsed.path : undefined,
      rootPath: typeof parsed?.rootPath === 'string' ? parsed.rootPath : undefined,
      parentPath: typeof parsed?.parentPath === 'string' ? parsed.parentPath : null,
      items: Array.isArray(parsed?.items) ? parsed.items : [],
      totalCount: typeof parsed?.totalCount === 'number' ? parsed.totalCount : undefined,
      truncated: Boolean(parsed?.truncated),
      error: typeof parsed?.error === 'string' ? parsed.error : undefined,
    };
  } catch {
    return { ok: false, items: [], error: 'Failed to read directory' };
  }
}

export function searchAndroidFiles(query: string, showHidden = false): AndroidDirectoryResult {
  if (!supportsNativeAndroidStorage() || !window.ArtDeskBridge?.searchAndroidFiles) {
    return { ok: false, items: [], error: 'Storage bridge unavailable' };
  }
  try {
    const raw = window.ArtDeskBridge.searchAndroidFiles(query, showHidden);
    const parsed = JSON.parse(raw);
    return {
      ok: Boolean(parsed?.ok),
      items: Array.isArray(parsed?.items) ? parsed.items : [],
      error: typeof parsed?.error === 'string' ? parsed.error : undefined,
    };
  } catch {
    return { ok: false, items: [], error: 'Search failed' };
  }
}

export function createAndroidFolder(parentPath: string, name: string): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.createAndroidFolder?.(parentPath, name));
  } catch {
    return false;
  }
}

export function renameAndroidFile(path: string, newName: string): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.renameAndroidFile?.(path, newName));
  } catch {
    return false;
  }
}

export function deleteAndroidFile(path: string): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.deleteAndroidFile?.(path));
  } catch {
    return false;
  }
}

export function openAndroidFile(path: string): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.openAndroidFile?.(path));
  } catch {
    return false;
  }
}

export function shareAndroidFile(path: string): boolean {
  if (!supportsNativeAndroidStorage()) return false;
  try {
    return Boolean(window.ArtDeskBridge?.shareAndroidFile?.(path));
  } catch {
    return false;
  }
}

export function setNativeImmersiveFullscreen(enabled: boolean): boolean {
  if (typeof window === 'undefined' || !window.ArtDeskBridge?.setImmersiveFullscreen) {
    return false;
  }
  try {
    return Boolean(window.ArtDeskBridge.setImmersiveFullscreen(enabled));
  } catch {
    return false;
  }
}

export interface DeviceTelemetry {
  source: 'android-bridge' | 'web-api' | 'partial';
  batterySupported: boolean;
  batteryLevel: number | null; // 0-100, null when truly unknown
  charging: boolean;
  full: boolean;
  pluggedType: 'ac' | 'usb' | 'wireless' | 'none';
  fastCharging: boolean;
  temperatureC: number | null;
  overheating: boolean;
  batterySaver: boolean | null;
  ramUsedPercent: number | null;
  lowMemory: boolean;
  storageUsedPercent: number | null;
  storageFreeMb: number | null;
  online: boolean;
  wifiConnected: boolean | null;
  cellularConnected: boolean | null;
  airplaneMode: boolean | null;
  slowNetwork: boolean;
  downstreamMbps: number | null;
  bluetoothEnabled: boolean | null;
}

export async function readDeviceTelemetry(): Promise<DeviceTelemetry> {
  const telemetry: DeviceTelemetry = {
    source: 'partial',
    batterySupported: false,
    batteryLevel: null,
    charging: false,
    full: false,
    pluggedType: 'none',
    fastCharging: false,
    temperatureC: null,
    overheating: false,
    batterySaver: null,
    ramUsedPercent: null,
    lowMemory: false,
    storageUsedPercent: null,
    storageFreeMb: null,
    online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    wifiConnected: null,
    cellularConnected: null,
    airplaneMode: null,
    slowNetwork: false,
    downstreamMbps: null,
    bluetoothEnabled: null,
  };

  const bridge = typeof window !== 'undefined' ? window.ArtDeskBridge : undefined;
  let usedBridge = false;

  if (bridge?.getBatteryDetailsJson) {
    try {
      const raw = bridge.getBatteryDetailsJson();
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        usedBridge = true;
        if (parsed.supported && typeof parsed.level === 'number') {
          telemetry.batterySupported = true;
          telemetry.batteryLevel = Math.max(0, Math.min(100, Math.round(parsed.level)));
          telemetry.charging = Boolean(parsed.charging);
          telemetry.full = Boolean(parsed.full);
          if (
            parsed.pluggedType === 'ac' ||
            parsed.pluggedType === 'usb' ||
            parsed.pluggedType === 'wireless'
          ) {
            telemetry.pluggedType = parsed.pluggedType;
          }
          telemetry.fastCharging = Boolean(parsed.fastCharging);
          if (typeof parsed.temperatureC === 'number' && Number.isFinite(parsed.temperatureC)) {
            telemetry.temperatureC = parsed.temperatureC;
          }
          telemetry.overheating = Boolean(parsed.overheating);
        }
        if (typeof parsed.batterySaver === 'boolean') {
          telemetry.batterySaver = parsed.batterySaver;
        }
        if (typeof parsed.ramUsedPercent === 'number' && Number.isFinite(parsed.ramUsedPercent)) {
          telemetry.ramUsedPercent = Math.max(0, Math.min(100, Math.round(parsed.ramUsedPercent)));
        }
        if (typeof parsed.lowMemory === 'boolean') {
          telemetry.lowMemory = parsed.lowMemory;
        }
      }
    } catch {
      // Ignore bridge JSON error and fall through to Web APIs
    }
  }

  if (bridge?.getNetworkDetailsJson) {
    try {
      const raw = bridge.getNetworkDetailsJson();
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.supported) {
        usedBridge = true;
        telemetry.online = Boolean(parsed.online);
        telemetry.wifiConnected = Boolean(parsed.wifiConnected);
        telemetry.cellularConnected = Boolean(parsed.cellularConnected);
        telemetry.airplaneMode = Boolean(parsed.airplaneMode);
        if (typeof parsed.downstreamKbps === 'number' && parsed.downstreamKbps > 0) {
          const mbps = Math.round((parsed.downstreamKbps / 1000) * 10) / 10;
          telemetry.downstreamMbps = mbps;
          telemetry.slowNetwork = telemetry.online && mbps < 0.8;
        }
        if (typeof parsed.bluetoothEnabled === 'boolean') {
          telemetry.bluetoothEnabled = parsed.bluetoothEnabled;
        }
      }
    } catch {
      // Ignore bridge network JSON error
    }
  }

  if (bridge?.getStorageInfo && supportsNativeAndroidStorage()) {
    const info = getAndroidStorageInfo();
    if (info && info.available && info.totalBytes > 0) {
      telemetry.storageUsedPercent = Math.max(
        0,
        Math.min(100, Math.round((info.usedBytes / info.totalBytes) * 100))
      );
      telemetry.storageFreeMb = Math.round(info.freeBytes / (1024 * 1024));
    }
  }

  // Fallback to real Web APIs when running in browser preview
  let usedWebApi = false;
  if (!telemetry.batterySupported && typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (typeof nav.getBattery === 'function') {
      try {
        const b = await nav.getBattery();
        telemetry.batterySupported = true;
        telemetry.batteryLevel = Math.max(0, Math.min(100, Math.round(b.level * 100)));
        telemetry.charging = Boolean(b.charging);
        telemetry.full = Boolean(b.charging && telemetry.batteryLevel >= 100);
        usedWebApi = true;
      } catch {
        // Leave batterySupported = false honestly
      }
    }
  }

  if (telemetry.downstreamMbps === null && typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & {
      connection?: {
        type?: string;
        effectiveType?: string;
        downlink?: number;
        saveData?: boolean;
      };
    };
    if (nav.connection) {
      usedWebApi = true;
      if (typeof nav.connection.downlink === 'number' && nav.connection.downlink > 0) {
        telemetry.downstreamMbps = Math.round(nav.connection.downlink * 10) / 10;
      }
      if (
        nav.connection.effectiveType === 'slow-2g' ||
        nav.connection.effectiveType === '2g' ||
        (typeof nav.connection.downlink === 'number' &&
          nav.connection.downlink > 0 &&
          nav.connection.downlink < 0.8)
      ) {
        telemetry.slowNetwork = telemetry.online;
      }
      if (telemetry.wifiConnected === null && nav.connection.type === 'wifi') {
        telemetry.wifiConnected = telemetry.online;
      }
      if (telemetry.cellularConnected === null && nav.connection.type === 'cellular') {
        telemetry.cellularConnected = telemetry.online;
      }
    }
  }

  if (telemetry.ramUsedPercent === null && typeof performance !== 'undefined') {
    const perf = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    };
    if (perf.memory && perf.memory.jsHeapSizeLimit > 0) {
      telemetry.ramUsedPercent = Math.max(
        0,
        Math.min(100, Math.round((perf.memory.usedJSHeapSize / perf.memory.jsHeapSizeLimit) * 100))
      );
      telemetry.lowMemory = telemetry.ramUsedPercent >= 90;
      usedWebApi = true;
    }
  }

  if (telemetry.storageUsedPercent === null && typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (est.quota && est.quota > 0 && typeof est.usage === 'number') {
        telemetry.storageUsedPercent = Math.max(
          0,
          Math.min(100, Math.round((est.usage / est.quota) * 100))
        );
        telemetry.storageFreeMb = Math.max(
          0,
          Math.round((est.quota - est.usage) / (1024 * 1024))
        );
        usedWebApi = true;
      }
    } catch {
      // Leave null if unavailable
    }
  }

  telemetry.source = usedBridge ? 'android-bridge' : usedWebApi ? 'web-api' : 'partial';
  return telemetry;
}
