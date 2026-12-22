package com.xdvae.branchstock;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/** Shows the web app and gives it the few things a page can't do itself: pick files, save files, install updates. */
public class MainActivity extends Activity {
    // Reserved by Google for in-app content, so it never reaches the internet
    private static final String HOST = "appassets.androidplatform.net";
    private static final String RELEASES = "https://github.com/xdvae/branch-stock/releases/download/";
    private static final String INSTALLED = "com.xdvae.branchstock.INSTALL_STATUS";
    private static final int PICK = 1, CREATE = 2;

    private WebView web;
    private View top, bottom;
    private ValueCallback<Uri[]> picking;
    private byte[] unsaved;
    private String unsavedName;
    private volatile boolean updating;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        top = new View(this);
        top.setBackgroundColor(getColor(R.color.pine));
        bottom = new View(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.page));
        root.addView(top, new LinearLayout.LayoutParams(-1, 0));
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(bottom, new LinearLayout.LayoutParams(-1, 0));
        setContentView(root);
        drawBehindBars(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Files());
        web.addJavascriptInterface(new Bridge(), "BranchStockNative");
        listenForInstall();
        web.loadUrl("https://" + HOST + "/index.html");
    }

    /** Status bar in the header's green, page above the navigation bar and the keyboard. */
    @SuppressWarnings("deprecation")
    private void drawBehindBars(View root) {
        int light = Build.VERSION.SDK_INT >= 27 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0;
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | light);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int t, b, l, r;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets keys = in.getInsets(WindowInsets.Type.ime());
                t = bars.top; l = bars.left; r = bars.right; b = Math.max(bars.bottom, keys.bottom);
            } else {
                t = in.getSystemWindowInsetTop(); b = in.getSystemWindowInsetBottom(); l = in.getSystemWindowInsetLeft(); r = in.getSystemWindowInsetRight();
            }
            height(top, t);
            height(bottom, b);
            v.setPadding(l, 0, r, 0);
            return in;
        });
    }

    private static void height(View v, int px) {
        if (v.getLayoutParams().height == px) return;
        v.getLayoutParams().height = px;
        v.requestLayout();
    }

    /** Calls a function of window.BranchStockApp with plain values. */
    private void tell(String fn, Object... args) {
        StringBuilder js = new StringBuilder("window.BranchStockApp&&BranchStockApp.").append(fn).append('(');
        for (int i = 0; i < args.length; i++) {
            if (i > 0) js.append(',');
            js.append(args[i] instanceof Number ? args[i].toString() : JSONObject.quote(String.valueOf(args[i])));
        }
        runOnUiThread(() -> web.evaluateJavascript(js.append(')').toString(), null));
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.BranchStockApp?BranchStockApp.back():false", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(installStatus);
        web.destroy();
        super.onDestroy();
    }

    /* ---------- the page ---------- */

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            try {
                if ("/index.html".equals(u.getPath())) return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
            } catch (IOException ignored) { }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
            return !HOST.equals(req.getUrl().getHost());
        }
    }

    /* ---------- choosing a file ---------- */

    private class Files extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            // Any type: phones label the same Excel file in many ways. The app checks the content itself.
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            try {
                startActivityForResult(i, PICK);
            } catch (ActivityNotFoundException e) {
                picking = null;
                tell("message", "No file app found on this phone.");
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK && picking != null) {
            picking.onReceiveValue(uri == null ? null : new Uri[]{uri});
            picking = null;
        } else if (code == CREATE && unsaved != null) {
            if (uri != null) write(uri, unsaved, unsavedName);
            unsaved = null;
        }
    }

    /* ---------- saving a file ---------- */

    private void write(Uri uri, byte[] bytes, String name) {
        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            out.write(bytes);
        } catch (IOException | NullPointerException e) {
            tell("message", "Couldn't save the file. Check the free space on the phone.");
            return;
        }
        tell("saved", name, uri);
    }

    private void saveToDownloads(String name, String type, byte[] bytes) {
        if (Build.VERSION.SDK_INT < 29) {       // older phones: ask where to put it
            unsaved = bytes;
            unsavedName = name;
            runOnUiThread(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), CREATE));
            return;
        }
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, type);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (uri == null) tell("message", "Couldn't save the file on this phone.");
        else write(uri, bytes, name);
    }

    private void send(String uri, boolean share) {
        Uri u = Uri.parse(uri);
        if (!"content".equals(u.getScheme())) return;
        String type = getContentResolver().getType(u);
        Intent i = share ? new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, u) : new Intent(Intent.ACTION_VIEW).setDataAndType(u, type);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (share) i.setClipData(android.content.ClipData.newRawUri("", u));
        runOnUiThread(() -> {
            try {
                startActivity(share ? Intent.createChooser(i, null) : i);
            } catch (ActivityNotFoundException e) {
                tell("message", "No app on this phone can open Excel files. Use Share instead.");
            }
        });
    }

    /* ---------- updates ---------- */

    private void downloadUpdate(String url, String sha256) {
        PackageInstaller installer = getPackageManager().getPackageInstaller();
        int id = -1;
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            long size = c.getContentLengthLong(), got = 0;
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(getPackageName());      // can only ever replace this app
            id = installer.createSession(p);
            try (PackageInstaller.Session session = installer.openSession(id)) {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("app", 0, size > 0 ? size : -1)) {
                    byte[] buf = new byte[65536];
                    int n, shown = -1;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        md.update(buf, 0, n);
                        got += n;
                        int pct = size > 0 ? (int) (100 * got / size) : 0;
                        if (pct != shown) tell("progress", shown = pct);
                    }
                    session.fsync(out);
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                if ((size > 0 && got != size) || (!sha256.isEmpty() && !sha256.equalsIgnoreCase(hex.toString()))) throw new IOException("Incomplete download");
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                session.commit(PendingIntent.getBroadcast(this, id, new Intent(INSTALLED).setPackage(getPackageName()), flags).getIntentSender());
            }
        } catch (Exception e) {
            if (id != -1) try { installer.abandonSession(id); } catch (Exception ignored) { }
            tell("updateFailed", "The download didn't finish. Check the internet connection and try again.");
        } finally {
            updating = false;
        }
    }

    private final BroadcastReceiver installStatus = new BroadcastReceiver() {
        @Override
        @SuppressWarnings("deprecation")
        public void onReceive(Context c, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (ask != null) startActivity(ask);
                tell("updateReady");
            } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
                tell("updateReady");
            } else if (status != PackageInstaller.STATUS_SUCCESS) {
                tell("updateFailed", status == PackageInstaller.STATUS_FAILURE_STORAGE ? "Not enough free space on the phone for the update." : "Android couldn't install the update. Try again.");
            }
        }
    };

    private void listenForInstall() {
        IntentFilter f = new IntentFilter(INSTALLED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(installStatus, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(installStatus, f);
    }

    /* ---------- what the page can ask for ---------- */

    private class Bridge {
        @JavascriptInterface
        public void save(String name, String type, String base64) {
            saveToDownloads(name.replaceAll("[\\\\/:*?\"<>|]", "_"), type, Base64.decode(base64, Base64.DEFAULT));
        }

        @JavascriptInterface
        public void share(String uri) { send(uri, true); }

        @JavascriptInterface
        public void open(String uri) { send(uri, false); }

        @JavascriptInterface
        public void update(String url, String sha256) {
            if (!url.startsWith(RELEASES)) { tell("updateFailed", "That update link isn't from the app's own page."); return; }
            if (!getPackageManager().canRequestPackageInstalls()) {
                tell("updateFailed", "Switch on \"Allow from this source\" for Branch Stock, come back and press Try again.");
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                return;
            }
            if (updating) return;
            updating = true;
            new Thread(() -> downloadUpdate(url, sha256)).start();
        }
    }
}
