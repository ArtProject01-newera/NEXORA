package com.artdesk.launcher.storage;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.provider.Settings;
import android.webkit.MimeTypeMap;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.Locale;

/**
 * Native Android storage browser & manager backed by real filesystem APIs and StatFs.
 * Enforces canonical path confinement strictly within the device's external storage root.
 */
public class ArtDeskStorageManager {

    public static final int REQ_STORAGE_PERMISSION = 2048;
    private static final int MAX_LIST_ENTRIES = 600;
    private static final int MAX_SEARCH_RESULTS = 150;
    private static final int MAX_SEARCH_DEPTH = 4;

    private final Activity activity;
    private final Context context;

    public ArtDeskStorageManager(Activity activity) {
        this.activity = activity;
        this.context = activity.getApplicationContext();
    }

    public File getStorageRoot() {
        return Environment.getExternalStorageDirectory();
    }

    public boolean hasStoragePermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Environment.isExternalStorageManager();
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean requestStoragePermission() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                if (Environment.isExternalStorageManager()) return true;
                try {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    activity.startActivity(intent);
                    return true;
                } catch (Exception e) {
                    Intent fallback = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                    activity.startActivity(fallback);
                    return true;
                }
            } else {
                List<String> needed = new ArrayList<>();
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    needed.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                }
                if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q
                        && ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
                }
                if (needed.isEmpty()) return true;
                ActivityCompat.requestPermissions(
                        activity,
                        needed.toArray(new String[0]),
                        REQ_STORAGE_PERMISSION
                );
                return true;
            }
        } catch (Exception e) {
            return false;
        }
    }

    public String getStorageInfoJson() {
        JSONObject obj = new JSONObject();
        try {
            File root = getStorageRoot();
            String rootPath = root.getCanonicalPath();
            StatFs stat = new StatFs(rootPath);
            long totalBytes = stat.getTotalBytes();
            long availableBytes = stat.getAvailableBytes();
            long usedBytes = Math.max(0L, totalBytes - availableBytes);

            obj.put("available", true);
            obj.put("rootPath", rootPath);
            obj.put("totalBytes", totalBytes);
            obj.put("freeBytes", availableBytes);
            obj.put("usedBytes", usedBytes);
            obj.put("hasPermission", hasStoragePermission());
            obj.put("needsAllFilesAccess", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R);
            obj.put("androidApiLevel", Build.VERSION.SDK_INT);

            JSONArray quick = new JSONArray();
            addQuickFolder(quick, "internal", "Internal Storage", root);
            addQuickFolder(quick, "downloads", "Download", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS));
            addQuickFolder(quick, "dcim", "DCIM", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM));
            addQuickFolder(quick, "pictures", "Pictures", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES));
            addQuickFolder(quick, "documents", "Documents", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS));
            addQuickFolder(quick, "movies", "Movies", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES));
            addQuickFolder(quick, "music", "Music", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC));
            addQuickFolder(quick, "android", "Android", new File(root, "Android"));
            obj.put("quickFolders", quick);
        } catch (Exception e) {
            try {
                obj.put("available", false);
                obj.put("error", e.getMessage() != null ? e.getMessage() : "Storage error");
            } catch (Exception ignored) {
            }
        }
        return obj.toString();
    }

    private void addQuickFolder(JSONArray arr, String key, String label, File dir) {
        if (dir == null) return;
        try {
            String canonical = dir.getCanonicalPath();
            JSONObject item = new JSONObject();
            item.put("key", key);
            item.put("label", label);
            item.put("path", canonical);
            item.put("exists", dir.exists() && dir.isDirectory());
            arr.put(item);
        } catch (Exception ignored) {
        }
    }

    /**
     * Strictly resolves and confines a requested path inside the external storage root.
     */
    private File resolveConfinedFile(String rawPath) throws IOException {
        File root = getStorageRoot();
        String rootCanonical = root.getCanonicalPath();
        if (rawPath == null || rawPath.trim().isEmpty()) {
            return new File(rootCanonical);
        }
        if (rawPath.indexOf('\0') >= 0) {
            throw new SecurityException("Invalid path");
        }
        File candidate = new File(rawPath.trim());
        String resolved = candidate.getCanonicalPath();
        if (!resolved.equals(rootCanonical) && !resolved.startsWith(rootCanonical + File.separator)) {
            throw new SecurityException("Access outside storage root is blocked");
        }
        return new File(resolved);
    }

    private boolean isValidSegmentName(String name) {
        if (name == null) return false;
        String trimmed = name.trim();
        if (trimmed.isEmpty() || ".".equals(trimmed) || "..".equals(trimmed)) return false;
        if (trimmed.contains("/") || trimmed.contains("\\") || trimmed.indexOf('\0') >= 0) return false;
        return trimmed.length() <= 200;
    }

    public String listDirectoryJson(String rawPath, boolean showHidden) {
        JSONObject res = new JSONObject();
        try {
            if (!hasStoragePermission()) {
                res.put("ok", false);
                res.put("error", "PERMISSION_REQUIRED");
                return res.toString();
            }

            File dir = resolveConfinedFile(rawPath);
            File root = getStorageRoot();
            String rootCanonical = root.getCanonicalPath();
            String dirCanonical = dir.getCanonicalPath();

            if (!dir.exists() || !dir.isDirectory()) {
                res.put("ok", false);
                res.put("error", "Directory not found");
                return res.toString();
            }

            File[] children = dir.listFiles();
            List<File> list = children != null ? new ArrayList<>(Arrays.asList(children)) : new ArrayList<>();

            Collections.sort(list, (a, b) -> {
                if (a.isDirectory() && !b.isDirectory()) return -1;
                if (!a.isDirectory() && b.isDirectory()) return 1;
                return a.getName().compareToIgnoreCase(b.getName());
            });

            JSONArray items = new JSONArray();
            int totalVisible = 0;
            boolean truncated = false;

            for (File f : list) {
                if (!showHidden && f.getName().startsWith(".")) continue;
                totalVisible += 1;
                if (items.length() >= MAX_LIST_ENTRIES) {
                    truncated = true;
                    continue;
                }
                items.put(serializeFile(f));
            }

            String parentPath = null;
            if (!dirCanonical.equals(rootCanonical)) {
                File parent = dir.getParentFile();
                if (parent != null) {
                    String parentCanonical = parent.getCanonicalPath();
                    if (parentCanonical.equals(rootCanonical)
                            || parentCanonical.startsWith(rootCanonical + File.separator)) {
                        parentPath = parentCanonical;
                    }
                }
            }

            res.put("ok", true);
            res.put("path", dirCanonical);
            res.put("rootPath", rootCanonical);
            res.put("parentPath", parentPath != null ? parentPath : JSONObject.NULL);
            res.put("items", items);
            res.put("totalCount", totalVisible);
            res.put("truncated", truncated);
        } catch (SecurityException se) {
            safePutError(res, "Access denied");
        } catch (Exception e) {
            safePutError(res, e.getMessage() != null ? e.getMessage() : "Unable to read directory");
        }
        return res.toString();
    }

    public String searchFilesJson(String query, boolean showHidden) {
        JSONObject res = new JSONObject();
        try {
            if (!hasStoragePermission()) {
                res.put("ok", false);
                res.put("error", "PERMISSION_REQUIRED");
                return res.toString();
            }
            String q = query != null ? query.trim().toLowerCase(Locale.ROOT) : "";
            if (q.isEmpty()) {
                res.put("ok", true);
                res.put("items", new JSONArray());
                return res.toString();
            }

            File root = getStorageRoot();
            String rootCanonical = root.getCanonicalPath();
            JSONArray matches = new JSONArray();

            Deque<Object[]> queue = new ArrayDeque<>();
            queue.add(new Object[]{new File(rootCanonical), 0});

            int visitedDirs = 0;
            while (!queue.isEmpty() && matches.length() < MAX_SEARCH_RESULTS && visitedDirs < 1200) {
                Object[] node = queue.poll();
                File current = (File) node[0];
                int depth = (int) node[1];
                visitedDirs += 1;

                File[] children = current.listFiles();
                if (children == null) continue;

                for (File child : children) {
                    String name = child.getName();
                    if (!showHidden && name.startsWith(".")) continue;
                    String lower = name.toLowerCase(Locale.ROOT);
                    if (lower.contains(q) && matches.length() < MAX_SEARCH_RESULTS) {
                        matches.put(serializeFile(child));
                    }
                    if (child.isDirectory() && depth < MAX_SEARCH_DEPTH) {
                        // Skip deep Android app cache trees during broad search for speed
                        String rel = child.getAbsolutePath();
                        if (rel.contains("/Android/data") || rel.contains("/Android/obb")) {
                            continue;
                        }
                        queue.add(new Object[]{child, depth + 1});
                    }
                }
            }

            res.put("ok", true);
            res.put("items", matches);
        } catch (Exception e) {
            safePutError(res, e.getMessage() != null ? e.getMessage() : "Search failed");
        }
        return res.toString();
    }

    public boolean createFolder(String parentPath, String name) {
        if (!hasStoragePermission() || !isValidSegmentName(name)) return false;
        try {
            File parent = resolveConfinedFile(parentPath);
            if (!parent.exists() || !parent.isDirectory()) return false;
            File target = resolveConfinedFile(new File(parent, name.trim()).getPath());
            return !target.exists() && target.mkdirs();
        } catch (Exception e) {
            return false;
        }
    }

    public boolean renameEntry(String rawPath, String newName) {
        if (!hasStoragePermission() || !isValidSegmentName(newName)) return false;
        try {
            File root = getStorageRoot();
            File source = resolveConfinedFile(rawPath);
            if (source.getCanonicalPath().equals(root.getCanonicalPath())) return false;
            if (!source.exists()) return false;
            File parent = source.getParentFile();
            if (parent == null) return false;
            File dest = resolveConfinedFile(new File(parent, newName.trim()).getPath());
            return !dest.exists() && source.renameTo(dest);
        } catch (Exception e) {
            return false;
        }
    }

    public boolean deleteEntry(String rawPath) {
        if (!hasStoragePermission()) return false;
        try {
            File root = getStorageRoot();
            File target = resolveConfinedFile(rawPath);
            if (target.getCanonicalPath().equals(root.getCanonicalPath())) return false;
            if (!target.exists()) return false;
            return deleteRecursively(target);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean deleteRecursively(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    if (!deleteRecursively(child)) return false;
                }
            }
        }
        return file.delete();
    }

    public boolean openFile(String rawPath) {
        if (!hasStoragePermission()) return false;
        try {
            File file = resolveConfinedFile(rawPath);
            if (!file.exists() || file.isDirectory()) return false;
            String authority = context.getPackageName() + ".fileprovider";
            Uri contentUri = FileProvider.getUriForFile(context, authority, file);
            String mime = getMimeType(file.getName());

            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, mime);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(Intent.createChooser(intent, "Buka dengan"));
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean shareFile(String rawPath) {
        if (!hasStoragePermission()) return false;
        try {
            File file = resolveConfinedFile(rawPath);
            if (!file.exists() || file.isDirectory()) return false;
            String authority = context.getPackageName() + ".fileprovider";
            Uri contentUri = FileProvider.getUriForFile(context, authority, file);
            String mime = getMimeType(file.getName());

            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType(mime);
            share.putExtra(Intent.EXTRA_STREAM, contentUri);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(share, "Bagikan file");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private JSONObject serializeFile(File f) throws Exception {
        JSONObject item = new JSONObject();
        boolean isDir = f.isDirectory();
        String name = f.getName();
        item.put("name", name);
        item.put("path", f.getCanonicalPath());
        item.put("isDirectory", isDir);
        item.put("size", isDir ? 0L : Math.max(0L, f.length()));
        item.put("lastModified", f.lastModified());
        item.put("hidden", name.startsWith("."));
        item.put("writable", f.canWrite());

        if (isDir) {
            item.put("fileType", "folder");
            item.put("mimeType", "inode/directory");
            String[] names = f.list();
            item.put("childCount", names != null ? names.length : 0);
        } else {
            String ext = getExtension(name);
            String mime = getMimeType(name);
            item.put("extension", ext);
            item.put("mimeType", mime);
            item.put("fileType", classifyFileType(ext, mime));
        }
        return item;
    }

    private String getExtension(String name) {
        int idx = name.lastIndexOf('.');
        if (idx < 0 || idx == name.length() - 1) return "";
        return name.substring(idx + 1).toLowerCase(Locale.ROOT);
    }

    private String getMimeType(String name) {
        String ext = getExtension(name);
        if (!ext.isEmpty()) {
            String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (guessed != null) return guessed;
        }
        return "*/*";
    }

    private String classifyFileType(String ext, String mime) {
        if (mime.startsWith("image/") || ext.matches("jpg|jpeg|png|gif|webp|bmp|svg|heic")) return "image";
        if (mime.startsWith("video/") || ext.matches("mp4|mkv|webm|mov|avi|3gp|m4v")) return "video";
        if (mime.startsWith("audio/") || ext.matches("mp3|wav|flac|ogg|m4a|aac|opus")) return "audio";
        if ("apk".equals(ext)) return "apk";
        if (ext.matches("zip|rar|7z|tar|gz|xz|bz2")) return "archive";
        if (ext.matches("pdf|txt|md|doc|docx|xls|xlsx|ppt|pptx|csv|json|xml|html|log")) return "document";
        return "other";
    }

    private void safePutError(JSONObject obj, String message) {
        try {
            obj.put("ok", false);
            obj.put("error", message);
        } catch (Exception ignored) {
        }
    }
}
