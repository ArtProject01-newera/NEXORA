import type {
  AdaptiveEngineMode,
  AdaptiveModeSpec,
  CompatibleAppCategory,
  FeatureAvailabilityItem,
  GraphicsRenderer,
  HardwareProbeResult,
  UniversalDeviceProfile,
} from '../types/winEngine';

/**
 * Brand-agnostic Adaptive Engine Modes for Android 5.0+ (API 21+)
 * Works across low-end 2–3 GB devices up to flagship devices.
 */
export const ADAPTIVE_MODE_SPECS: Record<AdaptiveEngineMode, AdaptiveModeSpec> = {
  low: {
    id: 'low',
    label: 'Low Mode',
    ramRangeLabel: 'RAM 2–3 GB',
    summary: 'Antarmuka ringan, proses latar belakang diminimalkan, batas RAM & CPU konservatif untuk aplikasi Windows ringan.',
    resolution: '800x450',
    fpsLimit: 30,
    graphicsQuality: 'low',
    preferredRenderer: 'wined3d',
    maxRamRatio: 0.42,
    maxRamCapMb: 1280,
    cpuCoreCap: 2,
    powerSaver: true,
    minimizeBackground: true,
    wineDebugLevel: '-all',
    safeFreeRamMinMb: 256,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced Mode',
    ramRangeLabel: 'RAM 4–6 GB',
    summary: 'Keseimbangan stabil antara performa grafis dan efisiensi memori untuk aplikasi ringan hingga menengah.',
    resolution: '1280x720',
    fpsLimit: 30,
    graphicsQuality: 'medium',
    preferredRenderer: 'wined3d',
    maxRamRatio: 0.52,
    maxRamCapMb: 3072,
    cpuCoreCap: 4,
    powerSaver: false,
    minimizeBackground: true,
    wineDebugLevel: '-all',
    safeFreeRamMinMb: 384,
  },
  performance: {
    id: 'performance',
    label: 'Performance Mode',
    ramRangeLabel: 'RAM 8 GB+',
    summary: 'Pengaturan grafis dan alokasi memori lebih tinggi untuk aplikasi produktivitas dan game 2D/3D menengah.',
    resolution: '1280x720',
    fpsLimit: 60,
    graphicsQuality: 'high',
    preferredRenderer: 'wined3d',
    maxRamRatio: 0.58,
    maxRamCapMb: 4608,
    cpuCoreCap: 6,
    powerSaver: false,
    minimizeBackground: false,
    wineDebugLevel: 'err+all',
    safeFreeRamMinMb: 512,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra Mode',
    ramRangeLabel: 'Flagship',
    summary: 'Optimasi penuh kemampuan CPU dan GPU modern yang tersedia dan didukung oleh runtime.',
    resolution: '1920x1080',
    fpsLimit: 60,
    graphicsQuality: 'high',
    preferredRenderer: 'wined3d',
    maxRamRatio: 0.62,
    maxRamCapMb: 6144,
    cpuCoreCap: 8,
    powerSaver: false,
    minimizeBackground: false,
    wineDebugLevel: 'err+all',
    safeFreeRamMinMb: 768,
  },
};

export const ADAPTIVE_MODE_ORDER: AdaptiveEngineMode[] = ['low', 'balanced', 'performance', 'ultra'];

function parseAndroidApiLevel(hw: HardwareProbeResult | null): number | null {
  if (!hw) return null;
  if (typeof hw.androidSdk === 'number' && Number.isFinite(hw.androidSdk) && hw.androidSdk > 0) {
    return Math.round(hw.androidSdk);
  }
  const match = hw.androidVersion?.match(/API\s*(\d+)/i);
  if (match) return parseInt(match[1], 10);
  const verMatch = hw.androidVersion?.match(/Android\s+(\d+)(?:\.(\d+))?/i);
  if (!verMatch) return null;
  const major = parseInt(verMatch[1], 10);
  const minor = verMatch[2] ? parseInt(verMatch[2], 10) : 0;
  if (major === 5) return minor >= 1 ? 22 : 21;
  if (major === 6) return 23;
  if (major === 7) return minor >= 1 ? 25 : 24;
  if (major === 8) return minor >= 1 ? 27 : 26;
  if (major === 9) return 28;
  if (major === 10) return 29;
  if (major === 11) return 30;
  if (major === 12) return 31;
  if (major === 13) return 33;
  if (major === 14) return 34;
  if (major === 15) return 35;
  if (major >= 16) return 36;
  return major < 5 ? 19 : null;
}

