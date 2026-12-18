package io.venomeum.wallet;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.media.AudioAttributes;
import android.content.pm.PackageManager;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.CancellationSignal;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.view.WindowManager;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Venomeum Wallet Android shell.
 * Native side hosts the wallet WebView plus up to {@link #MAX_TABS} dapp
 * browser tabs (one WebView each, own history), and wraps the (already
 * password-encrypted) vault blob with an Android Keystore key before it
 * touches app-private storage:
 *  - wallet WebView: https://appassets.androidplatform.net/assets/
 *    index.html via in-app asset server (v0.5.6; file/content access
 *    OFF — the old file:// origin is only read once by the hidden
 *    localStorage migration view on first v0.5.4 launch)
 *  - dapp tabs: https pages with assets/provider.js injected
 *    (window.ethereum EIP-1193 + EIP-6963). Dapp requests cross the
 *    per-tab VenomeumDapp bridge to native, which forwards them to the
 *    wallet page (window.__vwDappRequest) for approval; the wallet page
 *    answers via VenomeumNative.dappRespondTab, so a response only ever
 *    reaches the tab that asked. Origin is taken from that tab's WebView
 *    URL by native, never from page-supplied data. Provider permissions
 *    stay per-origin in the wallet page. Keys/seed never enter a dapp tab.
 * Tabs (id/url/title + active id) persist in SharedPreferences and are
 * restored on reopen; only the active tab loads immediately, the rest
 * load on first switch.
 */
public class MainActivity extends Activity {
    static final int MAX_TABS = 8;
    private static final String NEW_TAB_URL = "about:blank";
    private static final String NEW_TAB_BASE = "https://new-tab.venomeum.invalid/";
    private static final String PREFS = "vw_browser";
    private static final String KEY_TABS = "tabs_json";
    private static final String KEY_ACTIVE = "active_tab_id";
    // v0.3.2 one-time ghost-tab clear: pre-fix builds could persist tabs
    // the wallet page could not see (see tabsJson), leaving invisible
    // tabs occupying all 8 slots. First v0.3.2 launch starts at 0/8.
    private static final String KEY_TABS_GHOST_CLEARED = "tabs_ghost_cleared_v032";
    private static final String KEY_FAVORITES = "favorites_json";
    private static final String KEY_HISTORY = "history_json";
    private static final String KEY_SEARCH = "search_engine";
    private static final String KEY_DESKTOP = "desktop_mode";
    private static final String KEY_ALIAS = "venomeum_vault_wrap";
    private static final String VAULT_FILE = "vault.bin";
    private static final String BIO_PREFIX = "venomeum_bio_";
    // v0.5.4: wallet UI origin (WebViewAssetLoader). Settings/contacts/
    // permissions/claim-log lived in localStorage under the old file://
    // origin; the encrypted vault itself is native (vault.bin) and is
    // NOT origin-bound, so no seed re-import is ever needed.
    static final String WALLET_URL =
            "https://appassets.androidplatform.net/assets/index.html";
    private static final String KEY_ORIGIN_MIGRATED = "origin_migrated_v054";
    private WebView migrationView;
    private boolean migrationDumped = false;
    private String pendingRestoreJson = null;
    private boolean restoreApplied = false;

    private WebView webView;                 // wallet UI
    private LinearLayout browserLayout;      // omnibox + dapp container
    private EditText addressBar;
    private Button statusBtn;                // ● label pill (per-site)
    private Button reloadBtn;
    private Button tabCountBtn;
    // Browser status pushed by the wallet page (public data only):
    // label (.vmh or 0x68...1932), accounts, connected origins, mode.
    private volatile boolean statusUnlocked = false;
    private volatile String statusLabel = "Wallet";
    private volatile String statusMode = "testnet";
    private volatile String statusChain = "";
    private volatile JSONArray statusAccounts = new JSONArray();
    private volatile java.util.Set<String> statusConnectedOrigins =
            new java.util.HashSet<>();
    private FrameLayout dappContainer;
    // v0.5.1 DRIP Queue bar (native, visible over dapp tab)
    private LinearLayout dripQueueBar;
    private TextView dripQueueLabel;
    private volatile String faucetAutofillAddress = "";
    private volatile String faucetAutofillHost = "";
    private String providerJs = "";
    private boolean dappVisible = false;
    // v0.4.4 scoped FLAG_SECURE: only sensitive wallet screens
    // (seed/backup, PIN/password entry) block screenshots; normal
    // screens and dapp tabs allow them. Starts true (fail-safe)
    // until the wallet page reports its first screen state.
    private volatile boolean secureScreenWanted = true;

    private void applySecureFlag() {
        runOnUiThread(() -> {
            if (secureScreenWanted && !dappVisible) {
                getWindow().addFlags(
                        WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                getWindow().clearFlags(
                        WindowManager.LayoutParams.FLAG_SECURE);
            }
        });
    }
    private boolean biometricActive = false;

    private static class Tab {
        final String id;
        WebView view;        // created lazily on first show
        String url;
        // v0.4.3 F5: last COMMITTED url (onPageCommitVisible /
        // onPageFinished). tabOrigin() reads this, never the pending
        // t.url, so a navigation in flight cannot relabel requests
        // from the still-committed page with the next page's origin.
        volatile String committedUrl;
        String title = "";
        boolean loaded = false;
        boolean loading = false;
        Bitmap favicon = null;
        Tab(String id, String url) { this.id = id; this.url = url; this.committedUrl = url; }
    }

    // SINGLE SOURCE OF TRUTH for browser tabs (v0.3.2): this native list.
    // Bridge methods run on a JavaBridge thread, UI callbacks on the main
    // thread — every access goes through tabsLock / snapshotTabs(), and
    // NOTHING here may call WebView methods (e.g. view.getUrl()) off the
    // UI thread: Android throws, which previously made tabsJson() return
    // an empty list (wallet showed 0/8) while 8 ghost tabs blocked every
    // new tab, and persistTabs() silently kept the stale ghost list.
    // Tab.url (maintained by UI-thread navigation callbacks) is the
    // authoritative URL everywhere.
    private final List<Tab> tabs = new ArrayList<>();
    private final Object tabsLock = new Object();
    private volatile String activeTabId = null;

    private List<Tab> snapshotTabs() {
        synchronized (tabsLock) { return new ArrayList<>(tabs); }
    }
    private int tabCount() {
        synchronized (tabsLock) { return tabs.size(); }
    }
    // v0.3.1 background sync: 15-min tick while process lives; the JS
    // side checks the user toggle and uses public addresses only.
    private final android.os.Handler syncHandler =
            new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean appPaused = false;
    private final Runnable bgSyncTick = new Runnable() {
        @Override public void run() {
            if (appPaused && webView != null) {
                webView.evaluateJavascript(
                        "window.__vwBackgroundSync && window.__vwBackgroundSync()", null);
            }
            syncHandler.postDelayed(this, 15 * 60 * 1000L);
        }
    };

    private String pendingDeepLink = null;

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String target = intent == null ? null
                : intent.getStringExtra("vw_deep_link");
        if (target != null) deliverDeepLink(target);
    }

    private void deliverDeepLink(String target) {
        if (!"faucets".equals(target) && !"activity".equals(target)
                && !"releases".equals(target)) return;
        pendingDeepLink = target;
        // Wallet page may still be loading/locked; JS no-ops when
        // locked and the extra is re-delivered on foreground.
        notifyWallet("window.__vwDeepLink && window.__vwDeepLink("
                + JSONObject.quote(target) + ")");
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getIntent() != null) {
            pendingDeepLink = getIntent().getStringExtra("vw_deep_link");
        }
        // v0.4.4: FLAG_SECURE scoped to sensitive screens only
        // (seed/backup reveal, PIN/password entry) via the
        // VenomeumNative.setSecureScreen bridge toggle; normal
        // screens allow screenshots so users can report bugs.
        // Fail-safe: secure until the wallet page reports state.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE);
        providerJs = readAsset("provider.js");

        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // v0.5.4 file-access patch: wallet assets load over the
        // WebViewAssetLoader https origin; file and content access are
        // explicitly OFF (incl. the deprecated file-URL escapes).
        // Cross-origin https APIs that send no CORS headers (e.g. the
        // Zcash faucet) go through the wallet-only native httpRequest
        // bridge fallback instead of universal file access.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        // v0.3.1 steady UI: wallet page is locked to device width —
        // no wide viewport, no pinch/double-tap zoom, no sideways scroll.
        s.setUseWideViewPort(false);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(WebView.OVER_SCROLL_IF_CONTENT_SCROLLS);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                // Serve wallet assets from the APK under the
                // appassets origin; everything else goes to network.
                return serveWalletAsset(request.getUrl());
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                applyPendingRestore(view, url);
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl() == null ? "" : request.getUrl().toString();
                if (url.startsWith("https://appassets.androidplatform.net/")
                        || url.startsWith("about:")) return false;
                if (url.startsWith("https://") || url.startsWith("http://")) {
                    // Explorer / external links open in a NEW browser tab
                    // (max 8); the wallet UI itself never navigates away.
                    String target = url.startsWith("http://")
                            ? "https://" + url.substring(7) : url;
                    createTab(target, true); // limit toast fires inside createTab, once
                    return true;
                }
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // Camera for QR scan: wallet page only, video capture only.
                String origin = String.valueOf(request.getOrigin());
                boolean walletPage = origin.startsWith(
                        "https://appassets.androidplatform.net");
                if (walletPage && checkSelfPermission(Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED) {
                    String[] wanted = request.getResources();
                    for (String r : wanted) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                            request.grant(new String[]{r});
                            return;
                        }
                    }
                }
                request.deny();
            }
        });
        webView.addJavascriptInterface(new Bridge(), "VenomeumNative");

        // Browser chrome (v0.3.6, Chrome-style): ONE omnibox row —
        // [● status | URL/search pill] ⟳ reload  [tab count]  ⋮ overflow.
        // No tab strip, no second button row; tabs live in the switcher
        // sheet behind the count, everything else in the ⋮ menu, and the
        // dapp viewport below is edge-to-edge.
        browserLayout = new LinearLayout(this);
        browserLayout.setOrientation(LinearLayout.VERTICAL);
        browserLayout.setBackgroundColor(Color.BLACK);

        LinearLayout omni = new LinearLayout(this);
        omni.setOrientation(LinearLayout.HORIZONTAL);
        omni.setGravity(Gravity.CENTER_VERTICAL);
        omni.setBackgroundColor(Color.BLACK);
        omni.setPadding(dp(8), dp(6), dp(4), dp(6));

        LinearLayout pill = new LinearLayout(this);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setBackground(roundedBg(Color.rgb(38, 38, 38), 24, 0, 0));
        pill.setPadding(dp(4), 0, dp(8), 0);

        statusBtn = new Button(this);
        statusBtn.setText("○ Wallet");
        statusBtn.setAllCaps(false);
        statusBtn.setTextSize(13);
        statusBtn.setTextColor(Color.rgb(170, 170, 170));
        statusBtn.setBackgroundColor(Color.TRANSPARENT);
        statusBtn.setPadding(dp(10), dp(8), dp(8), dp(8));
        statusBtn.setContentDescription("Site connection and account");
        statusBtn.setOnClickListener(v -> showWalletSwitcher());
        pill.addView(statusBtn);

        View divider = new View(this);
        divider.setBackgroundColor(Color.rgb(70, 70, 70));
        pill.addView(divider, new LinearLayout.LayoutParams(dp(1), dp(20)));

        addressBar = new EditText(this);
        addressBar.setHint("Search or type URL");
        addressBar.setSingleLine(true);
        addressBar.setTextColor(Color.WHITE);
        addressBar.setHintTextColor(Color.rgb(150, 150, 150));
        addressBar.setTextSize(15);
        addressBar.setBackgroundColor(Color.TRANSPARENT);
        addressBar.setPadding(dp(10), dp(8), dp(4), dp(8));
        addressBar.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType.TYPE_TEXT_VARIATION_URI
                | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        addressBar.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_GO);
        addressBar.setOnEditorActionListener((v, actionId, event) -> {
            navigateActiveTab(addressBar.getText().toString());
            addressBar.clearFocus();
            return true;
        });
        addressBar.setOnFocusChangeListener((v, hasFocus) -> {
            // Chrome-style: domain at rest, full URL while editing.
            Tab t = activeTab();
            String url = (t == null || isBlankUrl(t.url)) ? "" : t.url;
            if (hasFocus) {
                addressBar.setText(url);
                addressBar.selectAll();
            } else {
                syncAddressBar();
            }
        });
        pill.addView(addressBar, new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        omni.addView(pill, new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        reloadBtn = omniButton("⟳", "Reload");
        reloadBtn.setOnClickListener(v -> {
            Tab t = activeTab();
            if (t != null && t.loading && t.view != null) t.view.stopLoading();
            else refreshActiveTab();
        });
        omni.addView(reloadBtn);

        tabCountBtn = new Button(this);
        tabCountBtn.setText("0");
        tabCountBtn.setAllCaps(false);
        tabCountBtn.setTextSize(14);
        tabCountBtn.setTextColor(Color.WHITE);
        tabCountBtn.setBackground(roundedBg(Color.TRANSPARENT, 6,
                Color.rgb(170, 170, 170), 2));
        tabCountBtn.setPadding(dp(10), dp(4), dp(10), dp(4));
        tabCountBtn.setMinWidth(dp(40));
        tabCountBtn.setContentDescription("Tab switcher");
        tabCountBtn.setOnClickListener(v -> showTabSwitcher());
        LinearLayout.LayoutParams tcLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        tcLp.setMargins(dp(4), 0, dp(2), 0);
        tabCountBtn.setLayoutParams(tcLp);
        omni.addView(tabCountBtn);

        Button menuBtn = omniButton("⋮", "Browser menu");
        menuBtn.setOnClickListener(v -> showBrowserMenu());
        omni.addView(menuBtn);

        browserLayout.addView(omni, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        // v0.5.1 DRIP Queue bar: step label + Next/Skip/Stop. The user
        // does every captcha/human check himself in the page; this bar
        // only advances the queue. Never solves captcha, never signs.
        dripQueueBar = new LinearLayout(this);
        dripQueueBar.setOrientation(LinearLayout.HORIZONTAL);
        dripQueueBar.setGravity(Gravity.CENTER_VERTICAL);
        dripQueueBar.setBackgroundColor(Color.rgb(10, 10, 10));
        dripQueueBar.setPadding(dp(8), dp(6), dp(4), dp(6));
        dripQueueLabel = new TextView(this);
        dripQueueLabel.setTextColor(Color.WHITE);
        dripQueueLabel.setTextSize(13);
        dripQueueBar.addView(dripQueueLabel, new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        String[][] qbtns = {{"Done \u2713 Next \u2192", "next"},
                {"Skip", "skip"}, {"Stop", "stop"}};
        for (String[] qb : qbtns) {
            Button b = new Button(this);
            b.setText(qb[0]); b.setAllCaps(false); b.setTextSize(13);
            b.setTextColor(Color.WHITE);
            b.setBackground(roundedBg(Color.rgb(38, 38, 38), 18, 0, 0));
            b.setPadding(dp(10), dp(6), dp(10), dp(6));
            final String action = qb[1];
            b.setOnClickListener(v -> notifyWallet(
                    "window.__vwDripQueueAction && window.__vwDripQueueAction("
                    + JSONObject.quote(action) + ")"));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.setMargins(dp(4), 0, 0, 0);
            dripQueueBar.addView(b, lp);
        }
        dripQueueBar.setVisibility(View.GONE);
        browserLayout.addView(dripQueueBar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        dappContainer = new FrameLayout(this);
        browserLayout.addView(dappContainer, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        FrameLayout root = new FrameLayout(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(browserLayout, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        browserLayout.setVisibility(View.GONE);
        setContentView(root);
        syncHandler.postDelayed(bgSyncTick, 15 * 60 * 1000L);

        restoreTabs();
        refreshTabBar();
        loadWalletWithMigration();
    }


    // ---- v0.5.4 origin migration (file:// -> appassets https) ----
    // The encrypted vault is native (vault.bin, Keystore-wrapped) and
    // unaffected. Only localStorage (settings, contacts, permissions,
    // faucet/airdrop state) is origin-bound. On first v0.5.4 launch a
    // hidden, bridge-less WebView loads the exact old URL once, dumps
    // localStorage in memory (never logged, never written to native
    // storage; vw_vault excluded — native vault is authoritative),
    // and the wallet page restores missing keys under the new origin
    // then reloads once so boot reads them. Old-origin data is left
    // untouched as fallback; the done-flag is set only after the
    // restore count verifies, so any failure retries next launch.

    // v0.5.6 crash fix: v0.5.4/v0.5.5 vendored a WebViewAssetLoader
    // subset jar missing androidx.core.util.Pair,
    // androidx.webkit.internal.MimeUtil and ApiHelperForN, so
    // onCreate died with NoClassDefFoundError on launch. Serve the
    // same appassets origin ourselves (origin unchanged, so
    // localStorage/vault/migration state carry over untouched).
    private WebResourceResponse serveWalletAsset(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme())
                || !"appassets.androidplatform.net".equals(uri.getHost())) {
            return null;
        }
        String path = uri.getPath();
        if (path == null || !path.startsWith("/assets/")) return null;
        String name = path.substring("/assets/".length());
        // Flat asset names only: no traversal, no subdirectories.
        if (name.isEmpty() || name.contains("/") || name.contains("\\")
                || name.contains("..")) {
            return new WebResourceResponse("text/plain", "utf-8", 404,
                    "Not Found", null,
                    new java.io.ByteArrayInputStream(new byte[0]));
        }
        String mime = "application/octet-stream";
        if (name.endsWith(".html")) mime = "text/html";
        else if (name.endsWith(".js")) mime = "text/javascript";
        else if (name.endsWith(".css")) mime = "text/css";
        else if (name.endsWith(".json")) mime = "application/json";
        else if (name.endsWith(".jpg") || name.endsWith(".jpeg")) mime = "image/jpeg";
        else if (name.endsWith(".png")) mime = "image/png";
        else if (name.endsWith(".svg")) mime = "image/svg+xml";
        else if (name.endsWith(".woff2")) mime = "font/woff2";
        try {
            InputStream in = getAssets().open(name);
            java.util.Map<String, String> headers =
                    new java.util.HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(mime, "utf-8", 200, "OK",
                    headers, in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404,
                    "Not Found", null,
                    new java.io.ByteArrayInputStream(new byte[0]));
        }
    }

    private void loadWalletWithMigration() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_ORIGIN_MIGRATED, false)) {
            webView.loadUrl(WALLET_URL);
            return;
        }
        migrationView = new WebView(this);
        WebSettings ms = migrationView.getSettings();
        ms.setJavaScriptEnabled(true);
        ms.setDomStorageEnabled(true);
        // File access ON only inside this throwaway hidden view so it
        // can read the old origin; it has NO JavascriptInterface
        // bridge, blocks all navigation away, and is destroyed after
        // the dump. Wallet + dapp WebViews keep file access OFF.
        ms.setAllowFileAccess(true);
        ms.setAllowContentAccess(false);
        ms.setAllowFileAccessFromFileURLs(false);
        ms.setAllowUniversalAccessFromFileURLs(false);
        migrationView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                return true; // migration view never navigates
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                dumpOldLocalStorage(view);
            }
        });
        // Fallback: never strand the user on a black screen. If the
        // dump has not completed in 8s, load the wallet anyway and
        // retry migration next launch (flag stays unset).
        syncHandler.postDelayed(() -> {
            if (!migrationDumped) {
                destroyMigrationView();
                if (webView.getUrl() == null) webView.loadUrl(WALLET_URL);
            }
        }, 8000);
        migrationView.loadUrl("file:///android_asset/index.html");
    }

    private void destroyMigrationView() {
        if (migrationView != null) {
            try { migrationView.stopLoading(); migrationView.destroy(); }
            catch (Exception ignored) {}
            migrationView = null;
        }
    }

    private void dumpOldLocalStorage(WebView view) {
        if (migrationDumped) return;
        String js = "(function(){try{var d={},n=0,h=5381;"
            + "for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);"
            + "if(!k||k==='vw_vault')continue;var v=localStorage.getItem(k);"
            + "if(v===null)continue;d[k]=v;n++;"
            + "var t=k+'='+v;for(var j=0;j<t.length;j++)"
            + "h=((h<<5)+h+t.charCodeAt(j))|0;}"
            + "return JSON.stringify({count:n,hash:h,data:d});"
            + "}catch(e){return '';}})()";
        view.evaluateJavascript(js, value -> {
            if (migrationDumped) return;
            migrationDumped = true;
            destroyMigrationView();
            try {
                // evaluateJavascript returns a JSON-encoded string.
                String json = new org.json.JSONTokener(value)
                        .nextValue().toString();
                JSONObject dump = new JSONObject(json);
                if (dump.optInt("count", -1) >= 0
                        && dump.optJSONObject("data") != null) {
                    pendingRestoreJson = json;
                }
            } catch (Exception ignored) {
                pendingRestoreJson = null; // retry next launch
            }
            webView.loadUrl(WALLET_URL);
        });
    }

    private void applyPendingRestore(WebView view, String url) {
        if (pendingRestoreJson == null || restoreApplied) return;
        if (url == null || !url.startsWith(
                "https://appassets.androidplatform.net/")) return;
        restoreApplied = true;
        String js = "(function(){try{var dump="
            + pendingRestoreJson + ";var restored=0,skipped=0;"
            + "for(var k in dump.data){"
            + "if(localStorage.getItem(k)===null){"
            + "localStorage.setItem(k,dump.data[k]);restored++;}"
            + "else skipped++;}"
            + "return restored+':'+skipped+':'+dump.count;"
            + "}catch(e){return 'err';}})()";
        pendingRestoreJson = null;
        view.evaluateJavascript(js, value -> {
            try {
                String result = new org.json.JSONTokener(value)
                        .nextValue().toString();
                String[] parts = result.split(":");
                int restored = Integer.parseInt(parts[0]);
                int skipped = Integer.parseInt(parts[1]);
                int count = Integer.parseInt(parts[2]);
                if (restored + skipped == count) {
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                            .putBoolean(KEY_ORIGIN_MIGRATED, true).apply();
                    if (restored > 0) webView.reload();
                }
                // Mismatch: flag stays unset, retry next launch;
                // merge-only restore never overwrites newer data.
            } catch (Exception ignored) {}
        });
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable roundedBg(int fill, int radiusDp,
                                       int strokeColor, int strokeDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(radiusDp));
        if (strokeDp > 0) g.setStroke(dp(strokeDp), strokeColor);
        return g;
    }

    private Button omniButton(String text, String description) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTextSize(19);
        b.setBackgroundColor(Color.TRANSPARENT);
        b.setPadding(dp(10), dp(6), dp(10), dp(6));
        b.setMinWidth(dp(42));
        b.setContentDescription(description);
        return b;
    }

    private String readAsset(String name) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(
                getAssets().open(name), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) sb.append(line).append('\n');
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private void injectProvider(WebView view) {
        if (providerJs.isEmpty()) return;
        view.evaluateJavascript(providerJs, null);
    }

    /** v0.5.1 faucet address autofill: public receive address only,
     *  host-pinned, fills address input + input/change events.
     *  Never clicks, submits, solves captcha, or signs. */
    private void injectFaucetAutofill(WebView view, String url) {
        String addr = faucetAutofillAddress, host = faucetAutofillHost;
        if (addr == null || addr.isEmpty() || host == null || host.isEmpty()) return;
        try {
            String pageHost = Uri.parse(url == null ? "" : url).getHost();
            if (!host.equals(pageHost)) return;
        } catch (Exception e) { return; }
        String js = "(function(){try{var addr=" + JSONObject.quote(addr) + ";"
            + "var els=[].slice.call(document.querySelectorAll('input'));"
            + "var cand=els.filter(function(el){var t=(el.type||'text').toLowerCase();"
            + "if(['text','search','url',''].indexOf(t)<0)return false;"
            + "var hint=((el.placeholder||'')+' '+(el.name||'')+' '+(el.id||'')+' '+"
            + "(el.getAttribute('aria-label')||'')).toLowerCase();"
            + "return /address|wallet|recipient|account/.test(hint);});"
            + "var el=cand[0]||els.filter(function(e){return (e.type||'text')==='text'&&!e.value;})[0];"
            + "if(!el)return false;el.focus();"
            + "var setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value');"
            + "if(setter&&setter.set)setter.set.call(el,addr);else el.value=addr;"
            + "el.dispatchEvent(new Event('input',{bubbles:true}));"
            + "el.dispatchEvent(new Event('change',{bubbles:true}));return true;"
            + "}catch(e){return false;}})();";
        view.evaluateJavascript(js, null);
        // SPA faucets render the form late: retry twice, same host pin.
        view.postDelayed(() -> injectFaucetAutofillOnce(view, url, js), 1500);
        view.postDelayed(() -> injectFaucetAutofillOnce(view, url, js), 3500);
    }
    private void injectFaucetAutofillOnce(WebView view, String url, String js) {
        try {
            String pageHost = Uri.parse(url == null ? "" : url).getHost();
            if (faucetAutofillHost.equals(pageHost)) view.evaluateJavascript(js, null);
        } catch (Exception ignored) { }
    }

    // ---------- tabs ----------

    private Tab findTab(String id) {
        if (id == null) return null;
        for (Tab t : snapshotTabs()) if (t.id.equals(id)) return t;
        return null;
    }

    private Tab activeTab() { return findTab(activeTabId); }

    private void restoreTabs() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_TABS_GHOST_CLEARED, false)) {
            // One-time v0.3.2 migration: drop any pre-fix persisted tabs
            // (they may be invisible ghosts) so the browser starts 0/8
            // and + New tab works immediately after updating.
            prefs.edit().remove(KEY_TABS).remove(KEY_ACTIVE)
                    .putBoolean(KEY_TABS_GHOST_CLEARED, true).apply();
            return;
        }
        java.util.Set<String> seenIds = new java.util.HashSet<>();
        try {
            JSONArray arr = new JSONArray(prefs.getString(KEY_TABS, "[]"));
            synchronized (tabsLock) {
                for (int i = 0; i < arr.length() && tabs.size() < MAX_TABS; i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    String url = o.optString("url", "");
                    if (!url.startsWith("https://") && !NEW_TAB_URL.equals(url)) continue;
                    String id = o.optString("id", "");
                    if (id.isEmpty() || !seenIds.add(id)) continue; // ghost/dup
                    Tab t = new Tab(id, url);
                    t.title = o.optString("title", "");
                    tabs.add(t);
                }
            }
        } catch (Exception ignored) { }
        String savedActive = prefs.getString(KEY_ACTIVE, null);
        if (findTab(savedActive) != null) activeTabId = savedActive;
        else {
            List<Tab> snap = snapshotTabs();
            if (!snap.isEmpty()) activeTabId = snap.get(0).id;
        }
    }

    private void persistTabs() {
        try {
            JSONArray arr = new JSONArray();
            for (Tab t : snapshotTabs()) {
                // t.url only — never view.getUrl() (bridge-thread unsafe;
                // a throw here used to freeze the stale ghost list).
                String url = t.url;
                JSONObject o = new JSONObject();
                o.put("id", t.id);
                o.put("url", url);
                o.put("title", t.title == null ? "" : t.title);
                arr.put(o);
            }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString(KEY_TABS, arr.toString())
                    .putString(KEY_ACTIVE, activeTabId)
                    .apply();
        } catch (Exception ignored) { }
    }

    private String tabsJson() {
        try {
            JSONArray arr = new JSONArray();
            for (Tab t : snapshotTabs()) {
                // t.url only — never view.getUrl() off the UI thread.
                // (That throw was caught below and returned [], so the
                // wallet rendered 0/8 while native held 8 ghost tabs.)
                String url = isBlankUrl(t.url) ? NEW_TAB_URL : t.url;
                JSONObject o = new JSONObject();
                o.put("id", t.id);
                o.put("url", url == null ? "" : url);
                o.put("title", t.title == null ? "" : t.title);
                o.put("active", t.id.equals(activeTabId));
                arr.put(o);
            }
            JSONObject root = new JSONObject();
            root.put("tabs", arr);
            root.put("activeId", activeTabId == null ? "" : activeTabId);
            root.put("max", MAX_TABS);
            root.put("count", arr.length());
            return root.toString();
        } catch (Exception e) {
            return "{\"tabs\":[],\"activeId\":\"\",\"max\":" + MAX_TABS + "}";
        }
    }

    private void notifyTabsChanged() {
        notifyWallet("window.__vwTabsChanged && window.__vwTabsChanged("
                + JSONObject.quote(tabsJson()) + ")");
    }

    private void notifyWallet(String js) {
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void tabLimitReached() {
        runOnUiThread(() -> Toast.makeText(this,
                "Maximum " + MAX_TABS + " tabs. Close a tab first, then open a new one.",
                Toast.LENGTH_LONG).show());
        notifyWallet("window.__vwTabLimit && window.__vwTabLimit()");
    }

    /** Normalize typed/pasted text to an https URL or a search URL. */
    private String normalizeUrl(String raw) {
        if (raw == null) return null;
        String v = raw.trim();
        if (v.isEmpty()) return null;
        if (v.startsWith("https://")) return v;
        if (v.startsWith("http://")) return "https://" + v.substring(7);
        boolean looksLikeHost = !v.contains(" ") && v.contains(".")
                && !v.startsWith(".") && !v.endsWith(".");
        if (looksLikeHost) return "https://" + v;
        String engine = getSharedPreferences(PREFS, MODE_PRIVATE)
                .getString(KEY_SEARCH, "duckduckgo");
        String q;
        try { q = java.net.URLEncoder.encode(v, "UTF-8"); }
        catch (Exception e) { return null; }
        if ("google".equals(engine)) return "https://www.google.com/search?q=" + q;
        if ("bing".equals(engine)) return "https://www.bing.com/search?q=" + q;
        if ("none".equals(engine)) return null;
        return "https://duckduckgo.com/?q=" + q;
    }

    /** Native navigation of the active tab (address bar / quick links). */
    private boolean navigateActiveTab(String raw) {
        String url = normalizeUrl(raw);
        if (url == null) {
            Toast.makeText(this, "Enter a valid URL (search is off in browser settings).",
                    Toast.LENGTH_LONG).show();
            return false;
        }
        Tab t = activeTab();
        if (t == null) { createTab(url, true); return true; }
        t.url = url;
        t.title = "";
        runOnUiThread(() -> {
            ensureView(t);
            t.view.loadUrl(url);
            t.loaded = true;
            syncTabVisibility();
            refreshTabBar();
            syncAddressBar();
            showDapp(true);
        });
        persistTabs();
        notifyTabsChanged();
        return true;
    }

    private void refreshActiveTab() {
        Tab t = activeTab();
        if (t == null) return;
        runOnUiThread(() -> {
            if (!t.loaded || t.view == null) loadTab(t);
            else if (isBlankUrl(t.url)) loadTab(t);
            else t.view.reload();
        });
    }

    private boolean isConnectedTo(String origin) {
        return statusUnlocked && origin != null && !origin.isEmpty()
                && statusConnectedOrigins.contains(origin);
    }

    private String tabHost(Tab t) {
        if (t == null || isBlankUrl(t.url)) return "";
        try {
            String host = Uri.parse(t.url).getHost();
            return host == null ? "" : host;
        } catch (Exception e) { return ""; }
    }

    /** Omnibox sync: status pill (per-site), domain, count, ⟳/✕. */
    private void syncAddressBar() {
        runOnUiThread(() -> {
            Tab t = activeTab();
            if (addressBar != null && !addressBar.hasFocus()) {
                addressBar.setText(tabHost(t));
            }
            if (statusBtn != null) {
                boolean connected = t != null && isConnectedTo(tabOrigin(t));
                String label = statusLabel == null || statusLabel.isEmpty()
                        ? "Wallet" : statusLabel;
                if (label.length() > 18) label = label.substring(0, 17) + "…";
                statusBtn.setText((connected ? "● " : "○ ") + label);
                statusBtn.setTextColor(connected
                        ? Color.rgb(74, 222, 128) : Color.rgb(170, 170, 170));
                statusBtn.setContentDescription(connected
                        ? "Connected to this site as " + label
                                + ". Tap to switch account or disconnect."
                        : "Not connected to this site. Tap for account options.");
            }
            if (tabCountBtn != null) {
                int n = tabCount();
                tabCountBtn.setText(String.valueOf(n));
                tabCountBtn.setContentDescription(
                        "Tab switcher, " + n + " of " + MAX_TABS + " tabs");
            }
            if (reloadBtn != null) {
                boolean loading = t != null && t.loading;
                reloadBtn.setText(loading ? "✕" : "⟳");
                reloadBtn.setContentDescription(loading ? "Stop loading" : "Reload");
            }
        });
    }

    /** Wallet page -> native: public browser status (no keys, ever). */
    private void applyBrowserStatus(String json) {
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            statusUnlocked = o.optBoolean("unlocked", false);
            statusLabel = o.optString("label", "Wallet");
            statusMode = o.optString("mode", "testnet");
            statusChain = o.optString("chain", "");
            statusAccounts = o.optJSONArray("accounts") == null
                    ? new JSONArray() : o.optJSONArray("accounts");
            java.util.Set<String> origins = new java.util.HashSet<>();
            JSONArray arr = o.optJSONArray("connectedOrigins");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    String origin = arr.optString(i, "");
                    if (!origin.isEmpty()) origins.add(origin);
                }
            }
            statusConnectedOrigins = origins;
        } catch (Exception ignored) { }
        syncAddressBar();
    }

    private void requestBrowserStatus() {
        notifyWallet("window.__vwRequestBrowserStatus"
                + " && window.__vwRequestBrowserStatus()");
    }

    // ---------- omnibox / tab switcher / overflow (v0.3.6) ----------
    private boolean isDesktopMode() {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_DESKTOP, false);
    }
    private void applyDesktopUa(WebView view) {
        view.getSettings().setUserAgentString(
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 VenomeumWallet");
        view.getSettings().setUseWideViewPort(true);
        view.getSettings().setLoadWithOverviewMode(true);
    }
    private void closeAllTabs() {
        // Clear the source of truth synchronously (any thread) so the
        // count is 0 immediately and persisted empty — Close all always
        // resets, even if the UI cleanup below runs a frame later.
        List<Tab> closing;
        synchronized (tabsLock) {
            closing = new ArrayList<>(tabs);
            tabs.clear();
        }
        activeTabId = null;
        persistTabs();
        runOnUiThread(() -> {
            for (Tab t : closing) {
                if (t.view != null) {
                    dappContainer.removeView(t.view);
                    t.view.stopLoading();
                    t.view.destroy();
                    t.view = null;
                }
            }
            showDapp(false); refreshTabBar(); notifyTabsChanged();
            notifyWallet("window.__vwDappClosed && window.__vwDappClosed()");
        });
        notifyTabsChanged();
    }
    private TextView sheetText(String text, int sizeSp, int color, boolean bold) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(sizeSp);
        tv.setTextColor(color);
        if (bold) tv.setTypeface(null, android.graphics.Typeface.BOLD);
        return tv;
    }

    private Button sheetButton(String text, int color) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(15);
        b.setTextColor(color);
        b.setBackground(roundedBg(Color.rgb(38, 38, 38), 14, 0, 0));
        b.setPadding(dp(14), dp(10), dp(14), dp(10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        lp.setMargins(dp(4), 0, dp(4), 0);
        b.setLayoutParams(lp);
        return b;
    }

    private void returnToWallet() {
        showDapp(false);
        notifyWallet("window.__vwDappClosed && window.__vwDappClosed()");
    }

    /** Tab switcher sheet (behind the tab-count button): cards with
     *  favicon, full title, domain, close; + New tab and Wallet return. */
    private void showTabSwitcher() {
        List<Tab> snap = snapshotTabs();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(12));
        root.setBackgroundColor(Color.BLACK);
        TextView head = sheetText("Tabs " + snap.size() + " / " + MAX_TABS,
                18, Color.WHITE, true);
        head.setPadding(0, 0, 0, dp(12));
        root.addView(head);
        if (snap.isEmpty()) {
            root.addView(sheetText("No tabs open.", 15,
                    Color.rgb(170, 170, 170), false));
        }
        android.app.AlertDialog[] holder = new android.app.AlertDialog[1];
        for (Tab t : snap) {
            boolean active = t.id.equals(activeTabId);
            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setBackground(roundedBg(Color.rgb(26, 26, 26), 16,
                    active ? Color.rgb(74, 222, 128) : Color.rgb(51, 51, 51),
                    active ? 2 : 1));
            card.setPadding(dp(12), dp(10), dp(4), dp(10));
            LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            cardLp.setMargins(0, 0, 0, dp(10));
            card.setLayoutParams(cardLp);
            // Favicon (real icon when the site provided one, else initial)
            if (t.favicon != null) {
                ImageView icon = new ImageView(this);
                icon.setImageBitmap(t.favicon);
                LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(
                        dp(28), dp(28));
                iconLp.setMargins(0, 0, dp(12), 0);
                icon.setLayoutParams(iconLp);
                card.addView(icon);
            } else {
                String host = tabHost(t);
                TextView initial = sheetText(host.isEmpty() ? "✌"
                        : host.substring(0, 1).toUpperCase(), 15, Color.WHITE, true);
                initial.setGravity(Gravity.CENTER);
                initial.setBackground(roundedBg(Color.rgb(51, 51, 51), 14, 0, 0));
                LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(
                        dp(28), dp(28));
                iconLp.setMargins(0, 0, dp(12), 0);
                initial.setLayoutParams(iconLp);
                card.addView(initial);
            }
            LinearLayout texts = new LinearLayout(this);
            texts.setOrientation(LinearLayout.VERTICAL);
            String title = isBlankUrl(t.url) ? "New tab"
                    : (t.title != null && !t.title.trim().isEmpty()
                            ? t.title.trim() : tabHost(t));
            TextView titleTv = sheetText((active ? "● " : "") + title,
                    15, Color.WHITE, true);
            titleTv.setMaxLines(2);
            titleTv.setEllipsize(android.text.TextUtils.TruncateAt.END);
            texts.addView(titleTv);
            texts.addView(sheetText(isBlankUrl(t.url)
                    ? "Blank — enter a URL" : tabHost(t),
                    13, Color.rgb(170, 170, 170), false));
            card.addView(texts, new LinearLayout.LayoutParams(
                    0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
            Button close = omniButton("✕", "Close tab");
            close.setTextColor(Color.rgb(170, 170, 170));
            close.setOnClickListener(v -> {
                closeTab(t.id);
                if (holder[0] != null) holder[0].dismiss();
                if (tabCount() > 0) showTabSwitcher();
            });
            card.addView(close);
            card.setOnClickListener(v -> {
                if (holder[0] != null) holder[0].dismiss();
                switchTab(t.id, true);
            });
            root.addView(card);
        }
        LinearLayout footer = new LinearLayout(this);
        footer.setOrientation(LinearLayout.HORIZONTAL);
        Button newTab = sheetButton("＋ New tab", Color.WHITE);
        newTab.setOnClickListener(v -> {
            if (holder[0] != null) holder[0].dismiss();
            createTab(NEW_TAB_URL, true);
        });
        footer.addView(newTab);
        Button wallet = sheetButton("⌂ Wallet", Color.WHITE);
        wallet.setOnClickListener(v -> {
            if (holder[0] != null) holder[0].dismiss();
            returnToWallet();
        });
        footer.addView(wallet);
        if (!snap.isEmpty()) {
            Button closeAll = sheetButton("Close all", Color.rgb(248, 113, 113));
            closeAll.setOnClickListener(v -> {
                if (holder[0] != null) holder[0].dismiss();
                closeAllTabs();
            });
            footer.addView(closeAll);
        }
        root.addView(footer);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        holder[0] = new android.app.AlertDialog.Builder(this)
                .setView(scroll).create();
        holder[0].show();
    }

    /** Wallet switcher sheet (status-pill tap): origin, per-site
     *  connection, accounts, disconnect / switch / manage. */
    private void showWalletSwitcher() {
        Tab t = activeTab();
        String origin = t == null ? "" : tabOrigin(t);
        boolean connected = isConnectedTo(origin);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(12));
        root.setBackgroundColor(Color.BLACK);
        root.addView(sheetText(origin.isEmpty() ? "New tab" : tabHost(t),
                18, Color.WHITE, true));
        TextView status = sheetText(!statusUnlocked
                ? "○ Wallet locked — unlock to connect"
                : connected ? "● Connected to this site"
                        : "○ Not connected to this site",
                14, connected ? Color.rgb(74, 222, 128)
                        : Color.rgb(170, 170, 170), false);
        status.setPadding(0, dp(6), 0, dp(2));
        root.addView(status);
        root.addView(sheetText(statusMode.toUpperCase()
                + (statusChain.isEmpty() ? "" : " · " + statusChain),
                13, Color.rgb(170, 170, 170), false));
        android.app.AlertDialog[] holder = new android.app.AlertDialog[1];
        if (statusUnlocked) {
            for (int i = 0; i < statusAccounts.length(); i++) {
                JSONObject a = statusAccounts.optJSONObject(i);
                if (a == null) continue;
                int index = a.optInt("index", 0);
                boolean active = a.optBoolean("active", false);
                String addr = a.optString("address", "");
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setBackground(roundedBg(Color.rgb(26, 26, 26), 16,
                        active ? Color.rgb(74, 222, 128) : Color.rgb(51, 51, 51),
                        active ? 2 : 1));
                row.setPadding(dp(12), dp(10), dp(12), dp(10));
                LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT);
                rowLp.setMargins(0, dp(10), 0, 0);
                row.setLayoutParams(rowLp);
                LinearLayout texts = new LinearLayout(this);
                texts.setOrientation(LinearLayout.VERTICAL);
                texts.addView(sheetText(a.optString("label", "Account " + index),
                        15, Color.WHITE, true));
                texts.addView(sheetText("index " + index
                        + (addr.isEmpty() ? "" : " · " + addr),
                        13, Color.rgb(170, 170, 170), false));
                row.addView(texts, new LinearLayout.LayoutParams(
                        0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
                row.addView(sheetText(active ? "● Active" : "Switch", 14,
                        active ? Color.rgb(74, 222, 128) : Color.WHITE, true));
                if (!active) {
                    row.setOnClickListener(v -> {
                        if (holder[0] != null) holder[0].dismiss();
                        // Confirm gate lives in the wallet page; it
                        // resumes this tab when done (or cancelled).
                        showDapp(false);
                        notifyWallet("window.__vwSwitchAccountFromBrowser"
                                + " && window.__vwSwitchAccountFromBrowser("
                                + index + ")");
                    });
                }
                root.addView(row);
            }
        }
        LinearLayout footer = new LinearLayout(this);
        footer.setOrientation(LinearLayout.HORIZONTAL);
        footer.setPadding(0, dp(14), 0, 0);
        if (connected) {
            Button disconnect = sheetButton("Disconnect",
                    Color.rgb(248, 113, 113));
            disconnect.setOnClickListener(v -> {
                if (holder[0] != null) holder[0].dismiss();
                notifyWallet("window.__vwDisconnectOrigin"
                        + " && window.__vwDisconnectOrigin("
                        + JSONObject.quote(origin) + ")");
                Toast.makeText(this, "Disconnected from " + tabHost(t),
                        Toast.LENGTH_SHORT).show();
            });
            footer.addView(disconnect);
        }
        Button manage = sheetButton(statusUnlocked
                ? "Manage accounts" : "Open wallet", Color.WHITE);
        manage.setOnClickListener(v -> {
            if (holder[0] != null) holder[0].dismiss();
            showDapp(false);
            notifyWallet("window.__vwManageAccounts"
                    + " && window.__vwManageAccounts()");
        });
        footer.addView(manage);
        root.addView(footer);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        holder[0] = new android.app.AlertDialog.Builder(this)
                .setView(scroll).create();
        holder[0].show();
    }

    private void showBookmarks() {
        JSONArray favs = readJsonArray(KEY_FAVORITES);
        if (favs.length() == 0) {
            Toast.makeText(this, "No bookmarks yet — ⋮ → ☆ Favorite",
                    Toast.LENGTH_LONG).show();
            return;
        }
        String[] labels = new String[favs.length()];
        String[] urls = new String[favs.length()];
        for (int i = 0; i < favs.length(); i++) {
            JSONObject o = favs.optJSONObject(i);
            urls[i] = o == null ? "" : o.optString("url", "");
            labels[i] = "★ " + (o == null ? urls[i]
                    : o.optString("title", urls[i])) + "\n" + urls[i];
        }
        new android.app.AlertDialog.Builder(this)
            .setTitle("Bookmarks")
            .setItems(labels, (d, which) -> createTab(urls[which], true))
            .setNegativeButton("Done", null).show();
    }

    private void shareActiveTab() {
        Tab t = activeTab();
        if (t == null || isBlankUrl(t.url)) {
            Toast.makeText(this, "Open a page first, then share it.",
                    Toast.LENGTH_SHORT).show();
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, t.url);
        if (t.title != null && !t.title.isEmpty()) {
            send.putExtra(Intent.EXTRA_SUBJECT, t.title);
        }
        try { startActivity(Intent.createChooser(send, "Share link")); }
        catch (Exception ignored) { }
    }

    private void clearBrowserCache() {
        for (Tab x : snapshotTabs()) if (x.view != null) x.view.clearCache(true);
        try {
            android.webkit.CookieManager.getInstance().removeAllCookies(null);
            android.webkit.WebStorage.getInstance().deleteAllData();
        } catch (Exception ignored) { }
        Toast.makeText(this, "Cache & cookies cleared", Toast.LENGTH_SHORT).show();
    }

    /** ⋮ overflow: everything that is not in the omnibox. */
    private void showBrowserMenu() {
        Tab t = activeTab();
        String url = t == null || isBlankUrl(t.url) ? "" : t.url;
        String origin = url.isEmpty() ? "(blank tab)" : tabOrigin(t);
        boolean fav = !url.isEmpty() && isFavorite(url);
        boolean connected = isConnectedTo(origin);
        boolean mainnet = "mainnet".equals(statusMode);
        java.util.List<String> items = new ArrayList<>();
        java.util.List<Runnable> actions = new ArrayList<>();
        items.add(fav ? "★ Unfavorite" : "☆ Favorite");
        actions.add(this::toggleFavoriteActive);
        items.add("★ Bookmarks");
        actions.add(this::showBookmarks);
        items.add("Share");
        actions.add(this::shareActiveTab);
        items.add("Copy link");
        actions.add(() -> {
            if (url.isEmpty()) return;
            ClipboardManager cm = (ClipboardManager)
                    getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(
                    android.content.ClipData.newPlainText("url", url));
            Toast.makeText(this, "Link copied", Toast.LENGTH_SHORT).show();
        });
        if (connected) {
            items.add("Disconnect site");
            actions.add(() -> {
                notifyWallet("window.__vwDisconnectOrigin"
                        + " && window.__vwDisconnectOrigin("
                        + JSONObject.quote(origin) + ")");
                Toast.makeText(this, "Disconnected from " + tabHost(t),
                        Toast.LENGTH_SHORT).show();
            });
        }
        items.add("Switch account");
        actions.add(this::showWalletSwitcher);
        items.add("Manage accounts");
        actions.add(() -> {
            showDapp(false);
            notifyWallet("window.__vwManageAccounts"
                    + " && window.__vwManageAccounts()");
        });
        items.add("Network: " + statusMode.toUpperCase()
                + " — switch to " + (mainnet ? "TESTNET" : "MAINNET"));
        actions.add(() -> {
            // Mode switch (with REAL VALUE confirm) lives in the wallet
            // page; it resumes this tab afterwards.
            showDapp(false);
            notifyWallet("window.__vwToggleNetworkMode"
                    + " && window.__vwToggleNetworkMode()");
        });
        items.add(isDesktopMode() ? "✓ Desktop mode" : "Desktop mode");
        actions.add(() -> {
            boolean next = !isDesktopMode();
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putBoolean(KEY_DESKTOP, next).apply();
            Tab cur = activeTab();
            if (cur != null && cur.view != null) {
                if (next) applyDesktopUa(cur.view);
                else cur.view.getSettings().setUserAgentString(null);
                cur.view.reload();
            }
            Toast.makeText(this, "Desktop mode " + (next ? "on" : "off"),
                Toast.LENGTH_SHORT).show();
        });
        items.add("Reload");
        actions.add(this::refreshActiveTab);
        items.add("DApp details");
        actions.add(() -> infoDialog("DApp details",
            "URL: " + (url.isEmpty() ? "about:blank" : url)
            + "\nOrigin: " + origin
            + "\nProvider: Venomeum injected (EIP-1193/EIP-6963)"
            + "\nNever enter your recovery phrase on any website."));
        items.add("Security info");
        actions.add(() -> infoDialog("Security info",
            (url.startsWith("https://")
                ? "HTTPS connection\nOrigin: " + origin
                : "Warning: not an https page\nOrigin: " + origin)
            + "\nApprovals always show the site origin. Blind-sign calls show a red warning."));
        items.add("Verify authorization");
        actions.add(() -> infoDialog("Verify authorization", "Site: " + origin
            + "\nCheck Connected sites / Approvals in the wallet Browser page and revoke anything you do not recognize."));
        items.add("Translate (external)");
        actions.add(() -> {
            if (url.isEmpty()) return;
            Toast.makeText(this, "Opening external translate — URL is shared with the translator",
                Toast.LENGTH_LONG).show();
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(
                "https://translate.google.com/translate?sl=auto&tl=en&u="
                + java.net.URLEncoder.encode(url, "UTF-8")))); }
            catch (Exception ignored) { }
        });
        items.add("Clear cache & cookies");
        actions.add(this::clearBrowserCache);
        items.add("Browser settings");
        actions.add(() -> {
            showDapp(false);
            notifyWallet("window.__vwOpenBrowserSettings && window.__vwOpenBrowserSettings()");
        });
        items.add("Feedback (GitHub)");
        actions.add(() -> {
            try { startActivity(new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://github.com/venomeum/venomeum-wallet/issues"))); }
            catch (Exception ignored) { }
        });
        new android.app.AlertDialog.Builder(this)
            .setTitle(url.isEmpty() ? "New tab" : tabHost(t))
            .setItems(items.toArray(new String[0]),
                    (d, which) -> actions.get(which).run())
            .show();
    }
    private void infoDialog(String title, String body) {
        new android.app.AlertDialog.Builder(this).setTitle(title).setMessage(body)
            .setPositiveButton("OK", null).show();
    }

    // ---------- favorites + history (persisted) ----------
    private JSONArray readJsonArray(String key) {
        try {
            return new JSONArray(getSharedPreferences(PREFS, MODE_PRIVATE)
                    .getString(key, "[]"));
        } catch (Exception e) { return new JSONArray(); }
    }

    private void writeJsonArray(String key, JSONArray arr) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString(key, arr.toString()).apply();
    }

    private boolean isFavorite(String url) {
        if (url == null) return false;
        JSONArray arr = readJsonArray(KEY_FAVORITES);
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && url.equals(o.optString("url"))) return true;
        }
        return false;
    }

    private boolean addFavorite(String url, String title) {
        if (url == null || !url.startsWith("https://")) return false;
        if (isFavorite(url)) return true;
        JSONArray arr = readJsonArray(KEY_FAVORITES);
        try {
            JSONObject o = new JSONObject();
            o.put("url", url);
            o.put("title", title == null || title.isEmpty() ? url : title);
            JSONArray out = new JSONArray();
            out.put(o);
            for (int i = 0; i < arr.length(); i++) out.put(arr.opt(i));
            writeJsonArray(KEY_FAVORITES, out);
        } catch (Exception e) { return false; }
        syncAddressBar();
        notifyWallet("window.__vwFavoritesChanged && window.__vwFavoritesChanged()");
        return true;
    }

    private boolean removeFavorite(String url) {
        JSONArray arr = readJsonArray(KEY_FAVORITES);
        JSONArray out = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && url != null && url.equals(o.optString("url"))) {
                removed = true; continue;
            }
            out.put(arr.opt(i));
        }
        writeJsonArray(KEY_FAVORITES, out);
        syncAddressBar();
        notifyWallet("window.__vwFavoritesChanged && window.__vwFavoritesChanged()");
        return removed;
    }

    private void toggleFavoriteActive() {
        Tab t = activeTab();
        if (t == null || isBlankUrl(t.url)) {
            Toast.makeText(this, "Open a page first, then tap ☆ to favorite it.",
                    Toast.LENGTH_LONG).show();
            return;
        }
        if (isFavorite(t.url)) {
            removeFavorite(t.url);
            Toast.makeText(this, "Removed from favorites", Toast.LENGTH_SHORT).show();
        } else {
            addFavorite(t.url, t.title);
            Toast.makeText(this, "★ Added to favorites", Toast.LENGTH_SHORT).show();
        }
        syncAddressBar();
    }

    private void recordHistory(String url, String title) {
        if (url == null || !url.startsWith("https://") || isBlankUrl(url)) return;
        JSONArray arr = readJsonArray(KEY_HISTORY);
        JSONArray out = new JSONArray();
        try {
            JSONObject o = new JSONObject();
            o.put("url", url);
            o.put("title", title == null ? "" : title);
            o.put("ts", System.currentTimeMillis());
            out.put(o);
            for (int i = 0; i < arr.length() && out.length() < 100; i++) {
                JSONObject old = arr.optJSONObject(i);
                if (old != null && url.equals(old.optString("url"))) continue;
                out.put(arr.opt(i));
            }
            writeJsonArray(KEY_HISTORY, out);
        } catch (Exception ignored) { }
    }

    private boolean isBlankUrl(String url) {
        return url == null || url.isEmpty() || NEW_TAB_URL.equals(url)
                || url.startsWith(NEW_TAB_BASE);
    }

    /** Load a tab: blank tabs get the local URL-entry page, never a site. */
    private void loadTab(Tab t) {
        ensureView(t);
        if (isBlankUrl(t.url)) {
            t.url = NEW_TAB_URL;
            t.title = "New tab";
            t.view.loadDataWithBaseURL(NEW_TAB_BASE, newTabHtml(),
                    "text/html", "UTF-8", NEW_TAB_URL);
        } else {
            t.view.loadUrl(t.url);
        }
        t.loaded = true;
    }

    private String newTabHtml() {
        return "<!doctype html><html><head><meta name=\"viewport\" "
            + "content=\"width=device-width,initial-scale=1\"><title>New tab</title>"
            + "<style>body{background:#000;color:#fff;font-family:sans-serif;margin:0;padding:28px 20px}"
            + "h1{font-size:28px;margin:18px 0 6px}.sub{color:#aaa;margin-bottom:26px;line-height:1.45}"
            + "input{width:100%;box-sizing:border-box;padding:16px;border-radius:14px;border:1px solid #333;"
            + "background:#151515;color:#fff;font-size:17px;outline:none}input:focus{border-color:#22c55e}"
            + ".row{display:flex;gap:10px;margin-top:12px}button{flex:1;padding:15px;border:0;border-radius:14px;"
            + "font-size:16px;font-weight:700;background:#222;color:#fff}.go{background:#22c55e;color:#000}"
            + "h2{font-size:15px;color:#aaa;margin:30px 0 10px}.links{display:grid;grid-template-columns:1fr 1fr;gap:10px}"
            + "a{display:block;padding:16px;border:1px solid #2a2a2a;border-radius:14px;background:#111;color:#fff;"
            + "text-decoration:none;font-weight:700}a span{display:block;color:#999;font-size:12px;font-weight:400;margin-top:4px;word-break:break-all}"
            + "#err{color:#f87171;min-height:20px}</style></head><body>"
            + "<div><svg width='42' height='42' viewBox='0 0 24 24' fill='none' stroke='#E4E4E7' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><circle cx='12' cy='12' r='9'/><path d='m15.5 8.5-2 5-5 2 2-5Z'/></svg></div><h1>New tab</h1>"
            + "<div class=\"sub\">Paste or type a dapp URL. Nothing loads until you choose.<br>"
            + "Airdrop · Testnet · Zero cost · Free only.</div>"
            + "<form id=\"f\"><input id=\"u\" placeholder=\"https://…\" autocapitalize=\"none\" "
            + "autocomplete=\"off\" inputmode=\"url\"><div id=\"err\"></div>"
            + "<div class=\"row\"><button type=\"button\" id=\"paste\">Paste</button>"
            + "<button class=\"go\" type=\"submit\">Go</button></div></form>"
            + "<h2>QUICK LINKS</h2><div class=\"links\">"
            + "<a href=\"https://venomeum.github.io/\" data-go=\"https://venomeum.github.io/\">Venomeum<span>venomeum.github.io</span></a>"
            + "<a href=\"https://opensea.io/\" data-go=\"https://opensea.io/\">OpenSea<span>opensea.io</span></a>"
            + "<a href=\"https://faucet.circle.com/\" data-go=\"https://faucet.circle.com/\">Circle Faucet<span>faucet.circle.com</span></a>"
            + "<a href=\"https://github.com/venomeum/venomeum-wallet\" data-go=\"https://github.com/venomeum/venomeum-wallet\">GitHub<span>venomeum-wallet</span></a>"
            + "</div><div id=\"favs\"></div><script>"
            + "var u=document.getElementById('u'),err=document.getElementById('err');u.focus();"
            + "document.getElementById('paste').onclick=function(){try{var t=VenomeumDapp.pasteText();"
            + "if(t){u.value=t.trim();err.textContent='';u.focus();}else err.textContent='Clipboard is empty.';}"
            + "catch(e){err.textContent='Long-press the field to paste.';}};"
            + "document.getElementById('f').onsubmit=function(e){e.preventDefault();var v=u.value.trim();"
            + "if(!v){err.textContent='Enter a URL first.';return;}"
            + "if(!/^https?:\\/\\//i.test(v))v='https://'+v;"
            + "try{var x=new URL(v);if(x.protocol!=='https:'){err.textContent='Use an https:// URL.';return;}"
            + "VenomeumDapp.navigate(x.href);}catch(_){err.textContent='That does not look like a valid URL.';}};"
            + "document.querySelectorAll('[data-go]').forEach(function(a){a.onclick=function(e){"
            + "e.preventDefault();try{VenomeumDapp.navigate(a.getAttribute('data-go'));}catch(_){location.href=a.href;}};});"
            + "try{var favs=JSON.parse(VenomeumDapp.favoritesJson()||'[]');"
            + "if(favs.length){var h='<h2>★ FAVORITES</h2><div class=\"links\">';"
            + "favs.forEach(function(f){h+='<a href=\"#\" data-fav=\"'+f.url+'\">'+"
            + "String(f.title||f.url).replace(/</g,'&lt;')+'<span>'+f.url+'</span></a>';});"
            + "document.getElementById('favs').innerHTML=h+'</div>';"
            + "document.querySelectorAll('[data-fav]').forEach(function(a){a.onclick=function(e){"
            + "e.preventDefault();VenomeumDapp.navigate(a.getAttribute('data-fav'));};});}}catch(_){}"
            + "</script></body></html>";
    }

    /** Create a tab; returns null (friendly limit message) at MAX_TABS. */
    private Tab createTab(String url, boolean show) {
        if (url == null || url.isEmpty() || NEW_TAB_URL.equals(url)
                || !url.startsWith("https://")) url = NEW_TAB_URL;
        Tab t = new Tab(UUID.randomUUID().toString(), url);
        if (isBlankUrl(url)) t.title = "New tab";
        synchronized (tabsLock) {
            if (tabs.size() >= MAX_TABS) {
                tabLimitReached();
                return null;
            }
            tabs.add(t);
            activeTabId = t.id;
        }
        runOnUiThread(() -> {
            loadTab(t);
            syncTabVisibility();
            refreshTabBar();
            if (show) showDapp(true);
        });
        persistTabs();
        notifyTabsChanged();
        return t;
    }

    private boolean switchTab(String id, boolean show) {
        Tab t = findTab(id);
        if (t == null) return false;
        activeTabId = t.id;
        runOnUiThread(() -> {
            if (!t.loaded) loadTab(t);
            syncTabVisibility();
            refreshTabBar();
            if (show) showDapp(true);
        });
        persistTabs();
        notifyTabsChanged();
        return true;
    }

    private boolean closeTab(String id) {
        Tab t = findTab(id);
        if (t == null) return false;
        Tab next = null;
        boolean wasActive;
        synchronized (tabsLock) {
            int idx = tabs.indexOf(t);
            if (idx < 0) return false;
            tabs.remove(idx);
            wasActive = t.id.equals(activeTabId);
            if (wasActive) {
                if (tabs.isEmpty()) activeTabId = null;
                else {
                    next = tabs.get(Math.min(idx, tabs.size() - 1));
                    activeTabId = next.id;
                }
            }
        }
        persistTabs();
        final Tab nextTab = next;
        runOnUiThread(() -> {
            if (t.view != null) {
                dappContainer.removeView(t.view);
                t.view.stopLoading();
                t.view.destroy();
                t.view = null;
            }
            if (wasActive && nextTab == null) {
                showDapp(false);
                notifyWallet("window.__vwDappClosed && window.__vwDappClosed()");
            } else if (nextTab != null && !nextTab.loaded) loadTab(nextTab);
            syncTabVisibility();
            refreshTabBar();
            notifyTabsChanged();
        });
        notifyTabsChanged();
        return true;
    }

    private void ensureView(Tab t) {
        if (t.view != null) return;
        WebView view = new WebView(this);
        WebSettings ds = view.getSettings();
        ds.setJavaScriptEnabled(true);
        ds.setDomStorageEnabled(true);
        ds.setAllowFileAccess(false);
        ds.setAllowContentAccess(false);
        ds.setSupportMultipleWindows(false);
        if (isDesktopMode()) applyDesktopUa(view);
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onReceivedIcon(WebView v, Bitmap icon) {
                t.favicon = icon;
            }
            @Override
            public void onReceivedTitle(WebView v, String title) {
                t.title = title == null ? "" : title;
                refreshTabBar();
                persistTabs();
                notifyTabsChanged();
            }
        });
        view.addJavascriptInterface(new DappBridge(t.id), "VenomeumDapp");
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith("https://") && isBlankUrl(t.url)) {
                    // Quick-link / typed navigation from the blank page:
                    // load natively, never depend on the JS bridge alone.
                    t.url = url;
                    t.title = "";
                    v.loadUrl(url);
                    persistTabs();
                    notifyTabsChanged();
                    syncAddressBar();
                    return true;
                }
                if (url.startsWith("https://") || url.startsWith("http://")) return false;
                // WalletConnect / app deep links etc: hand to the system.
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
                catch (Exception ignored) { }
                return true;
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                t.loading = true;
                if (favicon != null) t.favicon = favicon;
                if (isBlankUrl(url)) {
                    t.url = NEW_TAB_URL; t.committedUrl = NEW_TAB_URL;
                    t.title = "New tab";
                    t.loading = false;
                    syncAddressBar();
                    return;
                }
                t.url = url;
                // F5: cross-origin navigation in flight — origin is
                // unknown until commit, never the pending page's.
                if (!originOf(url).equals(originOf(t.committedUrl))) {
                    t.committedUrl = NEW_TAB_URL;
                }
                injectProvider(v);
                syncAddressBar();
            }

            @Override
            public void onPageCommitVisible(WebView v, String url) {
                // F5: from here the new page is the committed one;
                // its origin is now the truthful request origin.
                t.committedUrl = isBlankUrl(url) ? NEW_TAB_URL : url;
                if (!isBlankUrl(url)) injectProvider(v);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                t.loading = false;
                if (isBlankUrl(url)) {
                    t.url = NEW_TAB_URL; t.committedUrl = NEW_TAB_URL;
                    t.title = "New tab";
                } else {
                    t.url = url;
                    t.committedUrl = url;
                    if (v.getTitle() != null) t.title = v.getTitle();
                    injectProvider(v);
                    injectFaucetAutofill(v, url);
                }
                refreshTabBar();
                persistTabs();
                notifyTabsChanged();
                if (!isBlankUrl(url)) recordHistory(url, t.title);
                syncAddressBar();
            }

            @Override
            public void doUpdateVisitedHistory(WebView v, String url, boolean isReload) {
                t.url = isBlankUrl(url) ? NEW_TAB_URL : url;
                // F5: history updates (SPA pushState) cannot cross
                // origin; only then may the committed url follow.
                if (!isBlankUrl(url) && originOf(url).equals(originOf(t.committedUrl))) {
                    t.committedUrl = url;
                }
                persistTabs();
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                String desc = String.valueOf(error.getDescription());
                // X-Frame-Options / CSP frame-ancestors and similar blocks
                // surface as ERR_BLOCKED_BY_RESPONSE in WebView.
                notifyDappLoadError(t.id, request.getUrl().toString(), desc);
            }

            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest request, WebResourceResponse response) {
                if (!request.isForMainFrame()) return;
                int code = response.getStatusCode();
                if (code == 401 || code == 403 || code == 451) {
                    notifyDappLoadError(t.id, request.getUrl().toString(),
                            "HTTP " + code + " (site refused in-app browser)");
                }
            }
        });
        t.view = view;
        dappContainer.addView(view, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        view.setVisibility(t.id.equals(activeTabId) ? View.VISIBLE : View.GONE);
    }

    private void syncTabVisibility() {
        for (Tab t : snapshotTabs()) {
            if (t.view != null) {
                t.view.setVisibility(t.id.equals(activeTabId) ? View.VISIBLE : View.GONE);
            }
        }
    }

    private String tabLabel(Tab t) {
        if (isBlankUrl(t.url)) return "New tab";
        String label = (t.title != null && !t.title.trim().isEmpty()) ? t.title.trim() : null;
        if (label == null) {
            try {
                String host = Uri.parse(t.url == null ? "" : t.url).getHost();
                label = host == null ? "Tab" : host;
            } catch (Exception e) {
                label = "Tab";
            }
        }
        if (label.length() > 18) label = label.substring(0, 17) + "…";
        return label;
    }

    /** Kept name for existing callers: now just syncs the omnibox
     *  (status pill, domain, tab count, reload/stop) — no tab strip. */
    private void refreshTabBar() {
        syncAddressBar();
    }

    private String originOf(String current) {
        try {
            Uri u = Uri.parse(current == null ? "" : current);
            if (u.getScheme() == null || u.getHost() == null) return "";
            int port = u.getPort();
            return u.getScheme() + "://" + u.getHost() + (port > 0 ? ":" + port : "");
        } catch (Exception e) {
            return "";
        }
    }

    private String tabOrigin(Tab t) {
        try {
            // v0.4.3 F5: committedUrl only (bridge-thread safe, and a
            // pending navigation cannot spoof the request origin).
            String current = t.committedUrl;
            Uri u = Uri.parse(current == null ? "" : current);
            if (u.getScheme() == null || u.getHost() == null) return "";
            int port = u.getPort();
            return u.getScheme() + "://" + u.getHost() + (port > 0 ? ":" + port : "");
        } catch (Exception e) {
            return "";
        }
    }

    private void showDapp(boolean show) {
        dappVisible = show;
        applySecureFlag(); // dapp tabs always screenshot-allowed
        if (show) requestBrowserStatus();
        runOnUiThread(() -> {
            browserLayout.setVisibility(show ? View.VISIBLE : View.GONE);
            webView.setVisibility(show ? View.GONE : View.VISIBLE);
        });
    }

    private void notifyDappLoadError(String tabId, String url, String desc) {
        boolean blocked = desc != null && (desc.contains("BLOCKED")
                || desc.contains("refused in-app"));
        if (!blocked) {
            // Ordinary load failure: stay in the tab so ⟳ Refresh / address
            // bar remain reachable instead of looking like navigation died.
            runOnUiThread(() -> Toast.makeText(this,
                    "Page failed to load (" + desc + ") — tap ⟳ to retry.",
                    Toast.LENGTH_LONG).show());
            syncAddressBar();
            return;
        }
        if (tabId != null && tabId.equals(activeTabId)) showDapp(false);
        String js = "window.__vwDappLoadError && window.__vwDappLoadError("
                + JSONObject.quote(url) + "," + JSONObject.quote(desc) + ","
                + JSONObject.quote(tabId == null ? "" : tabId) + ")";
        notifyWallet(js);
    }

    @Override
    protected void onResume() {
        super.onResume();
        appPaused = false;
        if (webView != null) {
            webView.evaluateJavascript(
                    "window.__vwOnForeground && window.__vwOnForeground()", null);
        }
    }

    @Override
    protected void onDestroy() {
        syncHandler.removeCallbacks(bgSyncTick);
        super.onDestroy();
    }

    @Override
    protected void onPause() {
        super.onPause();
        appPaused = true;
        persistTabs();
        // The system fingerprint prompt pauses the activity — that is not
        // backgrounding, and must not lock mid-enroll/unlock/confirm.
        if (biometricActive) return;
        // Ask the wallet page to lock when backgrounded (auto-lock setting
        // governs idle; backgrounding always locks), and hide the browser.
        if (dappVisible) showDapp(false);
        if (webView != null) {
            webView.evaluateJavascript("window.__vwOnBackground && window.__vwOnBackground()", null);
        }
    }

    @Override
    public void onBackPressed() {
        Tab t = activeTab();
        if (dappVisible && t != null && t.view != null) {
            if (t.view.canGoBack()) t.view.goBack();
            else {
                // Back to the wallet page that opened the browser
                // (e.g. Activity for explorer links), not out of the app.
                showDapp(false);
                notifyWallet("window.__vwDappClosed && window.__vwDappClosed()");
            }
            return;
        }
        // Wallet SPA navigation stack: sheets -> Add wallet -> previous
        // page -> Wallet Home. Only a root screen returns false.
        if (webView != null) {
            webView.evaluateJavascript(
                    "window.__vwHandleBack ? window.__vwHandleBack() : false",
                    value -> {
                        if (!"true".equals(value)) confirmExit();
                    });
        } else confirmExit();
    }

    private void confirmExit() {
        new android.app.AlertDialog.Builder(this)
                .setTitle("Exit Venomeum Wallet?")
                .setMessage("Your wallet stays encrypted on this device.")
                .setPositiveButton("Exit", (d, w) -> finish())
                .setNegativeButton("Stay", null)
                .show();
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return (SecretKey) ks.getKey(KEY_ALIAS, null);
        }
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return gen.generateKey();
    }


    // ---------- biometric (fingerprint) ----------
    // Per-wallet Keystore AES key requiring biometric auth for every use
    // (CryptoObject). It wraps the wallet password; the vault itself stays
    // password-encrypted. Password fallback is always available in the UI.
    private String bioAlias(String walletId) {
        return BIO_PREFIX + String.valueOf(walletId).replaceAll("[^A-Za-z0-9_]", "_");
    }

    private int biometricCanAuthenticate() {
        if (Build.VERSION.SDK_INT < 28) return -1;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                BiometricManager bm = getSystemService(BiometricManager.class);
                if (bm == null) return -1;
                if (Build.VERSION.SDK_INT >= 30) {
                    return bm.canAuthenticate(
                        BiometricManager.Authenticators.BIOMETRIC_STRONG);
                }
                return bm.canAuthenticate();
            }
            android.hardware.fingerprint.FingerprintManager fm =
                getSystemService(android.hardware.fingerprint.FingerprintManager.class);
            if (fm == null || !fm.isHardwareDetected()) return BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE;
            if (!fm.hasEnrolledFingerprints()) return BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED;
            return BiometricManager.BIOMETRIC_SUCCESS;
        } catch (Exception e) {
            return -1;
        }
    }

    private String biometricStatusJson() {
        int code = biometricCanAuthenticate();
        boolean available = code == BiometricManager.BIOMETRIC_SUCCESS;
        String reason;
        if (Build.VERSION.SDK_INT < 28) reason = "Android version too old for BiometricPrompt";
        else if (available) reason = "Fingerprint ready";
        else if (code == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) reason = "No fingerprint hardware";
        else if (code == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) reason = "No fingerprint enrolled on this phone";
        else if (code == BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE) reason = "Fingerprint hardware unavailable right now";
        else reason = "Fingerprint unavailable";
        try {
            JSONObject o = new JSONObject();
            o.put("available", available);
            o.put("code", code);
            o.put("reason", reason);
            return o.toString();
        } catch (Exception e) {
            return "{\"available\":false,\"code\":-1,\"reason\":\"Fingerprint unavailable\"}";
        }
    }

    private SecretKey getOrCreateBioKey(String walletId) throws Exception {
        String alias = bioAlias(walletId);
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(alias)) return (SecretKey) ks.getKey(alias, null);
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(alias,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= 30) {
            b.setUserAuthenticationParameters(0,
                    KeyProperties.AUTH_BIOMETRIC_STRONG);
        } else {
            // -1 = authentication required for every use (CryptoObject).
            b.setUserAuthenticationValidityDurationSeconds(-1);
        }
        gen.init(b.build());
        return gen.generateKey();
    }

    private SecretKey getBioKey(String walletId) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        String alias = bioAlias(walletId);
        if (!ks.containsAlias(alias)) return null;
        return (SecretKey) ks.getKey(alias, null);
    }

    private void deleteBioKey(String walletId) {
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            ks.deleteEntry(bioAlias(walletId));
        } catch (Exception ignored) { }
    }

    private void biometricCallback(String requestId, boolean ok,
                                   String error, String payloadJson) {
        biometricActive = false;
        String js = "window.__vwBiometricResult && window.__vwBiometricResult("
                + JSONObject.quote(requestId == null ? "" : requestId) + ","
                + ok + "," + JSONObject.quote(error == null ? "" : error) + ","
                + JSONObject.quote(payloadJson == null ? "" : payloadJson) + ")";
        notifyWallet(js);
    }

    private interface BioCryptoAction {
        void run(Cipher cipher) throws Exception;
    }

    /** Show BiometricPrompt bound to a cipher; negative button = fallback. */
    private void showBiometricPrompt(String requestId, String title,
                                     String subtitle, Cipher cipher,
                                     BioCryptoAction action) {
        if (Build.VERSION.SDK_INT < 28) {
            biometricCallback(requestId, false, "Fingerprint unavailable on this Android version", "");
            return;
        }
        if (biometricCanAuthenticate() != BiometricManager.BIOMETRIC_SUCCESS) {
            biometricCallback(requestId, false, "Fingerprint unavailable — use PIN or password", "");
            return;
        }
        biometricActive = true;
        runOnUiThread(() -> {
            try {
                BiometricPrompt.Builder builder = new BiometricPrompt.Builder(this)
                        .setTitle(title)
                        .setSubtitle(subtitle)
                        .setDescription("Venomeum Wallet · password fallback always available")
                        .setNegativeButton("Use PIN / password", getMainExecutor(),
                                (dialog, which) -> biometricCallback(requestId, false,
                                        "Cancelled — use PIN or password", ""));
                if (Build.VERSION.SDK_INT >= 30) {
                    builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_STRONG);
                }
                BiometricPrompt prompt = builder.build();
                prompt.authenticate(new BiometricPrompt.CryptoObject(cipher),
                        new CancellationSignal(), getMainExecutor(),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                biometricCallback(requestId, false,
                                        String.valueOf(errString), "");
                            }
                            @Override
                            public void onAuthenticationFailed() {
                                // Prompt stays open for another finger try.
                            }
                            @Override
                            public void onAuthenticationSucceeded(
                                    BiometricPrompt.AuthenticationResult result) {
                                try {
                                    Cipher authed = result.getCryptoObject().getCipher();
                                    action.run(authed);
                                } catch (Exception e) {
                                    biometricCallback(requestId, false,
                                            "Fingerprint key invalid — re-enable fingerprint in Settings", "");
                                }
                            }
                        });
            } catch (Exception e) {
                biometricCallback(requestId, false,
                        "Fingerprint unavailable — use PIN or password", "");
            }
        });
    }

    /** Bridge exposed to one dapp tab only: request forwarding, no keys. */
    public class DappBridge {
        private final String tabId;
        DappBridge(String tabId) { this.tabId = tabId; }

        private boolean onBlankPage() {
            Tab t = findTab(tabId);
            if (t == null) return false;
            // t.url is authoritative AND bridge-thread safe; view.getUrl()
            // here threw off the UI thread / misreported blank pages.
            return isBlankUrl(t.url);
        }

        @JavascriptInterface
        public String favoritesJson() {
            if (!onBlankPage()) return "[]";
            return readJsonArray(KEY_FAVORITES).toString();
        }

        /** Clipboard paste, only from the local blank new-tab page. */
        @JavascriptInterface
        public String pasteText() {
            if (!onBlankPage()) return "";
            try {
                ClipboardManager cm = (ClipboardManager)
                        getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null && cm.hasPrimaryClip()
                        && cm.getPrimaryClip().getItemCount() > 0) {
                    CharSequence text = cm.getPrimaryClip().getItemAt(0)
                            .coerceToText(MainActivity.this);
                    return text == null ? "" : text.toString();
                }
            } catch (Exception ignored) { }
            return "";
        }

        /** Navigate this blank tab to an https URL entered by the user. */
        @JavascriptInterface
        public void navigate(String url) {
            Tab t = findTab(tabId);
            String target = normalizeUrl(url);
            if (t == null || !onBlankPage() || target == null) return;
            activeTabId = tabId;
            t.url = target;
            t.title = "";
            runOnUiThread(() -> {
                ensureView(t);
                t.view.loadUrl(target);
                t.loaded = true;
                syncTabVisibility();
                refreshTabBar();
                syncAddressBar();
                showDapp(true);
            });
            persistTabs();
            notifyTabsChanged();
        }

        @JavascriptInterface
        public void postMessage(String json) {
            Tab t = findTab(tabId);
            if (t == null) return;
            // Attach the native-verified origin + tab id, forward to the
            // wallet page, and bring the wallet forward for approvals.
            String payload;
            String method = "";
            try {
                JSONObject o = new JSONObject(json);
                o.put("origin", tabOrigin(t));
                o.put("tabId", tabId);
                method = o.optString("method", "");
                payload = o.toString();
            } catch (Exception e) {
                return;
            }
            // Only approval-bearing methods bring the wallet forward;
            // read-only calls (eth_chainId, eth_call...) stay in the tab.
            boolean needsApproval = method.equals("eth_requestAccounts")
                    || method.equals("wallet_requestPermissions")
                    || method.equals("personal_sign") || method.equals("eth_sign")
                    || method.equals("eth_signTypedData_v4") || method.equals("eth_signTypedData")
                    || method.equals("eth_sendTransaction") || method.equals("eth_signTransaction")
                    || method.equals("wallet_switchEthereumChain")
                    || method.equals("wallet_addEthereumChain")
                    || method.equals("solana_connect") || method.equals("solana_signMessage")
                    // v0.4.9 fix: Substrate approval methods were missing
                    // here in v0.4.8, so the approval sheet rendered in
                    // the hidden wallet WebView and faucet.flop.network
                    // enable() never completed (user device proof
                    // 2026-12-18). They must bring the wallet forward.
                    || method.equals("substrate_enable")
                    || method.equals("substrate_signRaw")
                    || method.equals("substrate_signPayload");
            if (needsApproval) {
                // Resume must return to the requesting tab.
                activeTabId = tabId;
                runOnUiThread(() -> { syncTabVisibility(); refreshTabBar(); });
                persistTabs();
                showDapp(false);
            }
            notifyWallet("window.__vwDappRequest && window.__vwDappRequest("
                    + JSONObject.quote(payload) + ")");
        }
    }

    // v0.4.0 local notifications: no server, no push service. The
    // wallet page decides (update/activity/faucet toggles); native
    // only checks the Android permission and posts the notification.
    private static final String NOTIFY_CHANNEL = "venomeum_local";
    private boolean notificationsGranted() {
        if (Build.VERSION.SDK_INT < 33) return true;
        return checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                == PackageManager.PERMISSION_GRANTED;
    }
    /* v0.5.2 Grok UX pack: per-category channels (Activity /
     * Faucet reminders / Wallet updates) with custom built-in
     * tones (drip/chime/victory, res/raw, <1s) + vibration choices.
     * Android channel sound/vibration are immutable once created,
     * so the channel id carries sound+vibration (channel
     * versioning): a changed choice creates a fresh channel that
     * actually applies, stale venomeum_<cat>_* channels are
     * deleted. DND / device silent always win — never forced.
     * No VIBRATE permission added: pattern is set on the channel
     * and the system decides; in-app haptics use
     * performHapticFeedback (no permission, respects settings). */
    private String toneRawName(String sound) {
        if ("drip".equals(sound)) return "venomeum_drip";
        if ("chime".equals(sound)) return "venomeum_chime";
        if ("victory".equals(sound)) return "venomeum_victory";
        return null;
    }
    private long[] vibrationPattern(String vibration) {
        if ("light".equals(vibration)) return new long[]{0, 80};
        if ("standard".equals(vibration)) return new long[]{0, 150};
        if ("attention".equals(vibration)) return new long[]{0, 100, 80, 100};
        return null; // off
    }
    private boolean postLocalNotification(int id, String title, String body,
                                          String category, String sound,
                                          String vibration) {
        if (!notificationsGranted()) return false;
        try {
            NotificationManager nm =
                    (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            String cat = "faucet".equals(category) || "updates".equals(category)
                    ? category : "activity";
            String snd = toneRawName(sound) != null || "silent".equals(sound)
                    ? sound : "default";
            String vib = vibrationPattern(vibration) != null
                    || "off".equals(vibration) ? vibration : "standard";
            String channelId = "venomeum_" + cat + "_" + snd + "_" + vib;
            String channelName = "faucet".equals(cat) ? "Faucet reminders"
                    : "updates".equals(cat) ? "Wallet updates" : "Activity alerts";
            String deepLink = "faucet".equals(cat) ? "faucets"
                    : "updates".equals(cat) ? "releases" : "activity";
            if (Build.VERSION.SDK_INT >= 26) {
                int importance = "activity".equals(cat)
                        ? NotificationManager.IMPORTANCE_HIGH
                        : "faucet".equals(cat)
                        ? NotificationManager.IMPORTANCE_DEFAULT
                        : NotificationManager.IMPORTANCE_LOW;
                NotificationChannel ch = new NotificationChannel(
                        channelId, channelName, importance);
                ch.setDescription(channelName + " (local only, no push service)");
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                String raw = toneRawName(snd);
                if ("silent".equals(snd)) {
                    ch.setSound(null, null);
                } else if (raw != null) {
                    int resId = getResources().getIdentifier(
                            raw, "raw", getPackageName());
                    if (resId != 0) {
                        ch.setSound(Uri.parse("android.resource://"
                                + getPackageName() + "/" + resId), attrs);
                    }
                } else {
                    ch.setSound(RingtoneManager.getDefaultUri(
                            RingtoneManager.TYPE_NOTIFICATION), attrs);
                }
                long[] pattern = vibrationPattern(vib);
                ch.enableVibration(pattern != null);
                if (pattern != null) ch.setVibrationPattern(pattern);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
                nm.createNotificationChannel(ch);
                // Channel versioning cleanup: drop stale versions of
                // this category so Settings stays clean.
                for (NotificationChannel old : nm.getNotificationChannels()) {
                    String oid = old.getId();
                    if (oid.startsWith("venomeum_" + cat + "_")
                            && !oid.equals(channelId)) {
                        nm.deleteNotificationChannel(oid);
                    }
                }
            }
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            open.putExtra("vw_deep_link", deepLink);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT
                    | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
            PendingIntent pi = PendingIntent.getActivity(this, id, open, flags);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(this, channelId)
                    : new Notification.Builder(this);
            b.setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(title == null ? "Venomeum Wallet" : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle()
                            .bigText(body == null ? "" : body))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .setVisibility(Notification.VISIBILITY_PRIVATE);
            nm.notify(id, b.build());
            return true;
        } catch (Exception e) {
            return false;
        }
    }
    private boolean postLocalNotification(int id, String title, String body,
                                          String sound) {
        return postLocalNotification(id, title, body, "activity", sound,
                "standard");
    }

    public class Bridge {
        /** v0.4.4: wallet page toggles FLAG_SECURE per screen. */
        @JavascriptInterface
        public void setSecureScreen(boolean on) {
            secureScreenWanted = on;
            applySecureFlag();
        }

        /** Store vault JSON: Keystore AES-GCM wrap, then app-private file. */
        @JavascriptInterface
        public boolean saveVault(String vaultJson) {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
                byte[] iv = cipher.getIV();
                byte[] ct = cipher.doFinal(vaultJson.getBytes(StandardCharsets.UTF_8));
                String blob = Base64.encodeToString(iv, Base64.NO_WRAP) + "."
                        + Base64.encodeToString(ct, Base64.NO_WRAP);
                File f = new File(getFilesDir(), VAULT_FILE);
                try (FileOutputStream out = new FileOutputStream(f)) {
                    out.write(blob.getBytes(StandardCharsets.UTF_8));
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String loadVault() {
            try {
                File f = new File(getFilesDir(), VAULT_FILE);
                if (!f.exists()) return "";
                byte[] raw = new byte[(int) f.length()];
                try (FileInputStream in = new FileInputStream(f)) {
                    int read = 0;
                    while (read < raw.length) {
                        int n = in.read(raw, read, raw.length - read);
                        if (n < 0) break;
                        read += n;
                    }
                }
                String blob = new String(raw, StandardCharsets.UTF_8).trim();
                String[] parts = blob.split("\\.", 2);
                byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
                byte[] ct = Base64.decode(parts[1], Base64.NO_WRAP);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(128, iv));
                return new String(cipher.doFinal(ct), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean hasVault() {
            return new File(getFilesDir(), VAULT_FILE).exists();
        }

        @JavascriptInterface
        public boolean deleteVault() {
            return new File(getFilesDir(), VAULT_FILE).delete();
        }


        /** v0.5.4 CORS fallback for the wallet page only (this bridge
         *  is never added to dapp tabs): https APIs without CORS
         *  headers (e.g. Zcash faucet claim) that the old file://
         *  universal-access origin could reach. Async; result returns
         *  via window.__vwHttpDone(id,status,body). Headers/body are
         *  never logged. Private/loopback hosts are refused. */
        @JavascriptInterface
        public void httpRequest(String id, String url, String method,
                                String headersJson, String body) {
            new Thread(() -> {
                int status = 0;
                String result = "";
                try {
                    URL u = new URL(url);
                    String host = u.getHost() == null ? ""
                            : u.getHost().toLowerCase();
                    if (!"https".equals(u.getProtocol())
                            || host.isEmpty() || host.equals("localhost")
                            || host.startsWith("127.") || host.startsWith("10.")
                            || host.startsWith("192.168.")
                            || host.matches("172\\.(1[6-9]|2[0-9]|3[01])\\..*")) {
                        throw new IllegalArgumentException("blocked url");
                    }
                    HttpURLConnection c =
                            (HttpURLConnection) u.openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    c.setRequestMethod(
                            method == null || method.isEmpty() ? "GET" : method);
                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject h = new JSONObject(headersJson);
                        java.util.Iterator<String> keys = h.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            c.setRequestProperty(k, h.optString(k));
                        }
                    }
                    if (body != null && !body.isEmpty()) {
                        c.setDoOutput(true);
                        try (java.io.OutputStream out = c.getOutputStream()) {
                            out.write(body.getBytes(StandardCharsets.UTF_8));
                        }
                    }
                    status = c.getResponseCode();
                    InputStream in = status >= 400
                            ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream buf = new ByteArrayOutputStream();
                        byte[] chunk = new byte[8192];
                        int n;
                        while ((n = in.read(chunk)) >= 0) {
                            buf.write(chunk, 0, n);
                            if (buf.size() > 2 * 1024 * 1024) break;
                        }
                        result = buf.toString("UTF-8");
                    }
                } catch (Exception e) {
                    status = 0;
                    result = String.valueOf(e.getMessage());
                }
                final int st = status;
                final String res = result;
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(
                            "window.__vwHttpDone && window.__vwHttpDone("
                            + JSONObject.quote(id == null ? "" : id) + ","
                            + st + "," + JSONObject.quote(res) + ")", null);
                });
            }).start();
        }

        /** Open a dapp URL in the active tab (new tab if none). */
        @JavascriptInterface
        public void openDapp(String url) {
            if (url == null || !url.startsWith("https://")) return;
            Tab t = activeTab();
            if (t == null) {
                createTab(url, true);
                return;
            }
            t.url = url;
            runOnUiThread(() -> {
                ensureView(t);
                t.view.loadUrl(url);
                t.loaded = true;
                syncTabVisibility();
                refreshTabBar();
                showDapp(true);
            });
            persistTabs();
            notifyTabsChanged();
        }

        /** Open a URL in a NEW tab. False at the 8-tab limit. */
        @JavascriptInterface
        public boolean newTab(String url) {
            return createTab(url, true) != null;
        }

        @JavascriptInterface
        public boolean switchTab(String id) {
            return MainActivity.this.switchTab(id, true);
        }

        @JavascriptInterface
        public boolean closeTab(String id) {
            return MainActivity.this.closeTab(id);
        }

        /** Tab list JSON: {tabs:[{id,url,title,active}],activeId,max}. */
        @JavascriptInterface
        public String getTabs() {
            return tabsJson();
        }

        @JavascriptInterface
        public void closeAllTabs() { MainActivity.this.closeAllTabs(); }

        @JavascriptInterface
        public void closeDapp() {
            showDapp(false);
        }

        /** v0.5.1 DRIP Queue bar show/hide + step label. */
        @JavascriptInterface
        public void setDripQueue(boolean active, String label) {
            runOnUiThread(() -> {
                if (dripQueueBar == null) return;
                dripQueueLabel.setText(label == null ? "" : label);
                dripQueueBar.setVisibility(active ? View.VISIBLE : View.GONE);
            });
        }

        /** v0.5.1: pin public address autofill to one faucet host. */
        @JavascriptInterface
        public void setFaucetAutofill(String address, String host) {
            faucetAutofillAddress = address == null ? "" : address;
            faucetAutofillHost = host == null ? "" : host;
        }

        /** Return to the active tab (no reload; loads if restored lazily). */
        @JavascriptInterface
        public void resumeDapp() {
            Tab t = activeTab();
            if (t == null) {
                createTab(NEW_TAB_URL, true);
                return;
            }
            runOnUiThread(() -> {
                if (!t.loaded) loadTab(t);
                syncTabVisibility();
                refreshTabBar();
                showDapp(true);
            });
        }

        /** Wallet page -> requesting tab only: resolve a provider request. */
        @JavascriptInterface
        public void dappRespondTab(String tabId, String id, String payloadJson) {
            Tab t = findTab(tabId);
            if (t == null || t.view == null) return;
            String js = "window.__vwResolve && window.__vwResolve("
                    + JSONObject.quote(id) + "," + JSONObject.quote(payloadJson) + ")";
            runOnUiThread(() -> t.view.evaluateJavascript(js, null));
        }

        /** Legacy: resolve on the active tab. */
        @JavascriptInterface
        public void dappRespond(String id, String payloadJson) {
            dappRespondTab(activeTabId, id, payloadJson);
        }

        /** Wallet page -> all tabs: provider event (chainChanged etc). */
        @JavascriptInterface
        public void dappEvent(String payloadJson) {
            String js = "window.__vwEvent && window.__vwEvent("
                    + JSONObject.quote(payloadJson) + ")";
            runOnUiThread(() -> {
                for (Tab t : snapshotTabs()) {
                    if (t.view != null && t.loaded) t.view.evaluateJavascript(js, null);
                }
            });
        }


        /** Fingerprint availability JSON: {available,code,reason}. */
        @JavascriptInterface
        public String biometricStatus() {
            return biometricStatusJson();
        }

        /** Enroll: fingerprint-authenticated encrypt of the wallet password. */
        @JavascriptInterface
        public void biometricEnroll(String requestId, String walletId, String password) {
            try {
                deleteBioKey(walletId);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, getOrCreateBioKey(walletId));
                showBiometricPrompt(requestId, "Enable fingerprint",
                        "Confirm fingerprint to protect this wallet", cipher,
                        authed -> {
                            byte[] iv = authed.getIV();
                            byte[] ct = authed.doFinal(
                                    password.getBytes(StandardCharsets.UTF_8));
                            JSONObject o = new JSONObject();
                            o.put("iv", Base64.encodeToString(iv, Base64.NO_WRAP));
                            o.put("ct", Base64.encodeToString(ct, Base64.NO_WRAP));
                            biometricCallback(requestId, true, "", o.toString());
                        });
            } catch (Exception e) {
                biometricCallback(requestId, false,
                        "Could not set up fingerprint — use PIN or password", "");
            }
        }

        /** Unlock: fingerprint-authenticated decrypt of the wallet password. */
        @JavascriptInterface
        public void biometricUnlock(String requestId, String walletId,
                                    String ivB64, String ctB64) {
            try {
                SecretKey key = getBioKey(walletId);
                if (key == null) {
                    biometricCallback(requestId, false,
                            "Fingerprint not set up — use PIN or password", "");
                    return;
                }
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128,
                        Base64.decode(ivB64, Base64.NO_WRAP)));
                showBiometricPrompt(requestId, "Unlock Venomeum Wallet",
                        "Use fingerprint to open this wallet", cipher,
                        authed -> {
                            byte[] plain = authed.doFinal(
                                    Base64.decode(ctB64, Base64.NO_WRAP));
                            JSONObject o = new JSONObject();
                            o.put("password", new String(plain, StandardCharsets.UTF_8));
                            biometricCallback(requestId, true, "", o.toString());
                        });
            } catch (Exception e) {
                biometricCallback(requestId, false,
                        "Fingerprint key invalid — use password, then re-enable in Settings", "");
            }
        }

        /** Confirm a sensitive action with fingerprint (crypto-bound). */
        @JavascriptInterface
        public void biometricConfirm(String requestId, String walletId, String actionLabel) {
            try {
                SecretKey key = getBioKey(walletId);
                if (key == null) {
                    biometricCallback(requestId, false,
                            "Fingerprint not set up — use PIN or password", "");
                    return;
                }
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, key);
                String label = (actionLabel == null || actionLabel.isEmpty())
                        ? "Confirm" : actionLabel;
                showBiometricPrompt(requestId, label,
                        "Use fingerprint to confirm", cipher,
                        authed -> {
                            authed.doFinal(new byte[]{1});
                            biometricCallback(requestId, true, "", "{}");
                        });
            } catch (Exception e) {
                biometricCallback(requestId, false,
                        "Fingerprint unavailable — use PIN or password", "");
            }
        }

        @JavascriptInterface
        public void biometricDisable(String walletId) {
            deleteBioKey(walletId);
        }

        /** Ask for runtime CAMERA permission (QR scan in wallet page). */
        @JavascriptInterface
        public void requestCamera() {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.CAMERA)
                        != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, 4101);
                }
            });
        }

        /** Wallet page pushes public browser status for the omnibox
         *  pill (label/accounts/connected origins/mode — no keys). */
        @JavascriptInterface
        public void setBrowserStatus(String json) {
            applyBrowserStatus(json);
        }

        @JavascriptInterface
        public void refreshTab() { refreshActiveTab(); }

        @JavascriptInterface
        public String getFavorites() { return readJsonArray(KEY_FAVORITES).toString(); }

        @JavascriptInterface
        public boolean addFavorite(String url, String title) {
            return MainActivity.this.addFavorite(normalizeUrl(url), title);
        }

        @JavascriptInterface
        public boolean removeFavorite(String url) {
            return MainActivity.this.removeFavorite(url);
        }

        @JavascriptInterface
        public String getHistory() { return readJsonArray(KEY_HISTORY).toString(); }

        @JavascriptInterface
        public void clearHistory() {
            writeJsonArray(KEY_HISTORY, new JSONArray());
            runOnUiThread(() -> {
                for (Tab t : snapshotTabs()) if (t.view != null) t.view.clearHistory();
            });
            notifyWallet("window.__vwHistoryChanged && window.__vwHistoryChanged()");
        }

        @JavascriptInterface
        public void clearCache() {
            runOnUiThread(MainActivity.this::clearBrowserCache);
        }

        @JavascriptInterface
        public String getSearchEngine() {
            return getSharedPreferences(PREFS, MODE_PRIVATE)
                    .getString(KEY_SEARCH, "duckduckgo");
        }

        @JavascriptInterface
        public void setSearchEngine(String engine) {
            String e = "google".equals(engine) || "bing".equals(engine)
                    || "none".equals(engine) ? engine : "duckduckgo";
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString(KEY_SEARCH, e).apply();
        }

        /** Notification permission state: granted|denied|not_required. */
        @JavascriptInterface
        public String notificationPermission() {
            if (Build.VERSION.SDK_INT < 33) return "not_required";
            return notificationsGranted() ? "granted" : "denied";
        }

        /** Ask for Android 13+ POST_NOTIFICATIONS permission. */
        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && !notificationsGranted()) {
                    requestPermissions(
                            new String[]{"android.permission.POST_NOTIFICATIONS"}, 4102);
                }
            });
        }

        /** Post a LOCAL notification (update/activity/faucet only). */
        @JavascriptInterface
        public boolean notifyLocal(int id, String title, String body, String sound) {
            String t = title == null ? "" : title.trim();
            String b = body == null ? "" : body.trim();
            if (t.isEmpty() || t.length() > 80 || b.length() > 240) return false;
            String snd = toneRawName(sound) != null || "silent".equals(sound)
                    ? sound : "default";
            return postLocalNotification(id, t, b, snd);
        }

        /** v0.5.2: per-category channel notification. */
        @JavascriptInterface
        public boolean notifyChannel(int id, String title, String body,
                                     String category, String sound,
                                     String vibration) {
            String t = title == null ? "" : title.trim();
            String b = body == null ? "" : body.trim();
            if (t.isEmpty() || t.length() > 80 || b.length() > 240) return false;
            return postLocalNotification(id, t, b, category, sound, vibration);
        }

        /** v0.5.2: preview a built-in custom tone (short, low volume). */
        @JavascriptInterface
        public boolean previewTone(String sound) {
            try {
                Uri uri;
                String raw = toneRawName(sound);
                if (raw != null) {
                    int resId = getResources().getIdentifier(
                            raw, "raw", getPackageName());
                    if (resId == 0) return false;
                    uri = Uri.parse("android.resource://" + getPackageName()
                            + "/" + resId);
                } else if ("default".equals(sound)) {
                    uri = RingtoneManager.getDefaultUri(
                            RingtoneManager.TYPE_NOTIFICATION);
                    if (uri == null) return false;
                } else {
                    return false;
                }
                runOnUiThread(() -> {
                    try {
                        MediaPlayer mp = new MediaPlayer();
                        mp.setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                .setContentType(
                                        AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build());
                        mp.setDataSource(MainActivity.this, uri);
                        mp.setVolume(0.6f, 0.6f);
                        mp.setOnCompletionListener(MediaPlayer::release);
                        mp.setOnErrorListener((p, what, extra) -> {
                            p.release(); return true;
                        });
                        mp.prepare();
                        mp.start();
                    } catch (Exception ignored) { }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** v0.5.2 semantic haptics: performHapticFeedback needs no
         *  permission and respects system haptic settings. */
        @JavascriptInterface
        public void haptic(String constant) {
            final int code;
            if ("CONFIRM".equals(constant)) {
                code = Build.VERSION.SDK_INT >= 30
                        ? HapticFeedbackConstants.CONFIRM
                        : HapticFeedbackConstants.CONTEXT_CLICK;
            } else if ("REJECT".equals(constant)) {
                code = Build.VERSION.SDK_INT >= 30
                        ? HapticFeedbackConstants.REJECT
                        : HapticFeedbackConstants.LONG_PRESS;
            } else if ("LONG_PRESS".equals(constant)) {
                code = HapticFeedbackConstants.LONG_PRESS;
            } else if ("CLOCK_TICK".equals(constant)) {
                code = HapticFeedbackConstants.CLOCK_TICK;
            } else {
                code = HapticFeedbackConstants.CONTEXT_CLICK;
            }
            runOnUiThread(() -> {
                if (webView != null) {
                    // No ignore-flags: system haptic setting wins.
                    webView.performHapticFeedback(code);
                }
            });
        }

        /** Open URL in the system browser (blocked-site fallback). */
        @JavascriptInterface
        public void openExternal(String url) {
            if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return;
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
            catch (Exception ignored) { }
        }
    }
}
