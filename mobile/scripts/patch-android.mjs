// Run after `npx cap add android` / `npx cap sync android` (the cloud build does this).
// Adds what the Android app needs on top of the Capacitor defaults:
//  - Google's "WebView API for Ads", so the site's AdSense ads keep earning inside the app
//  - third-party cookies for those ads
//  - the build number (versionCode) from the cloud build, so every upload to Google Play is newer
import fs from "fs";
const versionCode = parseInt(process.env.VERSION_CODE || "1", 10);
const versionName = process.env.VERSION_NAME || "0.1." + versionCode;
const must = (file, find, repl) => {
  const s = fs.readFileSync(file, "utf8");
  if (s.includes(repl)) return;
  if (!s.includes(find)) throw new Error(`patch-android: "${find}" not found in ${file}`);
  fs.writeFileSync(file, s.replace(find, repl));
};

// 1) MainActivity: register the app's web view with Google Mobile Ads
fs.writeFileSync("android/app/src/main/java/com/sidelinedispatch/app/MainActivity.java", `package com.sidelinedispatch.app;

import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.google.android.gms.ads.MobileAds;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        WebView web = getBridge().getWebView();
        // AdSense ads on the site need these to fill and to be counted as app traffic
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        MobileAds.registerWebView(web);
    }
}
`);

// 2) the Google Mobile Ads library
must("android/app/build.gradle", "dependencies {", "dependencies {\n    implementation 'com.google.android.gms:play-services-ads:24.4.0'");

// 3) manifest: use the WebView API for Ads (no separate AdMob app ID needed for this)
must("android/app/src/main/AndroidManifest.xml", "</application>",
  '    <meta-data android:name="com.google.android.gms.ads.INTEGRATION_MANAGER" android:value="webview" />\n    </application>');

// 4) build number
let g = fs.readFileSync("android/app/build.gradle", "utf8");
g = g.replace(/versionCode \d+/, "versionCode " + versionCode).replace(/versionName "[^"]*"/, 'versionName "' + versionName + '"');
fs.writeFileSync("android/app/build.gradle", g);
console.log("patch-android: ads web view + versionCode", versionCode, versionName);
