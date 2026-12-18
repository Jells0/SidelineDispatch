// App Store signing for the cloud build, through the App Store Connect API.
//   node scripts/asc-sign.mjs setup    -> makes a distribution certificate + App Store profile for this run
//   node scripts/asc-sign.mjs cleanup  -> deletes that profile and revokes that certificate
// Builds already uploaded keep working after the certificate is revoked (Apple re-signs App Store builds).
// Needs env: TEAM, KEY_ID, ISSUER, KEYFILE (path to AuthKey .p8), BUNDLE, RUNNER_TEMP, GITHUB_ENV
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const { KEY_ID, ISSUER, KEYFILE, BUNDLE, RUNNER_TEMP, GITHUB_ENV } = process.env;
const API = "https://api.appstoreconnect.apple.com/v1";
const b64u = (b) => Buffer.from(b).toString("base64url");

function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "ES256", kid: KEY_ID, typ: "JWT" }));
  const body = b64u(JSON.stringify({ iss: ISSUER, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" }));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: fs.readFileSync(KEYFILE, "utf8"), dsaEncoding: "ieee-p1363" });
  return head + "." + body + "." + b64u(sig);
}
async function api(method, p, body) {
  const r = await fetch(API + p, {
    method,
    headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : {};
}
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "inherit"] }).toString();
const setEnv = (k, v) => fs.appendFileSync(GITHUB_ENV, `${k}=${v}\n`);

async function setup() {
  const dir = path.join(RUNNER_TEMP, "sign");
  fs.mkdirSync(dir, { recursive: true });
  const key = path.join(dir, "dist.key"), csr = path.join(dir, "dist.csr"), cer = path.join(dir, "dist.cer");

  // 1. certificate
  sh("openssl", ["req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", csr, "-subj", "/CN=Sideline Dispatch CI/O=Sideline Dispatch/C=US"]);
  const csrText = fs.readFileSync(csr, "utf8");
  let cert;
  try {
    cert = await api("POST", "/certificates", { data: { type: "certificates", attributes: { certificateType: "DISTRIBUTION", csrContent: csrText } } });
  } catch (e) {
    if (!/409|limit|maximum/i.test(String(e))) throw e;
    // limit reached (left over from a build that stopped early): revoke certificates this workflow made, then retry
    const list = await api("GET", "/certificates?filter[certificateType]=DISTRIBUTION&limit=50");
    for (const c of list.data) if ((c.attributes.name || "").includes("Sideline Dispatch CI") || (c.attributes.displayName || "").includes("Sideline Dispatch CI")) {
      console.log("Revoking leftover CI certificate", c.id); await api("DELETE", "/certificates/" + c.id);
    }
    cert = await api("POST", "/certificates", { data: { type: "certificates", attributes: { certificateType: "DISTRIBUTION", csrContent: csrText } } });
  }
  const certId = cert.data.id;
  setEnv("CERT_ID", certId);
  fs.writeFileSync(cer, Buffer.from(cert.data.attributes.certificateContent, "base64"));
  console.log("Distribution certificate made:", certId);

  // 2. keychain with the certificate
  const kc = path.join(dir, "ci.keychain-db"), kcPass = crypto.randomBytes(12).toString("hex");
  sh("security", ["create-keychain", "-p", kcPass, kc]);
  sh("security", ["set-keychain-settings", "-lut", "21600", kc]);
  sh("security", ["unlock-keychain", "-p", kcPass, kc]);
  sh("security", ["import", key, "-k", kc, "-T", "/usr/bin/codesign", "-T", "/usr/bin/security"]);
  sh("security", ["import", cer, "-k", kc, "-T", "/usr/bin/codesign"]);
  sh("security", ["set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", kcPass, kc]);
  const existing = sh("security", ["list-keychains", "-d", "user"]).split("\n").map(s => s.trim().replace(/"/g, "")).filter(Boolean);
  sh("security", ["list-keychains", "-d", "user", "-s", kc, ...existing]);
  console.log(sh("security", ["find-identity", "-v", "-p", "codesigning", kc]));

  // 3. App Store provisioning profile
  const bid = await api("GET", "/bundleIds?filter[identifier]=" + encodeURIComponent(BUNDLE));
  const b = bid.data.find(x => x.attributes.identifier === BUNDLE);
  if (!b) throw new Error("App ID " + BUNDLE + " is not registered");
  const name = "Sideline Dispatch CI " + Date.now();
  const prof = await api("POST", "/profiles", { data: { type: "profiles", attributes: { name, profileType: "IOS_APP_STORE" },
    relationships: { bundleId: { data: { type: "bundleIds", id: b.id } }, certificates: { data: [{ type: "certificates", id: certId }] } } } });
  setEnv("PROFILE_ID", prof.data.id);
  setEnv("PROFILE_NAME", name);
  const content = Buffer.from(prof.data.attributes.profileContent, "base64");
  for (const d of [path.join(os.homedir(), "Library/MobileDevice/Provisioning Profiles"), path.join(os.homedir(), "Library/Developer/Xcode/UserData/Provisioning Profiles")]) {
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, prof.data.attributes.uuid + ".mobileprovision"), content);
  }
  console.log("App Store profile made:", name);

  // 4. point only the app target at this certificate + profile (manual signing)
  const proj = "ios/App/App.xcodeproj/project.pbxproj";
  let p = fs.readFileSync(proj, "utf8"), n = 0;
  p = p.replace(/buildSettings = \{([^{}]*?)\};/g, (m, inner) => {
    if (!inner.includes("PRODUCT_BUNDLE_IDENTIFIER = " + BUNDLE)) return m;
    n++;
    inner = inner.replace(/\n\s*("?CODE_SIGN_IDENTITY(\[sdk=iphoneos\*\])?"?|CODE_SIGN_STYLE|DEVELOPMENT_TEAM|PROVISIONING_PROFILE_SPECIFIER|PROVISIONING_PROFILE) = [^;]*;/g, "");
    return "buildSettings = {" + inner.replace(/\s*$/, "") +
      "\n\t\t\t\tCODE_SIGN_STYLE = Manual;\n\t\t\t\tCODE_SIGN_IDENTITY = \"Apple Distribution\";\n\t\t\t\t\"CODE_SIGN_IDENTITY[sdk=iphoneos*]\" = \"Apple Distribution\";" +
      "\n\t\t\t\tDEVELOPMENT_TEAM = " + process.env.TEAM + ";\n\t\t\t\tPROVISIONING_PROFILE_SPECIFIER = \"" + name + "\";\n\t\t\t};";
  });
  fs.writeFileSync(proj, p);
  console.log("App target set to manual App Store signing in", n, "build configs");
  if (!n) throw new Error("App target build settings not found");
}

async function cleanup() {
  const { PROFILE_ID, CERT_ID } = process.env;
  if (PROFILE_ID) { try { await api("DELETE", "/profiles/" + PROFILE_ID); console.log("Profile deleted"); } catch (e) { console.log(String(e)); } }
  if (CERT_ID) { try { await api("DELETE", "/certificates/" + CERT_ID); console.log("Certificate revoked"); } catch (e) { console.log(String(e)); } }
}

const cmd = process.argv[2];
(cmd === "setup" ? setup() : cleanup()).catch(e => { console.error(String(e)); process.exit(1); });
