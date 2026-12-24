package com.artdesk.launcher.winengine;

import android.content.Context;
import android.content.pm.FeatureInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * Real JSON Component Repository Manifest parser, validator, and device compatibility filter.
 * Supports both v1 (artdesk-winengine-repo-v1) and v2 (artdesk-winengine-repo-v2) bundle schemas.
 * Enforces HTTPS-only public hosts (blocking local/private/loopback targets) and never fabricates
 * URLs, checksums, versions, or file sizes.
 */
public class ComponentManifest {

    public static final String EXPECTED_SCHEMA_V1 = "artdesk-winengine-repo-v1";
    public static final String EXPECTED_SCHEMA_V2 = "artdesk-winengine-repo-v2";
    public static final String BUNDLED_ASSET_PATH = "public/winengine-manifest.json";

    public static class BundleEntry {
        public final String id;
        public final String name;
        public final String version;
        public final String kind; // base, graphics, compat32, alt-engine
        public final String description;
        public final String downloadUrl; // null when repository is not configured
        public final Long fileSizeBytes;
        public final String sha256;
        public final String archiveFormat;
        public final List<String> includes;
        public final List<String> supportedArchitectures;
        public final boolean optional;
        public final String mutuallyExclusiveWith;
        public final String compatibilityNote;

        public BundleEntry(
                String id,
                String name,
                String version,
                String kind,
                String description,
                String downloadUrl,
                Long fileSizeBytes,
                String sha256,
                String archiveFormat,
                List<String> includes,
                List<String> supportedArchitectures,
                boolean optional,
                String mutuallyExclusiveWith,
                String compatibilityNote
        ) {
            this.id = id;
            this.name = name;
            this.version = version;
            this.kind = kind;
            this.description = description;
            this.downloadUrl = downloadUrl;
            this.fileSizeBytes = fileSizeBytes;
            this.sha256 = sha256;
            this.archiveFormat = archiveFormat;
            this.includes = includes;
            this.supportedArchitectures = supportedArchitectures;
            this.optional = optional;
            this.mutuallyExclusiveWith = mutuallyExclusiveWith;
            this.compatibilityNote = compatibilityNote;
        }

        public boolean isConfigured() {
            return downloadUrl != null && !downloadUrl.trim().isEmpty() && isSafePublicHttpsUrl(downloadUrl);
        }
    }

    public static class ComponentEntry {
        public final String id;
        public final String name;
        public final String version;
        public final String category;
        public final String downloadUrl; // null if no official prebuilt archive is configured
        public final String officialSource;
        public final List<String> supportedArchitectures;
        public final Long fileSizeBytes; // null when unknown until server Content-Length
        public final String sha256; // null when upstream does not publish checksum
        public final String minAndroidVersion;
        public final int minSdkVersion;
        public final List<String> dependencies;
        public final String license;
        public final String archiveFormat; // tar.gz, tar.xz, zip, none
        public final String packageType; // prebuilt-runtime, prebuilt-windows-dll, source-archive, builtin-config
        public final String installSubdir;
        public final boolean required;
        public final String compatibilityStatus;
        public final String compatibilityNote;
        public final String bundleId;
        public final String translationEngine; // box64, fex-emu, box86, none

        public ComponentEntry(
                String id,
                String name,
                String version,
                String category,
                String downloadUrl,
                String officialSource,
                List<String> supportedArchitectures,
                Long fileSizeBytes,
                String sha256,
                String minAndroidVersion,
                int minSdkVersion,
                List<String> dependencies,
                String license,
                String archiveFormat,
                String packageType,
                String installSubdir,
                boolean required,
                String compatibilityStatus,
                String compatibilityNote
        ) {
            this(
                    id, name, version, category, downloadUrl, officialSource,
                    supportedArchitectures, fileSizeBytes, sha256, minAndroidVersion,
                    minSdkVersion, dependencies, license, archiveFormat, packageType,
                    installSubdir, required, compatibilityStatus, compatibilityNote,
                    null, "none"
            );
        }

