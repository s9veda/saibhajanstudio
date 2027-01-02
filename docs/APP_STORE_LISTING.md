# Store Listing

Copy for App Store Connect and Google Play. Keep every claim true for the build you submit. Character limits are in parentheses.

## Before you submit

Open items that can cause rejection. Remove each one when it is done.

- **Deploy account deletion and the privacy policy.** Add `users.deleted_at` to the Sai Commons database, set the same `ACCOUNT_CLEANUP_SECRET` for Sai Commons, Bhajan Studio, and Mantra Japam, deploy the two app APIs, then the Sai Commons API and web app.
- **Data retention.** Deletion keeps data until an administrator permanently deletes it. Disclose this in the store privacy answers; reviewers may ask for automatic erasure after a set period.
- **Google Play data deletion URL.** https://saicommons.s9veda.org/privacy#delete-account
- **Content rights.** Confirm you may distribute the bhajan lyrics, linked audio and video, and the Sri Sathya Sai Baba portrait and marks. App Store Connect asks about third-party content.
- **Review login.** The production build needs `EXPO_PUBLIC_ENABLE_REVIEW_LOGIN=true`, and the Sai Commons Worker needs `APP_REVIEW_EMAIL`, `APP_REVIEW_PASSWORD`, `REVIEW_LOGIN_CENTER_ID`, and `REVIEW_LOGIN_CLIENTS` for this app's client IDs.

## App information

| Field | Value |
|---|---|
| App name (30) | Sai Bhajan Studio |
| Subtitle, Apple (30) | Bhajan lyrics, pitches, slides |
| Primary category | Music |
| Secondary category | Reference |
| Price | Free, no in-app purchases |
| Bundle ID / package | `org.s9veda.saibhajanstudio` |
| Copyright | 2026 s9veda |
| Support URL | https://saibhajanstudio.s9veda.org |
| Marketing URL | https://saibhajanstudio.s9veda.org |
| Privacy Policy URL | https://saicommons.s9veda.org/privacy |
| Contact email | s9veda@gmail.com |

## Promotional Text (170)

Plan, rehearse, and lead Sai bhajans. Browse lyrics and pitches, build a live queue, and present full-screen slides at your next satsang, even offline.

## Short description, Google Play (80)

Sai bhajan lyrics, pitches, live queues, and full-screen slides for satsang.

## Description (4000)

Sai Bhajan Studio helps devotional singers and presenters prepare and lead Sai bhajans.

NO ACCOUNT NEEDED
• Search, sort, and filter the bhajan library, with lyrics, deity, language, and reference pitches for gents and ladies
• Save favorites
• Build a live bhajan queue, reorder it as you sing, share it as a link, or save it to a file
• Present public presentations full-screen, with tap, swipe, and keyboard controls
• Download presentations to use without a network connection
• Export presentations to PowerPoint

WITH A SAI COMMONS ACCOUNT
• Keep singers' pitches for each bhajan and open any of them in presentation mode
• See the presentations shared with your center

FOR CENTER EDITORS
• Add and edit bhajans
• Save live queues as presentations for your center
• Design slide templates with text, images, audio, and video, and import or export PowerPoint files

The app is available in English, Spanish, Hindi, French, Italian, Russian, Telugu, and Tamil.

## Keywords, Apple (100)

satsang,kirtan,devotional,singer,presentation,setlist,raga,deity,shruti,prayer,live,template

## App review notes (4000)

- No sign-in is needed to browse bhajans, build a live queue, or present public presentations.
- To test signed-in and editor features, tap the profile icon, open "App store review access", and sign in with the email and password in the Sign-In Information fields.
- The review account is an editor of a demo center. The bhajan library is shared by all centers, so please create new test items instead of changing or deleting existing ones.
- Live tab: add bhajans with the + button in the library, then open Live.
- Offline: in Presentations, download a presentation, then turn off the network and open it.
- Audio playback continues when the app is in the background, so singers can practice with the screen locked. The app does not use the microphone.
- Delete account: profile icon, then "Delete account". Data is retained for restoring until permanently deleted, on request. Review and administrator accounts cannot be deleted.
- Change the language in the profile drawer.
- The app has no purchases, paid content, ads, or analytics.
- Register: profile icon, then create an account with an email address; a code is emailed to it. Sign in the same way.
- User content: bhajans, presentations, templates and media are published only by administrators and by editors whom administrators appoint; other users can only record their own singing pitch (a musical key, no free text). Anyone can report a bhajan or presentation with the flag button on it. Administrators check reports regularly. They can delete the reported content and block its publisher by deleting the account in Sai Commons: the person is signed out, cannot sign in again, and any new account needs approval before it can be used. Contact: s9veda@gmail.com. The profile drawer also has a feedback form.
- Purpose and audience: for Sri Sathya Sai devotees, singers and center volunteers who lead bhajans (devotional songs). It puts lyrics, pitches, a live queue and presentation slides in one place, so singers do not have to gather them from separate books and files.
- External services: Cloudflare (hosting, file storage), Turso (database), Sai Commons (our own service) for accounts and sign-in, with Brevo sending the emailed codes. Bhajans can link to public audio and video, such as YouTube, and administrators can import bhajan details from externalsongs.sathyasai.org. There are no in-app purchases, payments or AI services.
- Regions: the app works the same in every country. What a signed-in person can see or manage depends on their role and center.
- Third-party material: the audio and video attached to bhajans are public links. We are free to use them and the bhajan lyrics. The picture of Sri Sathya Sai Baba used in the app is not copyrighted. It is not in a regulated industry.
- Blocking: users cannot block each other. Only appointed editors can publish content, and administrators remove reported content and block a publisher by deleting the account.

## App privacy answers

Based on the current code and the Sai Commons policy. No tracking. No data used for advertising or analytics.

| Data | Linked to user | Purpose |
|---|---|---|
| Name, email address | Yes | App functionality (account) |
| User ID | Yes | App functionality |
| Other user content (pitches, bhajans, presentations, uploaded media, feedback) | Yes | App functionality |
| Gender (optional, entered by admins or editors) | Yes | App functionality |

## Screenshots and assets

- iPhone 6.9" and iPad 13" screenshots are required (the app supports iPad). Google Play also needs phone screenshots and a 1024×500 feature graphic.
- Suggested order: bhajan library, lyrics, live queue, full-screen slide, pitches, template editor.
- Use demo data. Do not show real names or email addresses.