function detectCpuTier(cpuArchRaw: string, supportedAbis: string[]): UniversalDeviceProfile['cpuTier'] {
  const combined = [cpuArchRaw, ...supportedAbis].join(' ').toLowerCase();
  if (/arm64|aarch64/.test(combined)) return 'arm64';
  if (/x86_64|amd64/.test(combined)) return 'x86_64';
  if (/armeabi|armv7|arm32|v7a/.test(combined)) return 'arm32';
  if (/\bx86\b|i[3-6]86/.test(combined)) return 'x86';
  return 'unknown';
}

function parseVulkanMinor(vulkanVersion: string | null): number | null {
  if (!vulkanVersion) return null;
  const m = vulkanVersion.match(/(\d+)\.(\d+)/);
  if (!m) return null;
  return parseInt(m[1], 10) * 10 + parseInt(m[2], 10);
}

export function classifyUniversalDevice(hw: HardwareProbeResult | null): UniversalDeviceProfile {
  const apiLevel = parseAndroidApiLevel(hw);
  const cpuArch = hw?.cpuArch || 'unknown';
  const abis = hw?.supportedAbis || [];
  const cpuTier = detectCpuTier(cpuArch, abis);
  const totalRamGb = hw?.ramGb ?? null;
  const availRamGb = hw?.availableRamGb ?? null;
  const cores = hw?.cpuCores ?? null;
  const vulkanVerNum = parseVulkanMinor(hw?.vulkanVersion ?? null);
  const thermal = (hw?.thermalStatus || '').toLowerCase();
  const isThrottled = thermal === 'severe' || thermal === 'critical' || thermal === 'emergency';

  // Android 5.0 (API 21) minimum — brand/model agnostic
  let androidSupported = true;
  let androidSupportNote = 'Kompatibel dengan runtime Android 5.0+ (API 21+).';
  if (hw?.isAndroid) {
    if (apiLevel != null && apiLevel < 21) {
      androidSupported = false;
      androidSupportNote = `Android API ${apiLevel} terlalu lama. Minimum Android 5.0 (API 21).`;
    } else if (apiLevel != null && apiLevel < 26) {
      androidSupported = true;
      androidSupportNote = `Android API ${apiLevel} didukung secara terbatas (mode Low disarankan, tanpa fitur Vulkan modern).`;
    } else if (apiLevel != null) {
      androidSupportNote = `Android API ${apiLevel} didukung penuh sesuai kompatibilitas runtime.`;
    }
  } else {
    androidSupportNote = hw
      ? `Berjalan di ${hw.hostOs} (mode pratinjau web; runtime Android memerlukan APK Android 5.0+).`
      : 'Menunggu deteksi versi OS...';
  }

  // CPU compatibility (supports ARM64 AND ARM32 when runtime exists!)
  let cpuCompatible = false;
  let cpuNote = 'Arsitektur CPU belum terdeteksi.';
  if (cpuTier === 'arm64') {
    cpuCompatible = true;
    cpuNote = 'ARM64 didukung penuh (Wine ARM64 + Box64/FEX-Emu jika tersedia).';
  } else if (cpuTier === 'arm32') {
    cpuCompatible = true;
    cpuNote = 'ARM32 (armeabi-v7a) didukung terbatas untuk aplikasi 32-bit bila runtime Box86/Wine 32-bit tersedia.';
  } else if (cpuTier === 'x86_64') {
    cpuCompatible = true;
    cpuNote = 'x86_64 didukung (eksekusi lebih langsung bila runtime native tersedia).';
  } else if (cpuTier === 'x86') {
    cpuCompatible = true;
    cpuNote = 'x86 (32-bit) didukung terbatas untuk aplikasi 32-bit.';
  } else if (
    hw?.environmentKind === 'unsupported-environment' ||
    (hw?.isAndroid && cpuArch !== 'unknown' && cpuArch !== '')
  ) {
    cpuCompatible = false;
    cpuNote = `Arsitektur (${cpuArch}) tidak didukung oleh runtime Windows Engine.`;
  } else {
    // Unknown in web sandbox shouldn't permanently hard-block probing
    cpuCompatible = true;
    cpuNote = `Arsitektur ${cpuArch}; verifikasi final dilakukan pada APK Android.`;
  }

  // GPU tier detection
  let gpuTier: UniversalDeviceProfile['gpuTier'] = 'unknown';
  let gpuSupportLabel = 'Mendeteksi GPU...';
  if (hw) {
    if (hw.vulkanSupported) {
      if (vulkanVerNum != null && vulkanVerNum >= 11) {
        gpuTier = 'vulkan-modern';
        gpuSupportLabel = `WineD3D / OpenGL ES default · Vulkan ${hw.vulkanVersion || '1.1+'} (opsional Vortek/Wrapper/DXVK)`;
      } else {
        gpuTier = 'vulkan-basic';
        gpuSupportLabel = `WineD3D / OpenGL ES default · Vulkan ${hw.vulkanVersion || 'dasar'} (opsional Vortek/Wrapper)`;
      }
    } else if (hw.gpuRenderer && hw.gpuRenderer !== 'Not Available' && hw.gpuRenderer !== 'Unknown') {
      gpuTier = 'gles-only';
      gpuSupportLabel = 'WineD3D / OpenGL ES (default aman Mali-G57 MC2)';
    } else {
      gpuTier = 'unknown';
      gpuSupportLabel = 'WineD3D / OpenGL ES (default aman, opsional Vortek/Wrapper Mali)';
    }
  }

  // Adaptive Mode selection strictly by real device capabilities (no brand checks!)
  let recommendedMode: AdaptiveEngineMode = 'balanced';
  let modeReason = 'Konfigurasi seimbang berdasarkan spesifikasi saat ini.';

  if (totalRamGb != null && totalRamGb <= 3.5) {
    recommendedMode = 'low';
    modeReason = `RAM perangkat terbatas (${totalRamGb} GB). Low Mode otomatis menjaga OS tetap stabil.`;
  } else if (cpuTier === 'arm32' || cpuTier === 'x86') {
    recommendedMode = 'low';
    modeReason = `Arsitektur 32-bit (${cpuArch}). Low Mode digunakan agar stabil dan hemat memori.`;
  } else if (apiLevel != null && apiLevel < 26) {
    recommendedMode = 'low';
    modeReason = `Android API ${apiLevel} lawas. Low Mode aktif untuk menghindari overhead.`;
  } else if (isThrottled || (availRamGb != null && availRamGb < 1.0)) {
    recommendedMode = 'low';
    modeReason = isThrottled
      ? 'Suhu perangkat tinggi (throttling). Low Mode disarankan sementara.'
      : `RAM bebas rendah (${availRamGb?.toFixed(1)} GB). Low Mode menghemat memori.`;
  } else if (totalRamGb != null && totalRamGb < 7) {
    recommendedMode = 'balanced';
    modeReason = `RAM ${totalRamGb} GB cocok untuk Balanced Mode (aplikasi ringan hingga menengah).`;
  } else if (
    totalRamGb != null &&
    !isThrottled &&
    ((totalRamGb >= 10.5 && (cores ?? 0) >= 8 && gpuTier === 'vulkan-modern') ||
      totalRamGb >= 12)
  ) {
    recommendedMode = 'ultra';
    modeReason = `Spesifikasi flagship (${totalRamGb} GB RAM${cores ? `, ${cores} core` : ''}, Vulkan modern) optimal untuk Ultra Mode.`;
  } else if (totalRamGb != null && totalRamGb >= 7) {
    recommendedMode = 'performance';
    modeReason = `RAM ${totalRamGb} GB mendukung Performance Mode untuk grafis dan memori lebih tinggi.`;
  } else {
    recommendedMode = 'low';
    modeReason = 'RAM perangkat tidak diekspos penuh; dimulai dari Low Mode yang paling aman.';
  }

  // Clamp recommended config for safety
  const recommendedConfig = buildConfigForMode(recommendedMode, hw);

  // Minimum requirements check (does NOT block low-end 2–3 GB devices!)
  const blockers: string[] = [];
  const solutions: string[] = [];

  if (!androidSupported) {
    blockers.push(androidSupportNote);
    solutions.push('Gunakan perangkat dengan Android 5.0 (API 21) atau lebih baru.');
  }
  if (!cpuCompatible) {
    blockers.push(cpuNote);
    solutions.push('Runtime memerlukan prosesor ARM64, ARM32 (32-bit), atau x86_64.');
  }
  if (hw?.storageFreeGb != null && hw.storageFreeGb < 0.5) {
    blockers.push(`Ruang penyimpanan terlalu sempit (${hw.storageFreeGb.toFixed(2)} GB tersisa).`);
    solutions.push('Kosongkan minimal 1 GB penyimpanan internal sebelum menyiapkan runtime.');
  }
  if (hw && !hw.isNativeBridge) {
    blockers.push('Android Native Bridge belum tersedia di lingkungan ini.');
    solutions.push(
      hw.isNativeAndroidShell
        ? 'Pastikan build APK NEXORA menyertakan modul ArtDeskWinEngineNative.'
        : 'Instal dan buka ArtDesk / NEXORA melalui APK Android untuk menjalankan engine native.'
    );
  } else if (hw && !hw.wineRuntimeAvailable) {
    blockers.push('Komponen inti Wine belum terpasang.');
    solutions.push('Tekan Install & Configure setelah URL manifest repositori HTTPS resmi dikonfigurasi.');
  } else if (hw && cpuTier === 'arm64' && !hw.box64Available && !hw.fexAvailable) {
    blockers.push('Lapisan translasi 64-bit (Box64 atau FEX-Emu) belum terpasang.');
    solutions.push('Jalankan Install & Configure untuk memasang Box64 atau FEX-Emu secara otomatis.');
  } else if (hw && cpuTier === 'arm32' && !hw.box86Available) {
    blockers.push('Lapisan translasi 32-bit (Box86) belum tersedia untuk ARM32.');
    solutions.push('Gunakan paket runtime ARM32 dengan Box86 yang kompatibel jika tersedia di repositori.');
  }

  const meetsMinimumRequirements =
    androidSupported &&
    cpuCompatible &&
    (hw?.storageFreeGb == null || hw.storageFreeGb >= 0.5) &&
    Boolean(hw?.isNativeBridge) &&
    Boolean(hw?.wineRuntimeAvailable) &&
    (cpuTier !== 'arm64' || Boolean(hw?.box64Available || hw?.fexAvailable)) &&
    (cpuTier !== 'arm32' || Boolean(hw?.box86Available));

  // Per-feature availability (disable ONLY unsupported features, never whole engine on low-end!)
  const hasDxvkPath = Boolean(hw?.vulkanSupported && hw?.dxvkSupported);
  const canVulkan13 = Boolean(vulkanVerNum != null && vulkanVerNum >= 13 && hw?.vkd3dSupported);
  const features: FeatureAvailabilityItem[] = [
    {
      id: 'lightweight',
      label: 'Aplikasi Windows Ringan',
      status: meetsMinimumRequirements ? 'supported' : 'disabled',
      reason: meetsMinimumRequirements
        ? 'Didukung di semua mode termasuk Low Mode (RAM 2–3 GB).'
        : 'Memerlukan runtime Wine & translasi CPU yang terverifikasi.',
    },
    {
      id: 'medium',
      label: 'Aplikasi Produktivitas Menengah',
      status:
        totalRamGb == null || totalRamGb < 3.6 || cpuTier === 'arm32'
          ? 'limited'
          : 'supported',
      reason:
        totalRamGb != null && totalRamGb < 3.6
          ? 'RAM terbatas; performa mungkin lambat atau perlu Low Mode.'
          : cpuTier === 'arm32'
          ? 'ARM32 terbatas pada biner 32-bit ringan.'
          : 'Didukung pada Balanced Mode ke atas.',
    },
    {
      id: 'dxvk',
      label: 'Akselerasi Direct3D 9–11 (DXVK / Vulkan)',
      status: hasDxvkPath
        ? 'supported'
        : hw?.vulkanSupported
        ? 'limited'
        : 'disabled',
      reason: hasDxvkPath
        ? 'Vulkan dan DXVK siap digunakan.'
        : hw?.vulkanSupported
        ? 'GPU mendukung Vulkan, tetapi paket DXVK belum terpasang. Memakai WineD3D.'
        : 'GPU tidak mendukung Vulkan; otomatis beralih ke WineD3D / OpenGL ES.',
    },
    {
      id: 'dx12',
      label: 'Direct3D 12 (VKD3D-Proton)',
      status: canVulkan13 && recommendedMode === 'ultra' ? 'supported' : 'disabled',
      reason: canVulkan13
        ? 'Vulkan 1.3 & VKD3D tersedia.'
        : 'Memerlukan GPU Vulkan 1.3, RAM flagship, dan paket VKD3D-Proton.',
    },
    {
      id: 'compat32',
      label: 'Dukungan Aplikasi 32-bit (Box86 / WoW64)',
      status: hw?.box86Available ? 'supported' : cpuTier === 'arm64' ? 'limited' : 'disabled',
      reason: hw?.box86Available
        ? 'Box86 terdeteksi untuk aplikasi Windows 32-bit.'
        : cpuTier === 'arm64'
        ? 'Opsional; aktifkan Box86 bila aplikasi membutuhkan 32-bit murni.'
        : 'Memerlukan paket Box86 ARM32.',
    },
    {
      id: 'power-saver',
      label: 'Manajemen Memori & Hemat Daya',
      status: 'supported',
      reason: 'Otomatis membatasi RAM/CPU dan menghentikan proses dengan aman saat RAM kritis.',
    },
  ];

  // Honest compatible Windows app categories based on real device tier (never promises all apps work!)
  const appCategories: CompatibleAppCategory[] = [
    {
      id: 'utilities',
      name: 'Utilitas & Teks Ringan',
      examples: 'Notepad++, 7-Zip, SumatraPDF, kalkulator/alat portabel',
      status: 'compatible',
      minRamGb: 2,
      note: 'Cocok di Low Mode (RAM 2–3 GB) ke atas saat runtime tersedia.',
    },
    {
      id: 'classic-office',
      name: 'Perkantoran & Aplikasi 2D Klasik',
      examples: 'Editor dokumen ringan, software inventaris sederhana, game 2D lama',
      status: totalRamGb != null && totalRamGb <= 3 ? 'limited' : 'compatible',
      minRamGb: 3,
      note:
        totalRamGb != null && totalRamGb <= 3
          ? 'Berjalan terbatas pada RAM 2–3 GB; tutup aplikasi latar belakang lain.'
          : 'Berjalan optimal di Balanced Mode (RAM 4–6 GB) ke atas.',
    },
    {
      id: 'medium-tools',
      name: 'Alat Produktivitas & Grafis Menengah',
      examples: 'IDE ringan, GIMP, aplikasi Direct3D 9/11 lawas',
      status:
        cpuTier === 'arm32' || (totalRamGb != null && totalRamGb < 4)
          ? 'unsupported'
          : totalRamGb != null && totalRamGb < 7
          ? 'limited'
          : 'compatible',
      minRamGb: 4,
      note:
        totalRamGb != null && totalRamGb < 4
          ? 'Membutuhkan minimal RAM 4 GB dan arsitektur 64-bit.'
          : 'Gunakan Balanced/Performance Mode; WineD3D/OpenGL ES default aman (Vortek/Wrapper/DXVK opsional).',
    },
    {
      id: 'heavy-3d',
      name: 'Aplikasi Berat & Game 3D Modern',
      examples: 'Suite kreatif berat, game Direct3D 11/12 terbaru, software ber-anti-cheat',
      status:
        recommendedMode === 'ultra' && gpuTier === 'vulkan-modern'
          ? 'limited'
          : 'unsupported',
      minRamGb: 8,
      note: 'Bergantung pada driver GPU, RAM flagship, dan kompatibilitas runtime (anti-cheat kernel tidak didukung).',
    },
  ];

  return {
    androidApiLevel: apiLevel,
    androidSupported,
    androidSupportNote,
    cpuTier,
    cpuCompatible,
    cpuNote,
    gpuTier,
    gpuSupportLabel,
    recommendedMode,
    modeReason,
    meetsMinimumRequirements,
    blockers,
    solutions,
    recommendedConfig,
    features,
    appCategories,
  };
}