        public ComponentEntry(
                String id,
                String name,
                String version,
                String category,
                String downloadUrl,
                String officialSource,
                List<String> supportedArchitectures,
                Long fileSizeBytes,
                String sha256,
                String minAndroidVersion,
                int minSdkVersion,
                List<String> dependencies,
                String license,
                String archiveFormat,
                String packageType,
                String installSubdir,
                boolean required,
                String compatibilityStatus,
                String compatibilityNote,
                String bundleId,
                String translationEngine
        ) {
            this.id = id;
            this.name = name;
            this.version = version;
            this.category = category;
            this.downloadUrl = downloadUrl;
            this.officialSource = officialSource;
            this.supportedArchitectures = supportedArchitectures;
            this.fileSizeBytes = fileSizeBytes;
            this.sha256 = sha256;
            this.minAndroidVersion = minAndroidVersion;
            this.minSdkVersion = minSdkVersion;
            this.dependencies = dependencies;
            this.license = license;
            this.archiveFormat = archiveFormat;
            this.packageType = packageType;
            this.installSubdir = installSubdir;
            this.required = required;
            this.compatibilityStatus = compatibilityStatus;
            this.compatibilityNote = compatibilityNote;
            this.bundleId = bundleId;
            this.translationEngine = translationEngine != null ? translationEngine : "none";
        }

        public boolean isHttpsDownloadable() {
            return downloadUrl != null && !downloadUrl.trim().isEmpty() && isSafePublicHttpsUrl(downloadUrl);
        }

        public String getArchiveExtension() {
            String fmt = archiveFormat != null ? archiveFormat.trim().toLowerCase(Locale.US) : "";
            if ("tar.xz".equals(fmt) || "txz".equals(fmt)) return ".tar.xz";
            if ("tar.gz".equals(fmt) || "tgz".equals(fmt)) return ".tar.gz";
            if ("zip".equals(fmt)) return ".zip";
            return ".bin";
        }
    }

    public static class ManifestFetchException extends IOException {
        public final int httpStatus;
        public final String url;

        public ManifestFetchException(String message, int httpStatus, String url) {
            super(message);
            this.httpStatus = httpStatus;
            this.url = url;
        }
    }

    public final String schema;
    public final String repositoryName;
    public final String updatedAt;
    public final String rawJson;
    public final List<BundleEntry> bundles;
    public final List<ComponentEntry> components;

    private ComponentManifest(
            String schema,
            String repositoryName,
            String updatedAt,
            String rawJson,
            List<BundleEntry> bundles,
            List<ComponentEntry> components
    ) {
        this.schema = schema;
        this.repositoryName = repositoryName;
        this.updatedAt = updatedAt;
        this.rawJson = rawJson;
        this.bundles = bundles;
        this.components = components;
    }

