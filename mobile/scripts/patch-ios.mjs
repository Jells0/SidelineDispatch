// Adds what Apple checks for in review to the generated iPhone project.
// Runs in the cloud build after "npx cap sync ios".
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const dir = "ios/App/App";
const plist = dir + "/Info.plist";
const pb = (cmd) => { try { execFileSync("/usr/libexec/PlistBuddy", ["-c", cmd, plist], { stdio: "pipe" }); } catch (e) {} };
const setStr = (k, v) => { pb(`Delete :${k}`); pb(`Add :${k} string ${v}`); };

// 1. Why the app asks for the camera, photos and microphone (posting a clip). Without these iOS closes the app.
setStr("NSCameraUsageDescription", "Sideline Dispatch uses the camera so you can film and post a clip.");
setStr("NSMicrophoneUsageDescription", "Sideline Dispatch uses the microphone to record sound with the clips you film.");
setStr("NSPhotoLibraryUsageDescription", "Sideline Dispatch opens your photo library so you can pick a video to post.");
setStr("NSPhotoLibraryAddUsageDescription", "Sideline Dispatch can save clips you choose to your photo library.");

// 2. Only standard HTTPS encryption, so App Store Connect doesn't ask about export rules on every build.
pb("Delete :ITSAppUsesNonExemptEncryption"); pb("Add :ITSAppUsesNonExemptEncryption bool false");

// 3. Score alerts: background delivery + push entitlement.
pb("Delete :UIBackgroundModes"); pb("Add :UIBackgroundModes array"); pb("Add :UIBackgroundModes:0 string remote-notification");
fs.writeFileSync(dir + "/App.entitlements", `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>aps-environment</key><string>production</string>
</dict></plist>
`);
const proj = "ios/App/App.xcodeproj/project.pbxproj";
let p = fs.readFileSync(proj, "utf8");
if (!p.includes("CODE_SIGN_ENTITLEMENTS")) {
  p = p.replace(/(\s*)(PRODUCT_BUNDLE_IDENTIFIER = [^;]+;)/g, "$1$2$1CODE_SIGN_ENTITLEMENTS = App/App.entitlements;");
  fs.writeFileSync(proj, p);
}
// 5. iPhone only (no iPad), so App Store review needs no iPad screenshots.
p = fs.readFileSync(proj, "utf8").replace(/TARGETED_DEVICE_FAMILY = "?[0-9,]+"?;/g, "TARGETED_DEVICE_FAMILY = 1;");
fs.writeFileSync(proj, p);
console.log("entitlements set in", (p.match(/CODE_SIGN_ENTITLEMENTS/g) || []).length, "build configs");

// 4. Hand the push token to the Capacitor push plugin.
const ad = dir + "/AppDelegate.swift";
let s = fs.readFileSync(ad, "utf8");
if (!s.includes("didRegisterForRemoteNotificationsWithDeviceToken")) {
  const add = `
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;
  const i = s.lastIndexOf("}");
  s = s.slice(0, i) + add + s.slice(i);
  fs.writeFileSync(ad, s);
}
console.log("iPhone project patched");
