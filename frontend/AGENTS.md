# Traumabomen frontend

@../docs/design_handoff/SKILL.md

## Frontend Architecture

### Routing
- `/login`, `/register` —auth flows
- `/waitlist` —waitlist signup (when registration is capacity-gated)
- `/verify-pending`, `/verify` —email verification
- `/unlock` —encryption passphrase entry
- `/privacy` —privacy policy
- `/view` —guest page: a separate Vite build (`frontend/vite.guest.config.ts`, entry `view.html`, assets under `/view-assets/`) with no Sentry, no Google Fonts, no third-party requests and no browser storage; the link secret arrives in the URL fragment
- `/trees` —tree list
- `/trees/{id}` —main workspace, tree canvas view
- `/trees/{id}/timeline` —timeline view
- `/trees/{id}/patterns` —pattern view (linked trauma/life events/classifications)
- `/trees/{id}/journal` —journal entries view
- `/trees/{id}/insights` —personal insights summary
- `/admin` —admin dashboard (admin-guarded)

### Key Components
- `<GuestLinksSection>` —"Share by link" in the share dialog: create a link with a label and expiry, copy the link and passphrase separately, update what they see, extend, unlock, end. Shows opens, last opened, networks and wrong passphrases.
- `<GuestApp>` / `<GuestTreeView>` —the guest page: passphrase entry, then a read-only canvas, person pages, timeline and patterns from the decrypted in-memory copy. Secrets and data are dropped on `pagehide` and after 15 idle minutes.
- `<EncryptionProvider>` —React context holding derived key in memory. Exposes `encrypt()` / `decrypt()`. Wraps authenticated app.
- `<OnboardingGuard>` —Shows safety acknowledgment modal on first login. Syncs with server-side flag via `PUT /auth/onboarding`.
- `<TreeWorkspacePage>` —React Flow canvas with person nodes, relationship edges. Dagre auto-layout. Drag-to-create relationships, zoom, pan.
- `<PersonNode>` —Custom React Flow node. Name, years, adoption icon. Badges: circles (trauma events), squares (life events), triangles (classifications).
- `<WorkspaceRail>` —The canvas tools in a left-edge rail (bottom bar on narrow screens): add person, auto-layout, undo, pattern focus, journal.
- `<PersonDetailPanel>` —The person page: a margin page beside the canvas. Glance sentence of relationships (names link to that person), pattern chips, and `<PersonLifeline>`: every trauma event, life event, classification and turning point on one year-ordered line with long silences named, each opening its form in place. Relationships and person fields fold away at the bottom. Fields autosave on blur/change (encrypt-then-save per commit); a saved whisper in the header confirms; creating entries uses an explicit Add. Ordering and glance rules live in `lib/lifeline.ts` and `lib/personGlance.ts`.
- `<LatestTreeBand>` —The tree list's threshold: the most recently tended tree as a read-only silhouette of its canvas layout (geometry in `lib/treeSilhouette.ts`), beside its name, meta line, one open question and Open tree. Only this tree is decrypted for the preview.
- `<RelationshipDetailPanel>` —Panel for editing relationship details and periods.
- `<PatternPanel>` —Inline panel in tree workspace for pattern CRUD: create/edit/delete patterns, link entities (trauma events, life events, classifications), color picker, visibility toggle.
- `<PatternView>` —Dedicated page showing pattern cards with linked entities, generation span, and detail expansion.
- `<PatternConnectors>` —Canvas overlay rendering visual links between pattern-connected entities.
- `<SettingsPanel>` —Canvas settings, theme, language, account management (password/passphrase change, passphrase hint, auto-lock timeout, account deletion).
- `<PassphraseHintSection>` —Account settings component for viewing, editing, and clearing the passphrase hint.
- `<AutoLockSection>` —Account settings component for configuring the auto-lock timeout.
- `<AuthModal>` —Overlay modal for unlock (passphrase entry with hint) and re-auth (session expired, re-login) flows.
- `<FamilyStripesView>` —The timeline as family stripes: every life is one band of whole-year cells, grouped by generation (`lib/generations.ts`). Trauma fills its years, approximate dates and suspected classifications are hatched, life events sit as squares on the band, classifications as a rule along its foot, turning points as a star above. One year (Years mode) or one age (Age mode, lives aligned at birth) is read at a time: a reserved-ink column on the field and `<ReadingPane>` listing what that year held for everyone, ending in an open question. Hovering an entry lights every entry with the same title; key items light their category and pin on click. Names and entries open the person page (entries deep-link to their form). Entries whose free-text date holds no year are never dropped silently: a count under the name opens the first one, a line under the key totals them, and the pane never says "nothing recorded" of someone who has them. Layout and reading rules live in `lib/familyStripes.ts`. Free-text dates are read by `lib/dateReading.ts` (English and Dutch): calendar years and ranges, decades in words ("the sixties", "jaren zestig"), ages ("at 12", "op haar 12e"), stages of life ("as a child", "in her twenties", "op oudere leeftijd") and two-digit years ("'85"). Ages and stages resolve against each person's birth year and are drawn hatched; the person page's lifeline places entries the same way. The trauma, life event and turning point forms show the reading under the date field as it is typed (`<DateReadingHint>`, sentence from `lib/dateReadingSentence.ts`).
- `<FeedbackModal>` —User feedback submission modal (category, message, anonymous option).
- `<ThemeToggle>` —Toolbar button switching between the dark and light themes. Shows the icon of the theme it switches to: Sun while dark, Moon while light.
- `<JournalPage>` —The journal as a writing desk: the entry form's `sheet` variant (one open question, a roomy page) in the left column, `<JournalMargin>` of earlier entries on the right, and `<JournalReader>` to reread one. Excerpts and dates come from `lib/journalExcerpt.ts`. The workspace's `<JournalPanel>` keeps the compact list and form.
- `<ShareTreeDialog>` —Opened from the tree list row menu (shown only when the `tree_sharing` flag is on). Share by email; an unknown address asks for explicit confirmation to send an invitation; lists people with access and removes them.
- Read-only workspace —A tree opened from "Shared with me" shows a "View only" label in the toolbar, hides the add and write tools and the journal tab, and shows "no longer shared" when the owner revokes (`useTreeAccess`).
- `<InsightsView>` —Personal insights summary page with aggregated tree statistics.