    /**
     * Strictly validates that a URL uses HTTPS and targets a public host (blocks loopback,
     * link-local, private RFC1918, unspecified addresses, and local domains).
     */
    public static boolean isSafePublicHttpsUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            URL url = new URL(rawUrl.trim());
            if (!"https".equalsIgnoreCase(url.getProtocol())) return false;
            String host = url.getHost();
            if (host == null || host.trim().isEmpty()) return false;
            String lower = host.trim().toLowerCase(Locale.US);
            if ("localhost".equals(lower)
                    || lower.endsWith(".local")
                    || lower.endsWith(".localhost")
                    || lower.endsWith(".internal")
                    || "0.0.0.0".equals(lower)
                    || "::1".equals(lower)
                    || "[::1]".equals(lower)) {
                return false;
            }
            // Reject literal private/loopback/link-local IP addresses without triggering DNS on UI thread
            String stripped = lower.startsWith("[") && lower.endsWith("]")
                    ? lower.substring(1, lower.length() - 1)
                    : lower;
            if (isLiteralIp(stripped)) {
                InetAddress addr = InetAddress.getByName(stripped);
                if (addr.isAnyLocalAddress()
                        || addr.isLoopbackAddress()
                        || addr.isLinkLocalAddress()
                        || addr.isSiteLocalAddress()
                        || addr.isMulticastAddress()) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Performs DNS-resolved check right before opening an HTTP connection (background thread only).
     */
    public static boolean isSafeResolvedHttpsUrl(String rawUrl) {
        if (!isSafePublicHttpsUrl(rawUrl)) return false;
        try {
            URL url = new URL(rawUrl.trim());
            InetAddress[] addresses = InetAddress.getAllByName(url.getHost());
            if (addresses == null || addresses.length == 0) return false;
            for (InetAddress addr : addresses) {
                if (addr.isAnyLocalAddress()
                        || addr.isLoopbackAddress()
                        || addr.isLinkLocalAddress()
                        || addr.isSiteLocalAddress()
                        || addr.isMulticastAddress()) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isLiteralIp(String host) {
        return host.matches("^\\d{1,3}(\\.\\d{1,3}){3}$") || host.contains(":");
    }

    public static ComponentManifest loadFromBundledAsset(Context context) throws Exception {
        try (InputStream is = context.getAssets().open(BUNDLED_ASSET_PATH)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return parse(new String(out.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    public static ComponentManifest fetchFromHttps(String manifestUrl) throws Exception {
        if (!isSafeResolvedHttpsUrl(manifestUrl)) {
            throw new IllegalArgumentException("Repository manifest URL blocked: must use a public HTTPS endpoint.");
        }
        URL parsed = new URL(manifestUrl.trim());
        OkHttpClient client = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .followRedirects(true)
                .followSslRedirects(false)
                .build();

        Request req = new Request.Builder()
                .url(parsed)
                .header("Accept", "application/json")
                .header("User-Agent", "ArtDeskWinEngine/2.0 (Android)")
                .build();

        try (Response response = client.newCall(req).execute()) {
            if (!response.isSuccessful()) {
                throw new ManifestFetchException(
                        "Manifest server returned HTTP " + response.code() + " " + response.message(),
                        response.code(),
                        manifestUrl.trim()
                );
            }
            String finalUrl = response.request().url().toString();
            if (!isSafeResolvedHttpsUrl(finalUrl)) {
                throw new ManifestFetchException(
                        "Manifest redirect target blocked: must remain on a public HTTPS host.",
                        response.code(),
                        finalUrl
                );
            }
            ResponseBody body = response.body();
            if (body == null) {
                throw new IOException("Manifest response body is empty.");
            }
            long len = body.contentLength();
            if (len > 5L * 1024L * 1024L) {
                throw new IOException("Manifest file exceeds maximum allowed size (5 MB).");
            }
            String json = body.string();
            if (json.length() > 5 * 1024 * 1024) {
                throw new IOException("Manifest payload exceeds maximum allowed size (5 MB).");
            }
            return parse(json);
        }
    }

    public static ComponentManifest parse(String json) throws Exception {
        JSONObject root = new JSONObject(json);
        String schema = root.optString("schema", "");
        if (!EXPECTED_SCHEMA_V1.equals(schema) && !EXPECTED_SCHEMA_V2.equals(schema)) {
            throw new IllegalArgumentException(
                    "Invalid manifest schema: " + schema + " (expected " + EXPECTED_SCHEMA_V2 + " or " + EXPECTED_SCHEMA_V1 + ")"
            );
        }
        String repoName = root.optString("repositoryName", "Unknown Repository");
        String updatedAt = root.optString("updatedAt", "");

        List<BundleEntry> bundles = new ArrayList<>();
        JSONArray bundleArr = root.optJSONArray("bundles");
        if (bundleArr != null) {
            for (int i = 0; i < bundleArr.length(); i++) {
                JSONObject b = bundleArr.getJSONObject(i);
                String bid = b.optString("id", "").trim();
                if (bid.isEmpty() || !bid.matches("[a-z0-9-]+")) {
                    throw new IllegalArgumentException("Invalid bundle id in manifest: " + bid);
                }
                String bUrl = b.isNull("downloadUrl") ? null : b.optString("downloadUrl", "").trim();
                if (bUrl != null && !bUrl.isEmpty()) {
                    if (!isSafePublicHttpsUrl(bUrl)) {
                        throw new IllegalArgumentException("Bundle " + bid + " uses a non-HTTPS or disallowed downloadUrl.");
                    }
                } else {
                    bUrl = null;
                }
                Long bSize = null;
                if (!b.isNull("fileSizeBytes")) {
                    long sz = b.optLong("fileSizeBytes", -1L);
                    if (sz >= 0) bSize = sz;
                }
                String bSha = b.isNull("sha256") ? null : b.optString("sha256", "").trim().toLowerCase(Locale.US);
                if (bSha != null && !bSha.isEmpty()) {
                    if (!bSha.matches("^[0-9a-f]{64}$")) {
                        throw new IllegalArgumentException("Invalid SHA-256 format for bundle " + bid);
                    }
                } else {
                    bSha = null;
                }
                List<String> includes = readStringList(b.optJSONArray("includes"));
                List<String> bArchs = readStringList(b.optJSONArray("supportedArchitectures"));
                bundles.add(new BundleEntry(
                        bid,
                        b.optString("name", bid),
                        b.optString("version", "unconfigured"),
                        b.optString("kind", "base"),
                        b.optString("description", ""),
                        bUrl,
                        bSize,
                        bSha,
                        b.optString("archiveFormat", "tar.xz"),
                        includes,
                        bArchs,
                        b.optBoolean("optional", false),
                        b.isNull("mutuallyExclusiveWith") ? null : b.optString("mutuallyExclusiveWith", null),
                        b.optString("compatibilityNote", "")
                ));
            }
        }

        JSONArray arr = root.getJSONArray("components");
        List<ComponentEntry> list = new ArrayList<>();

        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.getJSONObject(i);
            String id = obj.optString("id", "").trim();
            if (id.isEmpty() || !id.matches("[a-z0-9-]+")) {
                throw new IllegalArgumentException("Invalid component id in manifest: " + id);
            }
            String rawUrl = obj.isNull("downloadUrl") ? null : obj.optString("downloadUrl", "").trim();
            if (rawUrl != null && !rawUrl.isEmpty()) {
                if (!isSafePublicHttpsUrl(rawUrl)) {
                    throw new IllegalArgumentException("Component " + id + " uses a non-HTTPS or disallowed downloadUrl.");
                }
            } else {
                rawUrl = null;
            }

            Long fileSizeBytes = null;
            if (!obj.isNull("fileSizeBytes")) {
                long sz = obj.optLong("fileSizeBytes", -1L);
                if (sz >= 0) fileSizeBytes = sz;
            }

            String sha256 = obj.isNull("sha256") ? null : obj.optString("sha256", "").trim().toLowerCase(Locale.US);
            if (sha256 != null && !sha256.isEmpty()) {
                if (!sha256.matches("^[0-9a-f]{64}$")) {
                    throw new IllegalArgumentException("Invalid SHA-256 checksum format for component " + id);
                }
            } else {
                sha256 = null;
            }

            List<String> archs = readStringList(obj.optJSONArray("supportedArchitectures"));
            List<String> deps = readStringList(obj.optJSONArray("dependencies"));

            String installSubdir = obj.optString("installSubdir", "runtime/" + id).trim();
            if (installSubdir.contains("..") || installSubdir.startsWith("/") || installSubdir.contains("\\")) {
                throw new IllegalArgumentException("Unsafe installSubdir for component " + id);
            }

            list.add(new ComponentEntry(
                    id,
                    obj.optString("name", id),
                    obj.optString("version", "unknown"),
                    obj.optString("category", "Libraries"),
                    rawUrl,
                    obj.optString("officialSource", ""),
                    archs,
                    fileSizeBytes,
                    sha256,
                    obj.optString("minAndroidVersion", "Android 9.0 (API 28)"),
                    obj.optInt("minSdkVersion", 28),
                    deps,
                    obj.optString("license", "Unknown"),
                    obj.optString("archiveFormat", "none"),
                    obj.optString("packageType", "prebuilt-runtime"),
                    installSubdir,
                    obj.optBoolean("required", false),
                    obj.optString("compatibilityStatus", "requires-custom-repo"),
                    obj.optString("compatibilityNote", ""),
                    obj.isNull("bundleId") ? null : obj.optString("bundleId", null),
                    obj.optString("translationEngine", "none")
            ));
        }

        return new ComponentManifest(schema, repoName, updatedAt, json, bundles, list);
    }

    private static List<String> readStringList(JSONArray arr) {
        List<String> out = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String v = arr.optString(i, "").trim();
                if (!v.isEmpty()) out.add(v);
            }
        }
        return out;
    }

    public ComponentEntry findById(String id) {
        for (ComponentEntry e : components) {
            if (e.id.equals(id)) return e;
        }
        return null;
    }

    public BundleEntry findBaseBundle() {
        for (BundleEntry b : bundles) {
            if ("base-bundle".equals(b.id) || "base".equalsIgnoreCase(b.kind)) {
                return b;
            }
        }
        return null;
    }

    public static boolean deviceSupportsVulkan(Context context) {
        PackageManager pm = context.getPackageManager();
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                && pm.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL, 0);
    }

    public static String getVulkanHardwareVersion(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return null;
        try {
            PackageManager pm = context.getPackageManager();
            FeatureInfo[] features = pm.getSystemAvailableFeatures();
            if (features == null) return null;
            for (FeatureInfo fi : features) {
                if (PackageManager.FEATURE_VULKAN_HARDWARE_VERSION.equals(fi.name)) {
                    int v = fi.version;
                    int major = (v >> 22) & 0x3FF;
                    int minor = (v >> 12) & 0x3FF;
                    int patch = v & 0xFFF;
                    return major + "." + minor + "." + patch;
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    public static boolean isCompatibleWithDevice(Context context, ComponentEntry entry) {
        if (Build.VERSION.SDK_INT < entry.minSdkVersion) {
            return false;
        }
        Set<String> deviceAbis = new HashSet<>(Arrays.asList(Build.SUPPORTED_ABIS));
        boolean abiMatch = false;
        for (String arch : entry.supportedArchitectures) {
            if (deviceAbis.contains(arch)) {
                abiMatch = true;
                break;
            }
        }
        if (!abiMatch) {
            return false;
        }
        if ("dxvk".equals(entry.id) || "vulkan-support".equals(entry.id) || "vkd3d-proton".equals(entry.id)) {
            return deviceSupportsVulkan(context);
        }
        return true;
    }
}
