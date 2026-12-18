# JustVote — Retro Music Voting PWA

JustVote is a mobile-first Progressive Web App built with **Vue 3 (Composition API)**, **TypeScript**, **Vite**, **modular SCSS**, **Firebase (Auth + Cloud Firestore)**, and the **Apple iTunes Search API**.

## Features
- **Public Retro Crate Grid**: Browse active voting categories (decades, genres, all-time brackets) with vote counts and ballot status.
- **One Vote Per Category**: Enforced structurally via `categories/{categoryId}/votes/{uid}` and atomic Firestore `runTransaction` updates.
- **iTunes Song Search & 30s Previews**: Debounced catalog search with 600×600 album art and single-stream audio preview playback.
- **Post-Vote Leaderboard**: Unlocks Top 10 standings with vote percentage bars plus your exact overall rank, even outside the Top 10.
- **Admin Crate Studio**: Restricted to configured admin accounts (`VITE_ADMIN_UID` or `admins/{uid}`) to create categories and curate up to 10 starting tracks.
- **Installable PWA**: Configured with `vite-plugin-pwa`, Web App Manifest, offline banner, and in-app install prompt.

## 100% Free-Tier Stack
- **Firebase Spark Plan (Free, no Blaze upgrade needed)**: Uses only client-side Firebase Authentication and Cloud Firestore with bounded one-time reads (`limit(50)` / `limit(200)`) and no Cloud Functions, Firebase Storage, or real-time polling.
- **Public iTunes Search API**: Free, keyless search and 30-second audio previews.
- **Static Hosting**: Builds to static files in `dist/` for free hosting on GitHub Pages or Vercel Hobby.

---

## 1. Firebase Setup (Auth, Firestore & `.env`)

1. Create a free project in the [Firebase Console](https://console.firebase.google.com/).
2. **Authentication**:
   - Go to **Build → Authentication → Sign-in method**.
   - Enable **Google**.
   - *(Optional)* Enable **Email/Password** if you want users to register and sign in with email and password.
3. **Cloud Firestore**:
   - Go to **Build → Firestore Database** and create a database in production mode.
4. **Environment Variables**:
   - Copy `.env.example` to `.env`:
     ```bash
     cp .env.example .env
     ```
   - Fill in your Firebase Web App credentials from **Project Settings → Your apps → Web app**:
     - `VITE_FIREBASE_API_KEY`
     - `VITE_FIREBASE_AUTH_DOMAIN`
     - `VITE_FIREBASE_PROJECT_ID`
     - `VITE_FIREBASE_STORAGE_BUCKET`
     - `VITE_FIREBASE_MESSAGING_SENDER_ID`
     - `VITE_FIREBASE_APP_ID`
     - `VITE_FIREBASE_DATABASE_ID` (leave as `(default)` for standard Firestore databases)
   - Set `VITE_ADMIN_UID` to your Firebase Auth user UID (comma-separated for multiple admins).

---

## 2. Applying `firestore.rules`

The repository includes hardened security rules in `firestore.rules` that enforce:
- Public read access for active categories and tracks.
- Admin-only category creation, toggling, and initial Top 10 seeding.
- Authenticated atomic voting (`votes/{uid}` document creation paired with `+1` increments on `tracks/{trackId}` and `categories/{categoryId}`).
- Strict prevention of duplicate votes, count inflation, and shadow fields.

### Deploying Rules
1. In the Firebase Console, open **Firestore Database → Rules** and paste the contents of `firestore.rules`, or deploy via Firebase CLI:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase init firestore
   firebase deploy --only firestore:rules
   ```
2. If you self-host with your own `VITE_ADMIN_UID`, either add your UID document under `admins/{yourUid}` (with `{ uid: "yourUid", createdAt: <timestamp> }`) in Firestore or update `isBootstrappedAdmin()` in `firestore.rules` to your verified email address.

---

## 3. Running Locally

```bash
npm install
npm run dev
```

Run type-checking and production build:
```bash
npm run lint
npm run build
```

---

## 4. Free Deployment on GitHub Pages

JustVote uses **hash routing (`createWebHashHistory`)**, so deep links like `/#/category/1980` work on static hosts without server-side rewrite rules.

1. Set the Vite `base` path to match your GitHub repository name:
   - Either pass `VITE_BASE_URL="/your-repo-name/"` during build, or edit `vite.config.ts`:
     ```ts
     const base = process.env.VITE_BASE_URL || '/your-repo-name/';
     ```
   *(If deploying to a custom domain or `username.github.io`, keep `base = '/'`.)*
2. Add your `VITE_FIREBASE_*` and `VITE_ADMIN_UID` values as **Repository Secrets** in GitHub (**Settings → Secrets and variables → Actions**).
3. Build and publish the `dist/` folder using GitHub Actions (e.g. `actions/upload-pages-artifact` + `actions/deploy-pages`) or `gh-pages`:
   ```bash
   VITE_BASE_URL="/your-repo-name/" npm run build
   npx gh-pages -d dist
   ```
4. Add your GitHub Pages domain (e.g., `username.github.io`) under **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works in production.