### Relationship Visual Styles
- Solid lines: biological relationships
- Dashed lines: step/adoptive relationships
- Small icons/labels on edges for type clarity

### Badge System on Person Nodes
- Circles: trauma events (colored by category)
- Squares: life events (colored by category)
- Triangles: classifications (amber = suspected, blue = diagnosed)

## Internationalization
- react-i18next with JSON translation files
- `/locales/en/translation.json` —English (base, all keys)
- `/locales/nl/translation.json` —Dutch
- Language detection: browser preference, overridable in settings
- All UI strings via `t('key')` from day one
- Flat namespaced keys: `tree.addPerson`, `trauma.category.addiction`, `relationship.type.stepParent`
- Date formatting via `Intl.DateTimeFormat` respecting locale

## Testing Strategy (frontend)

### Test Naming Convention (Frontend)

Tests are split into two tiers with strict naming. The `vitest.config.ts` `projects` array defines two projects (`unit` and `integration`) that run in different environments.

- **`*.unit.test.ts`** -- Pure logic tests. No DOM, no React rendering, no `@testing-library/*` imports. Runs in Node (no jsdom overhead). Place next to the module being tested. Use this for: utility functions, data transformations, validators, color mappers, inference logic, API call construction, type guards.

- **`*.test.ts` / `*.test.tsx`** -- Integration tests. Renders components or hooks via React Testing Library. Runs in jsdom. Use this for: component rendering, user interaction flows, hook state transitions, form behavior.

**Rules (enforced in code review):**
- If a test file imports from `@testing-library/react`, it MUST NOT be named `.unit.test.ts`
- If a test file does NOT render components or hooks, it MUST be named `.unit.test.ts`
- New helper/utility functions MUST have a `.unit.test.ts` companion
- Moving a test between tiers requires renaming the file

**Running tests:**
- `make test-fe-unit` -- fast unit tests only (no DOM, seconds)
- `make test-fe-integration` -- component/hook tests (jsdom, slower)
- `make test-fe` -- both tiers combined
- CI and `make quality` run unit tests first for fast failure, then full suite with coverage

### Unit Tests (Vitest, `*.unit.test.ts`)
- Encryption module: round-trip encrypt/decrypt, key derivation determinism, IV uniqueness
- Domain logic: half-sibling inference, relationship period validation (no overlapping periods), pattern linking
- API functions, color mappers, insight computation, timeline helpers

### Integration Tests (Vitest, `*.test.ts` / `*.test.tsx`)
- PersonNode rendering (adopted, trauma badges, various states)
- PersonDetailPanel lifeline, in-place editing and add flows
- Relationship period editor (add/remove periods)
- Hook state transitions (useTreeData, useLockScreen, useCanvasSettings)
- Tested against decrypted in-memory state, no crypto in component tests