export function buildConfigForMode(
  mode: AdaptiveEngineMode,
  hw: HardwareProbeResult | null
): UniversalDeviceProfile['recommendedConfig'] {
  const spec = ADAPTIVE_MODE_SPECS[mode];
  const totalRamMb = hw?.ramGb != null ? Math.round(hw.ramGb * 1024) : 3072;
  // Reserve safe OS headroom so NEXORA launcher never crashes on Android
  const osReservedRamMb =
    totalRamMb <= 3584
      ? Math.max(1024, Math.round(totalRamMb * 0.48))
      : Math.max(1536, Math.round(totalRamMb * 0.35));
  const absoluteSafeMax = Math.max(512, totalRamMb - osReservedRamMb);
  const desiredRam = Math.min(spec.maxRamCapMb, Math.round(totalRamMb * spec.maxRamRatio));
  const ramLimitMb = Math.max(512, Math.min(absoluteSafeMax, desiredRam));

  const deviceCores = hw?.cpuCores != null && hw.cpuCores > 0 ? hw.cpuCores : 2;
  const cpuCores = Math.max(1, Math.min(deviceCores, spec.cpuCoreCap));

  let renderer: GraphicsRenderer = spec.preferredRenderer;
  if (renderer === 'dxvk' && !(hw?.vulkanSupported && hw?.dxvkSupported)) {
    renderer = 'wined3d';
  }

  return {
    resolution: spec.resolution,
    fpsLimit: spec.fpsLimit,
    ramLimitMb,
    osReservedRamMb,
    cpuCores,
    renderer,
    powerSaver: spec.powerSaver,
    minimizeBackground: spec.minimizeBackground,
    graphicsQuality: spec.graphicsQuality,
    safeFreeRamMinMb: spec.safeFreeRamMinMb,
  };
}

