# HRMS mobile app design system

The code is the source of truth: `lib/theme/brand.dart` (the company's palette), `lib/theme/app_stitch_theme.dart` (colours, type, buttons, fields) and `lib/widgets/`.

## 1. Principles

- A bright sky background with white rounded cards. No solid header band.
- One colour, the company's own, for actions and selection. Green, amber and red only say how something is going, always with a word next to them.
- Every page has three honest states: loading (`PageSkeleton`), nothing yet (`EmptyState`) and could not load (`EmptyState.error` with "Try again"). A failed load is never shown as "nothing yet".
- A form stays open with what was typed until the server has saved it.

## 2. Type

Nunito, bundled with the app (`AppStitchTheme.font`). Use `Theme.of(context).textTheme`. Nothing below 12. Numbers that tick use tabular figures.

## 3. Colours

| Use | Hex | Constant |
|-----|-----|----------|
| Actions, selection | company palette (`#0062E0` by default) | `primary` |
| Tint behind icons | from the palette | `brandTint` |
| Approved, done | `#047857` | `success` |
| Waiting | `#B45309` | `warning` |
| Rejected, overdue | `#DC2626` | `danger` |
| Second accent | `#7C3AED` | `violet` |
| Page background | from the palette | `lightScaffold` |
| Text | `#0F1D33` | `lightOnSurface` |
| Quieter text | `#475569` | `lightOnSurfaceVariant` |

### The company's palette

The admin picks three colours, a name and a logo on the website under Branding and theme. `BrandService` loads them after sign-in, when the app comes back to the front, and when the home page or dashboard loads. `Brand.save` keeps them for the next start; logging out goes back to the Innovyx blue. Sign-in pages are always Innovyx blue.

- Never write a brand colour as a number. Use `AppStitchTheme.primary`, `second`, `third`, `brandTint`, `brandGradient`, or `Brand.now` for the rest. They change while the app runs, so they cannot be used in `const`.
- `Brand` darkens colours until white text reads well (4.5 to 1) and lightens very dark palettes for the sky.
- Colours with a meaning stay fixed: status green, amber and red, the seat map, calendar dots and chart roles.

### Motion

- Opening: the phone first shows one colour with the mark in the middle (`launch_background.xml`, `values-v31`, `LaunchScreen.storyboard`). `SplashPage` starts from that exact picture, so change them together. About two seconds. Whole-page waiting: `LogoLoader`. Both draw `PeopleMark` in the company's colours.
- Pages glide in (`page_motion.dart`); iPhones keep their own, with the swipe back.
- Everything stands still when the phone asks for less motion.

## 4. Shared pieces

| Piece | File |
|-------|------|
| Page background, header, card | `stitch_background`, `app_header`, `glass_card` |
| Loading, empty, failed | `page_states` |
| Status and icon tile | `status_pill` (`isTight` moves the status under the text on narrow screens) |
| Bottom sheets, date fields, tabs | `sheet_shell` |
| Opening and saving files with the login | `file_actions` |
| Tick after sending or finishing | `done_tick` (`showDone`) |
| How far a request has come | `request_steps` (only steps that really exist) |
| No connection card and saved pages | `offline_bar`, `services/net.dart` (every GET is kept a week, removed at log out; never judged while the app is in the background) |
| Offline page | `offline_view`. `OfflineFrame` opens it over the app when the connection goes (not while someone types); "Go to current page" closes it. `EmptyState.error` shows it on a page with nothing saved |
| Loading again when the connection returns | `page_reload` (waits while text is typed), `EmptyState.error` |
| New version bar | `offline_bar`, `services/app_update.dart` (Android, Play Store installs only; Later hides it for a day) |
| List of pages for search and quick links | `constants/app_pages.dart` (add new pages here) |
| Check-in widget and app icon shortcuts | `services/app_entry.dart`, `CheckInWidget.kt` |
| Dates and wording | `utils/text.dart` |

## 5. Wording

Sentence case, plain verbs, no all-caps labels. A button says what it does ("Send request"). Dates read "4 Nov 2025".

## 6. Accessibility

Contrast of at least 4.5:1, touch targets of 44, icon buttons have a tooltip, animations stop when the phone asks for less motion, and pages are checked at 320 wide with 1.3 text size.