### E2E Tests (Playwright)
- Full journeys: register -> passphrase -> create tree -> add persons -> relationships -> trauma events -> timeline view
- Crypto round-trip: logout -> login -> passphrase -> verify decryption
- Failure path: wrong passphrase -> graceful error

## Design System

### Visual Identity

The app uses a nature-inspired aesthetic with strong thematic coherence. Two themes are available:

- **Dark** (default): "Midnight forest" with near-black greens. Accent: forest green (`#2d8a5e`).
- **Light**: "Morning linen", warm off-white paper. The light theme reads indigo: both the brand accent and actions/CTAs use indigo (`#4f46e5`), since green-on-cream reads generic-wellness while indigo reads literary.

The theme system uses `useSyncExternalStore` for cross-component state synchronization, with `useAvailableThemes` returning the theme list (`dark`, `light`). Settings show radio buttons; the toolbar ThemeToggle switches between them. A former watercolor theme was folded into the light theme (commit `e489b93`), and its feature flag was removed.

### Typography

- **Voice font:** `Playwrite NZ Basic` —a flowing handwriting-style script with variable weight (100-400). The personal voice: brand wordmark, taglines, glance lines, the founder signature, and in-app headings. Evokes personal journals and handwritten family notes.
- **Display font (public pages):** `Fraunces` —a warm, literary variable serif (optical sizes 9-144, weights 300-600). Carries structure on the public pages: hero statements and section headings on the landing, learn, tour, security, and privacy pages. Used light (350-380), never bold.
- **Body font:** `Lato` —a clean, humanist sans-serif with good legibility at all sizes. Weights 300/400/700/900 loaded. Warm and approachable without being decorative.
- Fonts loaded via Google Fonts CDN with `preconnect`.
- All font families defined as CSS variables (`--font-heading`, `--font-display`, `--font-body`) in `theme.css`. Rule of thumb: structure speaks in the serif, the voice signs in the handwriting.

### Color Palette

All colors defined as CSS custom properties in `frontend/src/styles/theme.css`. The dark theme is the default (`:root`), light theme applies via `[data-theme="light"]`.

- **Surfaces:** 5-level depth scale from `--color-bg-primary` (deepest) to `--color-bg-hover` (interactive)
- **Accent vs action:** `--color-accent` is the brand/nature colour: forest green in dark (`#2d8a5e`) and **indigo (`#4f46e5`) in the light theme** (green-on-cream reads generic-wellness; indigo reads literary). `--color-action` is what the user *does* (buttons, links, CTAs): green in dark and the same indigo in light. So in the light theme accent and action share one indigo; they diverge only in dark. All with hover, subtle, and focus-ring variants
- **Text:** 4-level hierarchy: primary, secondary, muted, inverse
- **Semantic:** Danger (red), edge types (pink/purple/orange for partner/half-sibling/friend), trauma categories (7 colors), life event categories (6 colors), classification status (amber suspected, blue diagnosed)

### Atmospheric Details

- **Ambient hero life:** `<AmbientBackground>` draws a slow drift of fireflies (dark) or warm light motes (light) on a 2D canvas over the hero photography (landing + auth heroes). ~30fps, pauses on hidden tabs, disabled entirely under `prefers-reduced-motion`. Hand-rolled canvas, deliberately not a 3D library, to protect the performance budget.
- **Toolbar accent line:** 3px gradient (`--color-accent` to transparent) via `::after` pseudo-element on `.tree-toolbar`
- **Background gradient:** Radial gradient with noise texture overlay (`feTurbulence` SVG filter at `opacity: 0.06`) to prevent banding
- **ContourDecoration:** Procedurally generated topographic map: a peak beyond a random corner, a lower knoll, a low far hill toward the opposite corner and gentle ripples, contoured with marching squares (`contourField.ts`) and smoothed with Chaikin. Index contours every fifth level, no tiny summit rings, a soft glow under each summit. Ink and glow via `--color-contour` / `--color-contour-glow` (warm sand in light, never purple); layer opacity via `--decoration-opacity` (0.42 dark, 0.4 light). Behind the canvas, tree list, journal, patterns and insights (not the timeline, where it would compete with the stripes); scrolling pages wrap it in `.page-atmosphere`.
- **Lock screen:** Multi-layered CSS backgrounds simulating moonlit canopy (dark) or morning mist (light) using 6-8 radial gradients with `backdrop-filter: blur(20px)`
- **Auth hero:** Theme-aware photo images with gradient overlays fading to background color

### Design Principles

When modifying the frontend, follow these principles:

