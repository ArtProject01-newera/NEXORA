package com.artdesk.launcher.winengine;

import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.gzip.GzipCompressorInputStream;
import org.apache.commons.compress.compressors.xz.XZCompressorInputStream;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Real downloaded package verifier:
 * - Existence & non-zero size
 * - Exact byte length check when expected size is provided
 * - Streaming SHA-256 checksum verification
 * - Magic-byte archive format validation
 * - Archive readability integrity check (detects truncated/corrupt streams)
 */
public class WinEngineVerifier {

    public static class VerificationResult {
        public final boolean ok;
        public final String sha256;
        public final long sizeBytes;
        public final boolean sha256Verified;
        public final String errorCategory; // null on success; "missing" | "checksum" | "extraction"
        public final String message;

        public VerificationResult(boolean ok, String sha256, long sizeBytes, boolean sha256Verified, String message) {
            this(ok, sha256, sizeBytes, sha256Verified, ok ? null : "extraction", message);
        }

        public VerificationResult(boolean ok, String sha256, long sizeBytes, boolean sha256Verified, String errorCategory, String message) {
            this.ok = ok;
            this.sha256 = sha256;
            this.sizeBytes = sizeBytes;
            this.sha256Verified = sha256Verified;
            this.errorCategory = errorCategory;
            this.message = message;
        }
    }

    public static String computeSha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[65536];
        try (InputStream in = new BufferedInputStream(new FileInputStream(file), 65536)) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        byte[] hash = digest.digest();
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    public static VerificationResult verify(
            File file,
            Long expectedSizeBytes,
            String expectedSha256,
            String archiveFormat
    ) {
        if (file == null || !file.exists() || !file.isFile()) {
            return new VerificationResult(false, null, 0L, false, "Downloaded file does not exist on disk.");
        }
        long actualSize = file.length();
        if (actualSize <= 0L) {
            return new VerificationResult(false, null, 0L, false, "Downloaded file is empty (0 bytes).");
        }
        if (expectedSizeBytes != null && expectedSizeBytes > 0L && actualSize != expectedSizeBytes) {
            return new VerificationResult(
                    false,
                    null,
                    actualSize,
                    false,
                    "File size mismatch: expected " + expectedSizeBytes + " bytes, got " + actualSize + " bytes."
            );
        }

        String fmt = archiveFormat != null ? archiveFormat.trim().toLowerCase() : "";
        boolean isTarGz = "tar.gz".equals(fmt) || "tgz".equals(fmt);
        boolean isTarXz = "tar.xz".equals(fmt) || "txz".equals(fmt);
        boolean isZip = "zip".equals(fmt);

        // 1. Validate magic header bytes
        try {
            byte[] header = new byte[8];
            int headerRead;
            try (FileInputStream fis = new FileInputStream(file)) {
                headerRead = fis.read(header);
            }
            if (headerRead < 4) {
                return new VerificationResult(false, null, actualSize, false, "extraction", "File header is too short to be a valid archive.");
            }
            if (isTarGz) {
                boolean validGz = (header[0] & 0xFF) == 0x1F && (header[1] & 0xFF) == 0x8B;
                if (!validGz) {
                    return new VerificationResult(false, null, actualSize, false, "extraction", "Invalid GZIP (.tar.gz) magic header.");
                }
            } else if (isTarXz) {
                boolean validXz = headerRead >= 6
                        && (header[0] & 0xFF) == 0xFD
                        && header[1] == '7'
                        && header[2] == 'z'
                        && header[3] == 'X'
                        && header[4] == 'Z'
                        && header[5] == 0x00;
                if (!validXz) {
                    return new VerificationResult(false, null, actualSize, false, "extraction", "Invalid XZ (.tar.xz) magic header.");
                }
            } else if (isZip) {
                boolean validZip = header[0] == 0x50
                        && header[1] == 0x4B
                        && (header[2] == 0x03 || header[2] == 0x05 || header[2] == 0x07);
                if (!validZip) {
                    return new VerificationResult(false, null, actualSize, false, "extraction", "Invalid ZIP (PK) magic header.");
                }
            }
        } catch (IOException e) {
            return new VerificationResult(false, null, actualSize, false, "extraction", "Failed to read file header: " + e.getMessage());
        }

        // 2. Compute SHA-256 and strictly reject mismatches
        String actualSha256;
        try {
            actualSha256 = computeSha256(file);
        } catch (Exception e) {
            return new VerificationResult(false, null, actualSize, false, "checksum", "Failed to compute SHA-256: " + e.getMessage());
        }

        boolean shaMatched = false;
        if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
            String normalizedExpected = expectedSha256.trim().toLowerCase();
            if (!actualSha256.equals(normalizedExpected)) {
                return new VerificationResult(
                        false,
                        actualSha256,
                        actualSize,
                        false,
                        "checksum",
                        "SHA-256 checksum mismatch! Expected " + normalizedExpected + ", got " + actualSha256 + ". File rejected."
                );
            }
            shaMatched = true;
        }

        // 3. Test archive integrity (first pass entry scan)
        try {
            if (isTarGz) {
                testTarStream(new GzipCompressorInputStream(new BufferedInputStream(new FileInputStream(file), 65536)));
            } else if (isTarXz) {
                testTarStream(new XZCompressorInputStream(new BufferedInputStream(new FileInputStream(file), 65536)));
            } else if (isZip) {
                testZipStream(file);
            }
        } catch (Exception e) {
            return new VerificationResult(
                    false,
                    actualSha256,
                    actualSize,
                    shaMatched,
                    "extraction",
                    "Archive integrity check failed: " + e.getMessage()
            );
        }

        String msg = shaMatched
                ? "Verified size (" + actualSize + " bytes), archive integrity, and SHA-256 checksum match."
                : "Verified size (" + actualSize + " bytes) and archive integrity. Upstream manifest did not publish a pinned SHA-256; computed " + actualSha256.substring(0, 16) + "...";

        return new VerificationResult(true, actualSha256, actualSize, shaMatched, msg);
    }

    private static void testTarStream(InputStream compressed) throws IOException {
        int entries = 0;
        try (TarArchiveInputStream tis = new TarArchiveInputStream(compressed)) {
            TarArchiveEntry entry;
            while ((entry = tis.getNextEntry()) != null) {
                if (entry.getName() == null || entry.getName().isEmpty()) {
                    throw new IOException("Corrupt TAR entry with empty name.");
                }
                entries++;
                // Read first chunk to ensure compressed stream isn't corrupt at start; full stream validation happens on extraction
                if (entries == 1 && entry.isFile()) {
                    byte[] probe = new byte[4096];
                    tis.read(probe);
                }
            }
        }
        if (entries == 0) {
            throw new IOException("Archive contains 0 entries.");
        }
    }

    private static void testZipStream(File file) throws IOException {
        int entries = 0;
        byte[] buf = new byte[16384];
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(file), 65536))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entries++;
                while (zis.read(buf) != -1) {
                    // Drain entry to verify CRC/stream integrity
                }
                zis.closeEntry();
            }
        }
        if (entries == 0) {
            throw new IOException("ZIP archive contains 0 entries.");
        }
    }
}