export type EngineNoticeSeverity = 'ready' | 'incomplete' | 'error';
export type EngineStartAction =
  | 'started'
  | 'setup-started'
  | 'setup-required'
  | 'unsupported'
  | 'failed';

export interface EngineNoticeState {
  severity: EngineNoticeSeverity;
  title: string;
  message: string;
  missingComponents: string[];
}

export function getMissingRequiredComponents(
  hw: HardwareProbeResult | null,
  profile: UniversalDeviceProfile
): string[] {
  if (!hw) return [];
  const missing: string[] = [];
  if (!hw.isNativeBridge && !hw.isNativeAndroidShell) {
    missing.push('APK ArtDesk / NEXORA (Native Runtime Bridge)');
  } else if (!hw.isNativeBridge) {
    missing.push('Native WinEngine Bridge (window.ArtDeskWinEngineNative)');
  }
  if (!hw.wineRuntimeAvailable) {
    missing.push('Wine Runtime Core');
  }
  if (profile.cpuTier === 'arm64' && !hw.box64Available && !hw.fexAvailable) {
    missing.push('Box64 atau FEX-Emu (ARM64)');
  }
  if (profile.cpuTier === 'arm32' && !hw.box86Available) {
    missing.push('Box86 (ARM32)');
  }
  return missing;
}

