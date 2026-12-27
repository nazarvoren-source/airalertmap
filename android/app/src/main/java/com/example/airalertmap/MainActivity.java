package com.example.airalertmap;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private WebView web;
    private LinearLayout welcome;
    private FrameLayout root;
    private ProgressBar progress;
    private SharedPreferences prefs;
    private String currentUrl;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("airguard", MODE_PRIVATE);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0b111b"));
        welcome = new LinearLayout(this);
        welcome.setOrientation(LinearLayout.VERTICAL);
        welcome.setGravity(Gravity.CENTER);
        welcome.setPadding(dp(28), dp(32), dp(28), dp(32));
        welcome.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        TextView logo = label("AIRGUARD.", 34, "#edf3fc", true); logo.setGravity(Gravity.CENTER); welcome.addView(logo);
        TextView sub = label("UKRAINE MONITORING", 11, "#6da6ff", false); sub.setGravity(Gravity.CENTER); sub.setPadding(0, dp(8), 0, dp(35)); welcome.addView(sub);
        welcome.addView(label("Карта воздушных тревог", 21, "#edf3fc", true));
        TextView description = label("Мультиисточниковый консенсус, треки БПЛА и watchdog в реальном времени.", 13, "#91a6c4", false); description.setPadding(0, dp(12), 0, dp(28)); welcome.addView(description);
        welcome.addView(label("Адрес вашего AirGuard сервера", 12, "#c3d6f2", true));
        final EditText url = new EditText(this); url.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI); url.setHint("https://ваш-сервер.example"); url.setHintTextColor(Color.parseColor("#607897")); url.setTextColor(Color.WHITE); url.setTextSize(14); url.setPadding(dp(14), dp(16), dp(14), dp(16)); url.setSingleLine(true); url.setBackgroundColor(Color.parseColor("#17273e")); welcome.addView(url);
        String bundled = ""; try { bundled = (String) Class.forName("com.example.airalertmap.BuildConfig").getField("SERVER_URL").get(null); } catch (Exception ignored) {} String saved = prefs.getString("server", bundled); if (saved.length() > 0) url.setText(saved);
        Button connect = new Button(this); connect.setText("Подключиться"); connect.setTextColor(Color.WHITE); connect.setBackgroundColor(Color.parseColor("#3478f6")); connect.setPadding(dp(18), dp(14), dp(18), dp(14)); LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT); params.topMargin = dp(14); welcome.addView(connect, params);
        connect.setOnClickListener(new View.OnClickListener() { public void onClick(View view) { String value = url.getText().toString().trim(); if (!value.startsWith("https://") && !value.startsWith("http://")) value = "https://" + value; if (!android.util.Patterns.WEB_URL.matcher(value).matches()) { Toast.makeText(MainActivity.this, "Введите корректный URL сервера", Toast.LENGTH_LONG).show(); return; } prefs.edit().putString("server", value).commit(); connect(value); } });
        TextView guide = label("Разверните сервер по гайду в GitHub-репозитории, затем вставьте публичный URL сюда. Адрес сохраняется на устройстве.", 11, "#7e97b9", false); guide.setPadding(0, dp(18), 0, dp(24)); welcome.addView(guide);
        welcome.addView(label("Не заменяет официальные оповещения. Следуйте инструкциям местных властей.", 10, "#e2b56b", false));
        root.addView(welcome);
        web = new WebView(this); web.setVisibility(View.GONE); web.setBackgroundColor(Color.parseColor("#0b111b")); web.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings ws = web.getSettings(); ws.setJavaScriptEnabled(true); ws.setDomStorageEnabled(true); ws.setAllowFileAccess(false); ws.setCacheMode(WebSettings.LOAD_DEFAULT); ws.setUserAgentString(ws.getUserAgentString() + " AirGuardAndroid/1.0.0");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String target) { if (target.startsWith("https://t.me/") || target.startsWith("https://github.com/")) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target))); return true; } return false; }
            @Override public void onPageFinished(WebView view, String target) { progress.setVisibility(View.GONE); }
            @Override public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) { progress.setVisibility(View.GONE); Toast.makeText(MainActivity.this, "Нет связи: " + description, Toast.LENGTH_LONG).show(); }
        });
        web.setWebChromeClient(new WebChromeClient() { @Override public void onProgressChanged(WebView view, int p) { progress.setVisibility(p < 100 ? View.VISIBLE : View.GONE); } });
        web.setDownloadListener(new DownloadListener() { public void onDownloadStart(String target, String userAgent, String contentDisposition, String mimetype, long contentLength) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target))); } });
        root.addView(web);
        progress = new ProgressBar(this); FrameLayout.LayoutParams pp = new FrameLayout.LayoutParams(dp(34), dp(34)); pp.gravity = Gravity.CENTER; progress.setLayoutParams(pp); progress.setVisibility(View.GONE); root.addView(progress);
        setContentView(root);
        if (saved.length() > 0) connect(saved);
        Uri deep = getIntent() != null ? getIntent().getData() : null;
        if (deep != null && "airalert".equals(deep.getScheme())) {
            String id = deep.getLastPathSegment();
            prefs.edit().putString("deeplink", id == null ? "" : id).apply();
        }
    }
    private String deepLinkSuffix(String value) {
        String id = prefs.getString("deeplink", "");
        if (id == null || id.length() == 0) return value;
        prefs.edit().remove("deeplink").apply();
        return value + (value.contains("?") ? "&" : "?") + "event=" + id;
    }
    private void connect(String value) { currentUrl = value; welcome.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); progress.setVisibility(View.VISIBLE); web.loadUrl(deepLinkSuffix(value)); }
    private TextView label(String text, int size, String color, boolean bold) { TextView tv = new TextView(this); tv.setText(text); tv.setTextSize(size); tv.setTextColor(Color.parseColor(color)); if (bold) tv.setTypeface(Typeface.DEFAULT_BOLD); return tv; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    @Override public void onBackPressed() { if (web.getVisibility() == View.VISIBLE && web.canGoBack()) web.goBack(); else if (web.getVisibility() == View.VISIBLE) { web.setVisibility(View.GONE); welcome.setVisibility(View.VISIBLE); } else super.onBackPressed(); }
    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
}
