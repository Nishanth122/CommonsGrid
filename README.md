# CommonsGrid

**CommonsGrid** is a website-first, responsive Progressive Web App (PWA) with a standalone **Capacitor Android (.apk)** build that combines a **Neighborhood Library of Things (Normal Mode)** with an offline-first **Reverse-Amazon Emergency Grid (Crisis Mode)**.

---

## Architecture Highlights

1. **Manual + Automatic Network Mode Switching**
   - Header toggle lets any user or volunteer manually switch between **Normal Mode** and **Crisis Mode** anytime.
   - Continuous connection monitor (`navigator.onLine`, Network Information API, and `/ping.json` latency checks):
     - **Strong Network**: Defaults to Normal Mode (unless manually overridden or an Admin/Govt disaster alert is active for the user's area).
     - **Patchy / Slow Network**: Shows a one-tap warning banner: *"Connection is unstable. Switch to lightweight Crisis Mode?"*
     - **Offline**: Automatically switches into zero-login Crisis Mode using cached PWA assets.

2. **Government Disaster Early-Warning Proxy (`functions/src/index.ts`)**
   - Firebase Cloud Function (`fetchGovtAlerts`, routed via `/api/govt-alerts`) proxies **NDMA SACHET** (India CAP 1.2 RSS/XML) and **GDACS** (global fallback) with CORS headers and 3-minute caching.
   - Matches incoming alerts to the user's GPS coordinates/district and triggers Push + In-App Early Warning notifications with quick actions to **Download Offline Map** and **Prepare / Switch to Crisis Mode**.

3. **Admin Command & Live Presentation Panel (`/admin`)**
   - Role-protected Admin Dashboard (`users/{uid}.role === 'admin'` via Firebase Auth, with an instant Presentation Commander demo mode when `.env` keys are unset).
   - **Trigger Area Disaster**: Click-to-pick map epicenter + radius slider + disaster type (`Flood`, `Power Outage`, `Heatwave`, `Cyclone`) + master **Activate Disaster for This Area** toggle.
   - **Simulate Govt Alert**: One-click realistic NDMA SACHET CAP 1.2 warning banner + push notification.
   - **Network Simulator**: Override live network state (`Online` / `Patchy` / `Offline` / `Real`).
   - Approve/revoke volunteers, manage Library of Things inventory, convert specific Library items into Crisis `"I HAVE"` pins, and **Reset Demo State**.

4. **Dual-Mode Mapping & Shortest-Path Volunteer Routing**
   - **Online**: Google Maps JavaScript API + Directions API calculates real-time pickup-to-delivery shortest paths pairing the nearest volunteer / `"I HAVE"` supply pin to the most urgent `"I NEED"` request.
   - **Offline / Patchy**: **"Download Neighborhood Map"** caches local OpenStreetMap tiles (`z13–z15`) into Cache Storage (`commonsgrid-osm-tiles-v1`). Automatically switches to Leaflet offline tiles + **GPS Compass & Distance Guide** (Haversine distance + live directional bearing).

5. **Mobile-App-Only Bluetooth Mesh (`Capacitor.isNativePlatform()`)**
   - Strictly restricted to the standalone Capacitor Android app. Desktop/web browsers never run BLE and show a subtle badge: *"Offline Bluetooth Mesh available in the CommonsGrid Mobile App"*.
   - Inside the Android APK's Crisis Mode, provides a **Bluetooth Mesh Chat & Relay** panel powered by `@capacitor-community/bluetooth-le` + IndexedDB store-and-forward queue (`msgId`, `hopCount / maxHops`, auto-sync to Cloud Firestore when any phone regains signal).

---

## 1. Live HTTPS Cloud Deployment (Firebase Hosting + Firestore + Functions)

> No `localhost` required — deploys directly to a live `https://<your-project>.web.app` HTTPS URL.

### Step 1: Configure `.env`
Copy `.env.example` to `.env` and fill in your Firebase Web App config and Google Maps API Key (with **Maps JavaScript API** & **Directions API** enabled):

```bash
cp .env.example .env
```

### Step 2: Point `.firebaserc` to your Firebase Project
Edit `.firebaserc` and replace `YOUR_FIREBASE_PROJECT_ID` with your actual Firebase project ID (or run `npx firebase use --add`).

### Step 3: Deploy Everything Live to Public HTTPS
```bash
# Log in to Firebase CLI once
npx firebase login

# Install Cloud Functions dependencies & compile TypeScript
npm --prefix functions install
npm --prefix functions run build

# Build production PWA bundle
npm run build

# Deploy Hosting (HTTPS + Security Headers), Firestore & Storage Rules, Indexes, and Cloud Functions
npx firebase deploy

# Grant Admin Custom Claim to the project owner (backend-only via Admin SDK — never client-side)
# Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service account JSON first:
node functions/scripts/grant-admin.mjs admin@yourdomain.org
```

### Adaptive Security Hardening Summary
- **Normal Mode & `/admin` (Strict):**
  - Deny-by-default `firestore.rules` & `storage.rules` (`allow read, write: if false`).
  - Admin privileges strictly enforced via verified Firebase Auth Custom Claims (`request.auth.token.admin == true`) on backend rules and `/api/admin/verify`.
  - Ownership checks (`resource.data.ownerId == request.auth.uid`) on listings & bookings; condition photos restricted to JPEG/PNG/WebP under 5 MB.
  - Strict HTTP security headers in `firebase.json` (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`).
  - Optional Firebase App Check (reCAPTCHA Enterprise) on Web when online; Android enforces HTTPS-only (`usesCleartextTraffic="false"` + `network_security_config.xml`), `allowBackup="false"`, and disabled WebView debugging in release builds.
- **Crisis Mode (Zero-Friction, Offline-Resilient Guardrails):**
  - No login barriers, email verification, or blocking CAPTCHAs/App Check handshakes (silent background Anonymous Auth attempted only when online).
  - Local zero-network XSS sanitization (`sanitizeText` + `escapeHtml` on Leaflet popups; zero `dangerouslySetInnerHTML`), strict max lengths, and per-device anti-spam cooldowns.
  - Lightweight BLE Mesh protection: strict 480-byte max packet size, `msgId` deduplication, max hop TTL (`<= 5`), and zero-handshake SHA-256 packet integrity tags.

Your live public HTTPS URL will be printed immediately (e.g., `https://<project-id>.web.app`), with `/admin` for the Command Dashboard and `/api/govt-alerts` serving live NDMA SACHET + GDACS feeds.

---

## 2. Standalone Android Mobile App (`.apk`) Build Commands (Capacitor)

The Capacitor Android project runs completely independently from bundled offline assets (`webDir: 'dist'`, `androidScheme: 'https'`) with **zero laptop or localhost dependency**.

All required Android 12+ Bluetooth Mesh, GPS, Camera, and Notification permissions (`BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, `BLUETOOTH_ADVERTISE`, `ACCESS_FINE_LOCATION`, `CAMERA`, `POST_NOTIFICATIONS`) are pre-configured in `android/app/src/main/AndroidManifest.xml`.

### Build Standalone Debug `.apk` (ready to sideload on any Android phone)
```bash
# 1. Build production web assets
npm run build

# 2. Sync web bundle & Capacitor native plugins into Android project
npx cap sync android

# 3. Compile standalone Android APK (Windows PowerShell)
cd android
.\gradlew.bat assembleDebug
```

**Output APK path:**
`android/app/build/outputs/apk/debug/app-debug.apk`

### Build Signed Release `.apk` (for distribution)
```bash
cd android
.\gradlew.bat assembleRelease
```

### Open in Android Studio (optional)
```bash
npx cap open android
```
