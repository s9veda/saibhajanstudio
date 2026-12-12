# Requirements

Functional scope migrated from `saisongs` into one Expo + Cloudflare Workers application across web, iOS, and Android.

1. **Songs Library** — browse, search, filter, sort, A–Z quick-scroll, create/edit/delete bhajans, view formatted lyrics (interpreting HTML/line breaks with title as the first line) and metadata, and launch single-song reference-pitch slides directly from any song row.
2. **Singers Directory** — Sai Commons-backed singer list and detail views with gender, center color-swatch badges, pitch history, A–Z index scrolling, and CRUD for authorized managers.
3. **Pitches Catalog** — song-to-singer pitch assignments (`My` / center / all scopes), grouped sorting by Song→Singer or Singer→Song, center badges per singer, infinite scroll, direct presentation launch, and CRUD.
4. **Live Sessions & Sharing** — manage ordered live bhajan sessions, collaborate/share live session links (`live`, `/s/...`, deep links), and import live lists with CSV mapping support.
5. **Presentations & Template Editor** — manage named presentation templates in the profile drawer with visual slide overview sidebar, drag/drop element placement and properties panel, reference gents/ladies dual-pitch support when no singer is chosen, background/cross-slide audio, and full-screen slideshow (keyboard navigation + Escape exit on web, swipe on mobile).
6. **Accounts, Centers & SSO** — email OTP sign-in/up, App Store review login, shared login state across Sai apps via Sai Commons SSO, and center/user management in the profile drawer (`@saicommons/drawer`).
7. **Offline-Friendly Caching & Performance** — local read-through cache with stale-while-revalidate and API ETag/304 conditional responses for responsive startup and scrolling across web, iOS, and Android.
8. **Platforms & Hosting** — iOS, Android, and SSR web (`saibhajanstudio.s9veda.org`) from one Expo Router codebase; web and API deployed on Cloudflare Workers backed by Turso.