- **Stay in the theme palette.** New surfaces, borders, and shadows should use the existing CSS variables. The dark theme uses green-tinted variables; the light theme uses warm linen neutrals with an indigo accent. Never introduce off-palette colors for structural elements.
- **Respect the atmosphere.** The app deliberately builds depth through layered gradients, noise textures, and organic SVG decorations. Don't flatten it with solid backgrounds.
- **Heading font is personal.** Playwrite NZ Basic's flowing script gives headings a handwritten, journal-like quality. Use weight 200-300 for large display, 300-400 for compact panel headers. Pair with the clean Lato body font for readability.
- **Category colors are a closed set.** Trauma, life event, and classification colors are carefully chosen to work in all themes. Don't add new ones without updating all theme variants.
- **Motion is restrained.** The app uses `0.15s ease` transitions for color/background changes and `0.25s ease-out` slide-in for panels. Don't add bouncy, springy, or attention-seeking animations —the subject matter is sensitive.
- **Panels slide from the right.** All detail panels (person, relationship, pattern, settings) are 400px-wide absolute overlays on the right side of the canvas.
- **Buttons have three tiers.** Primary (accent background), default (secondary background with border), and danger (red text/border). Small variant uses 11px font.
- **Button heights are uniform within a bar.** All toolbar buttons (text and icon) share `height: 32px`. All footer buttons and links share `height: 24px`. Never let padding alone determine button height —use an explicit `height` so elements align.
- **Badge shapes encode meaning.** Circles = trauma events, squares = life events, triangles = classifications. These shapes are part of the visual language, don't repurpose them.
- **Never use `--` or `—` in text strings.** Use proper punctuation (`,` `;` `:` or parentheses) instead. This applies to translation files, UI copy, and any other user-facing text.
- **Body is 15px.** Not 14, not 16. The base font-size on `body` is `var(--text-body-size)` and components inherit from it.
- **Headings are always light** (weight 200-400). Never bold the handwriting face. Use `var(--text-h1-*)` / `.t-h1` etc. when an element's tag does not match the desired role.
- **Sentence case for every label**, including buttons. *"Add person"*, not *"Add Person"*. Only proper nouns capitalize.
- **Lucide icons only** for stock UI. Import individually (`import { Heart, Lock } from "lucide-react"`), never the whole pack. For domain marks not in Lucide, draw a 24×24 / 2px-stroke SVG matching Lucide's grammar.
- **Glass surfaces are reserved.** Use `tt-card--glass` / `--shadow-glass` only on auth and lock cards over hero photography. Never on workspace, settings, panels, or any data-dense surface — readability of dense data wins over depth.
- **No press shrink, no scale transforms, no springs.** Every transition goes through `var(--transition-colors)` (0.15s ease). The two named animations (`auth-reveal`, `slide-in-right`) are the only motion grammar, plus one authored moment on the timeline: switching Years and Age slides every life into place (`.fs-row--sliding`, off under reduced motion).

### What we do NOT do

A pattern set observed by absence in the existing app — preserve it:

- No glassmorphism on data-dense surfaces (workspace, panels, settings).
- No bluish-purple gradients. The only gradient is the radial accent wash (`bg-gradient`) and the radial vignette over hero photography.
- No emoji cards or emoji icons. The subject matter is too sensitive — emoji is non-negotiable banned in UI, copy, and translations.
- No left-border-only "callout" cards as a system. Specific exceptions only: `auth-warning--prominent` (3px left border, danger) and `auth-hint-block` (2px left border, accent).
- No drop caps, no decorative quote marks.
- No icon-with-rounded-square-background pattern.
- No skeleton loaders with shimmer. Loading is plain text: *"Loading…"*.
- No toast notifications with bouncy entrances.

### Voice & content

- **Pronouns: "you" and "your".** Use "we" sparingly, only for technical guarantees ("We can never read your data").
- **Glance + depth.** Lead with reassurance in plain English; follow with proof (Argon2id, AES-256-GCM, etc.) in a "depth" section. The privacy policy is the canonical example.
- **Honest about hard truths, never softened.** Example: *"If you lose your passphrase, your data is unrecoverable. This is by design."* Never wrap that in apologetic language.
- **Reflection prompts are open questions, not imperatives.** *"What was never spoken about, but everyone knew?"* — not *"Try writing about…"*.
- **No exclamation marks** in product copy. Allowed exception: genuine good news such as the waitlist approval banner.
- **Bilingual EN/NL stay in lockstep.** Every key in `frontend/src/locales/en/translation.json` has a peer in `nl/translation.json`. The Dutch voice is equally restrained.
