# Requirements

Functional scope of Sai Bhajan Studio: one Expo app for iOS, Android, and web, with a Cloudflare Workers API. Architecture is in `ARCHITECTURE.md`, UI rules in `DESIGN.md`.

## Roles

Roles come from Sai Commons. The app shows only the actions a role allows, and the API enforces the same rules on writes.

| Capability | Signed out | Viewer | Editor | Admin |
|---|---|---|---|---|
| Choose bottom tabs or left navigation (header icon) | Yes | Yes | Yes | Yes |
| Browse, favorite, and present bhajans; live queue | Yes | Yes | Yes | Yes |
| View, present, download, and export presentations | Public only | Public and own centers | Public and own centers | All |
| Pitches tab | No | Own pitches editable | All pitches editable | All pitches editable |
| Create bhajans; edit any bhajan | No | No | Yes | Yes |
| Delete bhajans | No | No | Own | Any |
| Save the live queue as a presentation | No | No | Yes | Yes |
| Edit presentations | No | No | Public and `editorFor` centers | All |
| Delete presentations | No | Own | Public and `editorFor` centers | All |
| Templates tab (create, edit, delete) | No | No | Public and `editorFor` centers | All |
| Manage users and centers (drawer) | No | No | Scoped users | All |
| Import and dedupe tools | No | No | No | Yes |

"Public" means no center is assigned.

## Features

1. **Bhajan library** - search, filter, sort, A–Z quick scroll, and favorites stored on the device. Lyrics with metadata, audio playback that continues in the background, and single-bhajan reference-pitch slides from any row. Admins get JSON import with diff preview and duplicate detection, and a dedupe/merge tool.
2. **Singers** - no Singers tab. Singers are Sai Commons users, managed by admins and editors in the profile drawer. Pitches and presentations show singer name, gender, and center badges. Admins can import singers and pitches from CSV.
3. **Pitches** - bhajan-to-singer pitch assignments with `My`, center, and all scopes; grouping by Song→Singer or Singer→Song; infinite scroll; direct presentation launch; create/edit/delete with pitch normalization and validation (`C`, `C# major`, `Bb3`, `1 Madhyam`, `4 m`); CSV export.
4. **Live queue and sharing** - ordered queue saved on the device: search, reorder, move to top or bottom, remove, clear. Entries show deity and language and gents and ladies reference pitches as on the Bhajans tab, then the singer, center badges, and singer pitch as on the Pitches tab sorted by bhajan. Share as a link (`/import-live?q=...`), save or load CSV/JSON files, present full-screen, and save as a named presentation with centers and a template.
5. **Presentations** - named sessions with center visibility and a per-session or global default template. Full-screen slides with keyboard, swipe, and tap navigation (Escape exits on web). Offline download of bhajans and media, with cache removal. Singer names on slides, exports, and loaded queues come from the singer list, so they need sign-in. Share `/s/:sessionId`, export PPTX, and load back into the live queue.
6. **Templates** - slide sidebar, drag-and-drop canvas, properties panel, WYSIWYG text with 12 bundled fonts, images, audio, video, and background or cross-slide audio. Gents and ladies reference pitches when no singer pitch is set, for both the current and next bhajan. The next bhajan, singer, and pitch show bottom right on bhajan slides and on the slide just before the first bhajan. Center scoping, default, duplicate, delete, PPTX import and export, a JSON view (tree, or text with find and replace), and media stored in R2.
7. **Accounts** - Sai Commons email one-time-code sign-in and sign-up, shared sign-in across Sai apps (web cookies, iOS Keychain group `org.s9veda.shared`, Android ContentProvider), optional app-store review login (`EXPO_PUBLIC_ENABLE_REVIEW_LOGIN`), and the shared profile drawer (`@saicommons/drawer`), which links to the privacy policy and lets users delete their account. Deleting an account, from any Sai app or website, keeps its data so it can be restored; permanent deletion by an administrator removes the user's pitches and singer links.
8. **Localization** - `en, es, hi, fr, it, ru, te, ta`, device-language detection, and a saved preference. All locales keep key and placeholder parity with English.
9. **Caching and offline** - stale-while-revalidate read cache with ETag/304; IndexedDB on web and AsyncStorage on native; web service worker for the app shell; offline presentation downloads.
10. **Platforms and hosting** - iOS (iPhone and iPad), Android, and web from `src/web`. Web at `saibhajanstudio.s9veda.org` (Worker `saibhajanstudio-web`); API Worker `saibhajanstudio-api` with Turso and R2 bucket `saibhajanstudio-media`; native builds and submissions with EAS.

## Known gaps

- A deleted (not yet permanently deleted) singer's pitches remain, but the singer is left out of singer lists.
- Reads of bhajans, pitches, presentations, templates, and media files are public: anyone with the API address can fetch them without signing in. Only admins see other people's email addresses in `createdBy`/`updatedBy`.
