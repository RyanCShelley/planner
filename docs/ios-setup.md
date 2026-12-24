# Building the Helm iPhone App & Quick Access Widgets

Helm ships as a bundled offline-first Capacitor iOS app (`app.holdthehelm.ios`) with:
- Permanent iOS microphone permission (asks once, remembered in **Settings → Helm → Microphone**)
- Instant local cache (IndexedDB) + offline write queue & auto-sync
- Native Google Sign-In (`app.holdthehelm.ios://auth/callback`)
- Native Home Screen (**Small** + **Medium Quick Access**) and **Lock Screen** widgets (**Speak to Pilot**, **Add task**, **Devotional**)

---

## 1. One-time environment file (`.env.app`)
Create `.env.app` in the repository root (gitignored):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
NEXT_PUBLIC_HELM_API_ORIGIN=https://<your-production-helm-domain>
```

Also ensure `app.holdthehelm.ios://auth/callback` is listed under **Supabase → Authentication → URL Configuration → Redirect URLs**.

---

## 2. Build the offline bundle & sync into Xcode
From your Mac terminal in the repo root:

```bash
npm install
npm run build:ios
npx cap sync ios
```

Open the Xcode project:

```bash
open ios/App/App.xcodeproj
```

---

## 3. Add the `HelmWidget` Extension Target in Xcode (one time, ~3 minutes)
All SwiftUI widget code is already written in `ios/App/HelmWidget/`:

1. In Xcode, choose **File → New → Target… → iOS → Widget Extension**.
2. Name it **`HelmWidget`**, Bundle ID **`app.holdthehelm.ios.HelmWidget`**, uncheck *Include Configuration App Intent* and *Include Live Activity*, and click **Finish** (click **Activate** if prompted).
3. Delete the placeholder Swift files Xcode generated inside the new `HelmWidget` group, then drag **`ios/App/HelmWidget/HelmWidgetBundle.swift`** and **`ios/App/HelmWidget/HelmWidget.swift`** into the `HelmWidget` target (uncheck *Copy items if needed*, check Target Membership = **HelmWidget**).
4. In **Signing & Capabilities** for **both** the **`App`** target and the **`HelmWidget`** target:
   - Select your **Apple Developer Team**.
   - Confirm **App Groups** includes **`group.app.holdthehelm.ios`** (already declared in `App.entitlements` and `HelmWidget.entitlements`).

*(Note: `WidgetBridgePlugin.swift` is already added to the `App` target in `project.pbxproj`.)*

---

## 4. Install on your iPhone
1. Plug in your iPhone (or archive & upload to TestFlight).
2. Select the **`App`** scheme and your iPhone, then press **Run (`⌘R`)**.
3. On your iPhone Home Screen, long-press → **`+`** → search **Helm** → add **Helm Quick Access** (Small or Medium) — or add **Speak to Pilot** / **Quick Capture** to your Lock Screen!
