# JustVote — Retro Music Voting PWA

JustVote is a mobile-first Progressive Web App built with **Vue 3 (Composition API)**, **TypeScript**, **Vite**, **modular SCSS**, **Firebase (Auth + Cloud Firestore)**, and the **Apple iTunes Search API**.

## Features
- **Public Retro Crate Grid**: Browse active voting categories (decades, genres, all-time brackets) with vote counts and ballot status.
- **One Vote Per Category**: Enforced structurally via `categories/{categoryId}/votes/{uid}` and atomic Firestore `runTransaction` updates.
- **iTunes Song Search & 30s Previews**: Debounced catalog search with 600×600 album art and single-stream audio preview playback.
- **Post-Vote Leaderboard**: Unlocks Top 10 standings with vote percentage bars plus your exact overall rank, even outside the Top 10.
- **Admin Crate Studio**: Restricted to configured admin accounts (`VITE_ADMIN_UID` or `admins/{uid}`) to create categories and curate up to 10 starting tracks.
- **Installable PWA**: Configured with `vite-plugin-pwa`, Web App Manifest, offline banner, and in-app install prompt.