export function decideStartEngineOutcome(params: {
  profile: UniversalDeviceProfile;
  hasNativeBridge: boolean;
  canAutoInstallFromRepo: boolean;
}): {
  proceedToNativeStart: boolean;
  triggerAutoSetup: boolean;
  severity: EngineNoticeSeverity;
  action: EngineStartAction;
  message: string;
} {
  const { profile, hasNativeBridge, canAutoInstallFromRepo } = params;
  if (!profile.androidSupported) {
    return {
      proceedToNativeStart: false,
      triggerAutoSetup: false,
      severity: 'error',
      action: 'unsupported',
      message: profile.androidSupportNote,
    };
  }
  if (!profile.cpuCompatible) {
    return {
      proceedToNativeStart: false,
      triggerAutoSetup: false,
      severity: 'error',
      action: 'unsupported',
      message: profile.cpuNote,
    };
  }
  if (profile.meetsMinimumRequirements && hasNativeBridge) {
    return {
      proceedToNativeStart: true,
      triggerAutoSetup: false,
      severity: 'ready',
      action: 'started',
      message: 'Semua dependency terverifikasi. Menjalankan runtime...',
    };
  }
  if (hasNativeBridge && canAutoInstallFromRepo) {
    return {
      proceedToNativeStart: false,
      triggerAutoSetup: true,
      severity: 'incomplete',
      action: 'setup-started',
      message:
        'Komponen runtime belum lengkap. Memulai Setup Engine otomatis dari repositori resmi (dengan verifikasi SHA-256)...',
    };
  }
  const detail =
    profile.blockers.length > 0
      ? profile.blockers[0]
      : 'Konfigurasi runtime belum lengkap.';
  const message = hasNativeBridge
    ? `${detail} Tambahkan URL manifest repositori HTTPS resmi + SHA-256 pada Engine Settings untuk instalasi otomatis.`
    : `${detail} Buka ArtDesk / NEXORA melalui APK Android dengan bridge native untuk menyiapkan & menjalankan runtime.`;
  return {
    proceedToNativeStart: false,
    triggerAutoSetup: false,
    severity: 'incomplete',
    action: 'setup-required',
    message,
  };
}

