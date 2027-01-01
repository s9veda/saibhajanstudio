# Design

UI rules for the app. Feature scope is in `REQUIREMENTS.md`; code layout is in `ARCHITECTURE.md`.

## Brand and copy

- Store and device name: "Sai Bhajan Studio". In-app header title: "Sai Bhajan Studio", beside the app icon in Inter ExtraBold 18.
- The header is one row. A main screen's heading and count sit in it, between the icon and the buttons: the full line from 700px wide, only the count below that. The app name shows beside them from 1000px wide. Text that does not fit is trimmed. Screens hand their heading over with `PageHeading` (`src/web/lib/pageHeading.tsx`).
- Say "bhajans", not "songs", in user-facing text.
- Every string is translated into all 8 locales.

## Color and type

- Light, dark and system appearance, chosen with the header toggle left of the profile button and saved per app. Tokens in `src/web/lib/theme.ts` are the light values: forest `#008B8B` (primary), saffron `#C17A38` (accent), ink `#18251F` (text), muted `#738078`, line `#E6E1D7`, rose and error for destructive states, white surfaces.
- Dark values are derived by the drawer: write styles with `themed()` and wrap inline and gradient colors in `fg()`, `bg()` or `line()`. Slide and template colors are content and look the same in both modes.
- App text uses Inter through `components/AppText.tsx`.
- Slides use the 12 bundled families in `lib/templateFonts.ts`. Unknown or system fonts fall back to Inter, so slides look the same on every platform.

## Layout

- Bottom tabs: Bhajans, Pitches (signed in), Live, Presentations, Templates (editor or admin).
- Phones and tablets, portrait and landscape. Wide layouts show text labels next to row icons; narrow layouts show icons only.
- Primary "add" actions are floating buttons.

## Dialogs and input

- Center dialogs on all platforms, except positioned pop-up menus. A nested dialog is smaller than its parent.
- Escape closes only the topmost dialog or menu.
- Alerts and confirmations go through `lib/alerts.ts`. Confirm destructive actions.
- Icon-only controls need a translated accessibility label.
