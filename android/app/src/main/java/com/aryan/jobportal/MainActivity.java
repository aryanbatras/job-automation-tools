package com.aryan.jobportal;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.HttpAuthHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.net.InetAddress;

/**
 * A thin WebView shell around the portal.
 *
 * Local mode finds the Mac by Bonjour (`_jobportal._tcp`), so the hotspot can
 * come and go without the address being typed again. Tunnel mode loads a fixed
 * HTTPS URL instead. The portal key is stored once and appended to the local
 * URL; the portal swaps it for its own cookie.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "portal";
    private static final String SERVICE_TYPE = "_jobportal._tcp";
    private static final int PORTAL_PORT = 4311;

    private SharedPreferences prefs;
    private WebView web;
    private FrameLayout root;
    private LinearLayout errorView;
    private TextView errorText;
    private ProgressBar spinner;
    private NsdManager nsd;
    private NsdManager.DiscoveryListener discovery;
    private WifiManager.MulticastLock multicastLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String pendingHost;
    private boolean resolving;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        buildUi();
        if (configured()) {
            connect();
        } else {
            showSetup("Paste the pairing link from the laptop.");
        }
    }

  // --- ui -----------------------------------------------------------------

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    private void buildUi() {
        root = new FrameLayout(this);

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new Client());
        web.setBackgroundColor(Color.WHITE);
        root.addView(web, match());

        spinner = new ProgressBar(this);
        FrameLayout.LayoutParams spinnerParams = new FrameLayout.LayoutParams(dp(40), dp(40), Gravity.CENTER);
        spinner.setLayoutParams(spinnerParams);
        root.addView(spinner);

        errorView = new LinearLayout(this);
        errorView.setOrientation(LinearLayout.VERTICAL);
        errorView.setGravity(Gravity.CENTER);
        errorView.setBackgroundColor(Color.WHITE);
        errorView.setPadding(dp(24), dp(24), dp(24), dp(24));
        errorView.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText("Cannot reach the portal");
        title.setTextSize(20);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        errorView.addView(title);

        errorText = new TextView(this);
        errorText.setTextSize(14);
        errorText.setGravity(Gravity.CENTER);
        errorText.setPadding(0, dp(8), 0, dp(20));
        errorView.addView(errorText);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER);

        Button retry = new Button(this);
        retry.setText("Retry");
        retry.setOnClickListener(view -> connect());
        actions.addView(retry);

        Button settingsButton = new Button(this);
        settingsButton.setText("Settings");
        settingsButton.setOnClickListener(view -> showSetup(null));
        actions.addView(settingsButton);

        errorView.addView(actions);
        root.addView(errorView, match());

        ImageButton gear = new ImageButton(this);
        gear.setImageResource(android.R.drawable.ic_menu_preferences);
        gear.setBackgroundColor(Color.TRANSPARENT);
        gear.setAlpha(0.45f);
        gear.setContentDescription("Connection settings");
        FrameLayout.LayoutParams gearParams = new FrameLayout.LayoutParams(dp(40), dp(40), Gravity.TOP | Gravity.END);
        gearParams.topMargin = dp(8);
        gearParams.rightMargin = dp(4);
        gear.setLayoutParams(gearParams);
        gear.setOnClickListener(view -> showSetup(null));
        root.addView(gear);

        setContentView(root);
    }

    private FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

  // --- connection ---------------------------------------------------------

    private boolean configured() {
        if ("remote".equals(prefs.getString("mode", "local"))) {
            return !prefs.getString("remote_url", "").isEmpty();
        }
        return prefs.getString("key", "").length() >= 16;
    }

    private void connect() {
        if (!configured()) {
            showSetup("Paste the pairing link from the laptop.");
            return;
        }
        errorView.setVisibility(View.GONE);
        spinner.setVisibility(View.VISIBLE);
        stopDiscovery();
        pendingHost = null;
        resolving = false;

        if ("remote".equals(prefs.getString("mode", "local"))) {
            web.loadUrl(prefs.getString("remote_url", ""));
        } else {
            String last = prefs.getString("last_host", "");
            startDiscovery();
            handler.postDelayed(() -> {
                if (pendingHost == null) {
                    stopDiscovery();
                    if (!last.isEmpty()) {
                        loadLocal(last);
                    } else {
                        showError("No portal announced on this network. Join the same Wi-Fi or hotspot as the Mac, then retry.");
                    }
                }
            }, 8000);
        }
    }

    private void loadLocal(String host) {
        prefs.edit().putString("last_host", host).apply();
        spinner.setVisibility(View.VISIBLE);
        errorView.setVisibility(View.GONE);
        web.loadUrl("http://" + host + ":" + PORTAL_PORT + "/?k=" + Uri.encode(prefs.getString("key", "")));
    }

    private void startDiscovery() {
        try {
            nsd = (NsdManager) getSystemService(Context.NSD_SERVICE);
            discovery = new NsdManager.DiscoveryListener() {
                @Override
                public void onDiscoveryStarted(String type) {
                }

                @Override
                public void onServiceFound(NsdServiceInfo info) {
                    if (resolving || pendingHost != null) return;
                    resolving = true;
                    try {
                        nsd.resolveService(info, new NsdManager.ResolveListener() {
                            @Override
                            public void onResolveFailed(NsdServiceInfo failed, int errorCode) {
                                resolving = false;
                            }

                            @Override
                            public void onServiceResolved(NsdServiceInfo resolved) {
                                resolving = false;
                                InetAddress address = resolved.getHost();
                                // Link-local IPv6 addresses carry a zone id and break URL parsing.
                                if (!(address instanceof java.net.Inet4Address)) return;
                                String host = address.getHostAddress();
                                if (host == null || host.isEmpty()) return;
                                pendingHost = host;
                                handler.post(() -> {
                                    stopDiscovery();
                                    loadLocal(host);
                                });
                            }
                        });
                    } catch (Exception ignored) {
                        resolving = false;
                    }
                }

                @Override
                public void onServiceLost(NsdServiceInfo info) {
                }

                @Override
                public void onDiscoveryStopped(String type) {
                }

                @Override
                public void onStartDiscoveryFailed(String type, int errorCode) {
                    resolving = false;
                }

                @Override
                public void onStopDiscoveryFailed(String type, int errorCode) {
                }
            };
            nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discovery);
        } catch (Exception ignored) {
            // Falls back to the last known host after the timeout.
        }
    }

    private void stopDiscovery() {
        if (nsd != null && discovery != null) {
            try {
                nsd.stopServiceDiscovery(discovery);
            } catch (Exception ignored) {
            }
        }
        discovery = null;
    }

    private void showError(String message) {
        spinner.setVisibility(View.GONE);
        errorText.setText(message);
        errorView.setVisibility(View.VISIBLE);
    }

  // --- settings -----------------------------------------------------------

    private void showSetup(String note) {
        ScrollView scroll = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(12), dp(20), dp(4));
        scroll.addView(box);

        if (note != null) {
            TextView hint = new TextView(this);
            hint.setText(note);
            hint.setTextSize(13);
            hint.setPadding(0, 0, 0, dp(12));
            box.addView(hint);
        }

        RadioGroup mode = new RadioGroup(this);
        mode.setOrientation(RadioGroup.HORIZONTAL);
        RadioButton local = new RadioButton(this);
        local.setText("Local network");
        local.setId(View.generateViewId());
        RadioButton remote = new RadioButton(this);
        remote.setText("HTTPS tunnel");
        remote.setId(View.generateViewId());
        mode.addView(local);
        mode.addView(remote);
        box.addView(mode);

        TextView localNote = new TextView(this);
        localNote.setText("Finds the Mac on the same Wi-Fi or hotspot. Paste the pairing link or key once.");
        localNote.setTextSize(12);
        localNote.setPadding(0, 0, 0, dp(6));
        box.addView(localNote);

        EditText link = new EditText(this);
        link.setHint("http://10.0.0.5:4311/?k=...  or the key alone");
        link.setText(prefs.getString("key", ""));
        link.setInputType(InputType.TYPE_CLASS_TEXT);
        box.addView(link);

        EditText url = new EditText(this);
        url.setHint("https://your-tunnel.example");
        url.setText(prefs.getString("remote_url", ""));
        url.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        box.addView(url);

        EditText user = new EditText(this);
        user.setHint("Tunnel username (optional)");
        user.setText(prefs.getString("remote_user", ""));
        box.addView(user);

        EditText pass = new EditText(this);
        pass.setHint("Tunnel password (optional)");
        pass.setText(prefs.getString("remote_pass", ""));
        pass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        box.addView(pass);

        boolean isRemote = "remote".equals(prefs.getString("mode", "local"));
        remote.setChecked(isRemote);
        local.setChecked(!isRemote);
        url.setVisibility(isRemote ? View.VISIBLE : View.GONE);
        user.setVisibility(isRemote ? View.VISIBLE : View.GONE);
        pass.setVisibility(isRemote ? View.VISIBLE : View.GONE);
        link.setVisibility(isRemote ? View.GONE : View.VISIBLE);
        localNote.setVisibility(isRemote ? View.GONE : View.VISIBLE);

        mode.setOnCheckedChangeListener((group, checked) -> {
            boolean tunnel = checked == remote.getId();
            url.setVisibility(tunnel ? View.VISIBLE : View.GONE);
            user.setVisibility(tunnel ? View.VISIBLE : View.GONE);
            pass.setVisibility(tunnel ? View.VISIBLE : View.GONE);
            link.setVisibility(tunnel ? View.GONE : View.VISIBLE);
            localNote.setVisibility(tunnel ? View.GONE : View.VISIBLE);
        });

        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle("Connect")
                .setView(scroll)
                .setPositiveButton("Save", null)
                .setNegativeButton("Cancel", null);
        AlertDialog dialog = builder.create();
        dialog.setCancelable(configured());
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            if (remote.isChecked()) {
                String target = url.getText().toString().trim();
                if (!target.startsWith("http://") && !target.startsWith("https://")) {
                    Toast.makeText(this, "Enter the full tunnel URL.", Toast.LENGTH_LONG).show();
                    return;
                }
                prefs.edit()
                        .putString("mode", "remote")
                        .putString("remote_url", target)
                        .putString("remote_user", user.getText().toString().trim())
                        .putString("remote_pass", pass.getText().toString())
                        .apply();
            } else {
                applyPairing(link.getText().toString().trim());
                if (prefs.getString("key", "").length() < 16) {
                    Toast.makeText(this, "Paste the pairing link or key from Settings → Phone access.", Toast.LENGTH_LONG).show();
                    return;
                }
                prefs.edit().putString("mode", "local").apply();
            }
            dialog.dismiss();
            connect();
        }));
        dialog.show();
    }

    private void applyPairing(String raw) {
        if (raw.isEmpty()) return;
        if (raw.startsWith("http://") || raw.startsWith("https://")) {
            Uri uri = Uri.parse(raw);
            String key = uri.getQueryParameter("k");
            if (key != null && key.length() >= 16) {
                prefs.edit().putString("key", key).apply();
            }
            String host = uri.getHost();
            if (host != null && !host.isEmpty()) {
                prefs.edit().putString("last_host", host).apply();
            }
        } else if (raw.length() >= 16) {
            prefs.edit().putString("key", raw).apply();
        }
    }

  // --- webview ------------------------------------------------------------

    private class Client extends WebViewClient {
        private boolean pageFailed;

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            pageFailed = false;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme();
            if ("http".equals(scheme) || "https".equals(scheme)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            spinner.setVisibility(View.GONE);
            if (!pageFailed) errorView.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            pageFailed = true;
            String detail = error.getDescription() == null ? "" : String.valueOf(error.getDescription());
            showError(detail + "\n\nCheck that the phone and the Mac are on the same network, then retry.");
        }

        @Override
        public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {
            String user = prefs.getString("remote_user", "");
            String pass = prefs.getString("remote_pass", "");
            if ("remote".equals(prefs.getString("mode", "local")) && !user.isEmpty()) {
                handler.proceed(user, pass);
            } else {
                handler.cancel();
                showError("This URL needs a username and password. Add them in Settings.");
            }
        }
    }

  // --- lifecycle ----------------------------------------------------------

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        try {
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                multicastLock = wifi.createMulticastLock("portal-discovery");
                multicastLock.setReferenceCounted(true);
                multicastLock.acquire();
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onPause() {
        if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        multicastLock = null;
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopDiscovery();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