export function evaluateEngineNotice(params: {
  hardware: HardwareProbeResult | null;
  profile: UniversalDeviceProfile;
  processState: string;
  engineError: string | null;
  setupNotice: string | null;
  isInstalling?: boolean;
}): EngineNoticeState | null {
  const { hardware, profile, processState, engineError, setupNotice, isInstalling } = params;
  const missingComponents = getMissingRequiredComponents(hardware, profile);

  if (engineError && (processState === 'error' || !profile.androidSupported || !profile.cpuCompatible)) {
    return {
      severity: 'error',
      title: 'Error Runtime',
      message: engineError,
      missingComponents,
    };
  }
  if (engineError) {
    return {
      severity: 'error',
      title: 'Terjadi Kendala',
      message: engineError,
      missingComponents,
    };
  }
  if (!profile.androidSupported || !profile.cpuCompatible) {
    return {
      severity: 'error',
      title: 'Perangkat Tidak Didukung',
      message: !profile.androidSupported ? profile.androidSupportNote : profile.cpuNote,
      missingComponents,
    };
  }
  if (processState === 'running') {
    return {
      severity: 'ready',
      title: 'Engine Aktif',
      message: 'Windows Engine sedang berjalan dengan seluruh dependency terverifikasi.',
      missingComponents: [],
    };
  }
  if (isInstalling) {
    return {
      severity: 'incomplete',
      title: 'Setup Engine Berjalan',
      message: setupNotice || 'Menyiapkan, memverifikasi SHA-256, dan mengonfigurasi komponen runtime...',
      missingComponents,
    };
  }
  const nativeRuntimeReady = Boolean(
    hardware?.isNativeBridge &&
      hardware?.wineRuntimeAvailable &&
      (hardware?.box64Available || hardware?.fexAvailable || hardware?.box86Available)
  );
  if (nativeRuntimeReady && !engineError) {
    return {
      severity: 'ready',
      title: 'Windows Engine Siap',
      message: 'Runtime native (Wine & Box64) terdeteksi. Default aman Mali-G57 MC2: WineD3D / OpenGL ES + Box64 Compatibility.',
      missingComponents: [],
    };
  }
  if (setupNotice && !(hardware?.isNativeBridge && nativeRuntimeReady)) {
    return {
      severity: 'incomplete',
      title: 'Setup Belum Lengkap',
      message: setupNotice,
      missingComponents,
    };
  }
  if (hardware && !profile.meetsMinimumRequirements) {
    const firstBlocker =
      profile.blockers.length > 0
        ? profile.blockers[0]
        : 'Komponen runtime Windows belum lengkap.';
    return {
      severity: 'incomplete',
      title: 'Setup Diperlukan',
      message: firstBlocker,
      missingComponents,
    };
  }
  if (hardware && profile.meetsMinimumRequirements) {
    return {
      severity: 'ready',
      title: 'Semua Komponen Siap',
      message: 'Seluruh dependency inti terverifikasi. Tekan Buka Windows Engine untuk menjalankan runtime.',
      missingComponents: [],
    };
  }
  return null;
}
