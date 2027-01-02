# Velurex HMS — Changelog

All notable changes to Velurex HMS are documented here, newest first.

## Versioning convention (release series)

- **SemVer** `MAJOR.MINOR.PATCH` — the series is continuous; every change that lands on `main` bumps the version and gets an entry.
- **MAJOR** — big milestone, pricing/data-model migration, or rebrand.
- **MINOR** — a feature drop: new functionality shipped to production.
- **PATCH** — bug fixes and UI polish with no new features.
- Single source of truth: `src/lib/version.ts` (`APP_VERSION` + `RELEASES`). In the product UI the version appears as plain text in the tenant sidebar/footer and platform-console footer, and `GET /api/health` reports it — keep this file in sync on every release.

---

## [2.26.0] — 2027-01-02 · Referrals

### Added — Referrals tab: partner codes with live stats
- New tab in the hotel dashboard (**Growth & Revenue → Referrals**): manage **referral & travel-agent partners** — add a partner by name/type/phone and a **shareable code is auto-generated** (unique per property, e.g. BALKIS-YQS7). Each partner row shows live **bookings and revenue** attributed to its code, with copy, deactivate/reactivate and delete (admin).
- The booking form's **Source** gains **Travel Agent** and **Referral** options — selecting one shows the partner picker (agent bookings link agents, referral bookings link referrers) and stores the partner **code** on the reservation, feeding the per-code stats.
- Codes are race-safe on creation (per-property unique index + retry) and deactivate without losing historical stats.

---

## [2.25.0] — 2027-01-02 · Portal Money

### Added — "OTA" payment method
- The Record Payment method dropdown gains **OTA · Guest paid the portal** — for room collections received through travel portals (Booking.com, MakeMyTrip collections…). Record the amount with the portal reference and the folio settles like any other payment; the payment badge carries the OTA colour.

---

## [2.24.0] — 2027-01-02 · Full Address

### Added — Address, City and Pincode on the booking form (New Guest)
- The New Guest section of the booking form gains **Address**, **City** and **Pincode** fields (pincode digits-only, 6 max). They save on the guest profile and print in the invoice's **Bill To** block: "address, city — pincode".
- The Guests tab profile form gains the same **Pincode** field; the guests API saves/serves it and the invoice carries it through.
- Additive column (`Guest.pincode`) applies itself at runtime via the idempotent migration.

---

## [2.23.0] — 2027-01-01 · Smart Dial

### Added — country code auto-sync on every phone number field
- Type just the mobile digits — the number stores as **+91 98765 43210** automatically (India default). A compact country selector (India, UAE, Saudi, Nepal, US/CA, UK, Australia, Singapore, Malaysia) covers NRI and international guests.
- Applied everywhere phones are entered: **New Reservation guest, Guest profiles, the guest-facing Booking engine, the Hotel phone in Settings, and Business creation** in the owner console.
- WhatsApp sends, `tel:` links and guest lookups always carry the dialling code (send routes strip non-digits). Legacy numbers without a code gain it as soon as the field is edited; digits-only validations keep passing.

---

## [2.22.0] — 2027-01-01 · Repeat & Hourly

### Added — "Repeat" and "Google" booking sources
- The Source picker gains **Repeat** (loyal returning guest) and **Google** (booked via Google) — both colour-badged on the reservations list and accepted by the API.

### Added — check-in / check-out TIME (hourly & day-use stays)
- The booking form gains **Check-in time** and **Check-out time** inputs beside the dates. Fill both and even a **same-day hourly stay** (e.g. 14:00 → 20:00) books cleanly: it bills as one night, the stored timestamps keep the entered wall-clock time (round-tripping exactly in the hotel's timezone via the browser), and the check-out validation now only requires check-out to be **after** check-in.
- The modify-reservation flow is time-aware too — editing an hourly stay keeps its time components instead of stripping them to midnight.
- Empty times keep the classic overnight (date-only) booking — nothing changes for regular stays.

---

## [2.21.0] — 2026-12-31 · Multi Room

### Added — one booking, multiple rooms
- The New Reservation form now shows **"Additional rooms (same booking, same guest & dates)"** once a room type and primary room are picked — tick as many extra rooms as needed.
- On save, the primary room becomes the **group master** reservation and each extra room becomes a linked reservation under an **auto-generated group code** (`GRP-XXXXXXXX`) — same guest, dates, rate and source, so the folio, GST invoice and payment history stay per-room while the booking is one.
- **Check-in / Check-out dialogs gain a "Saare rooms ek saath" toggle** when the reservation belongs to a group — one tap drives the existing bulk group endpoints: every room is checked in/out together (a room-less master gets a free room auto-assigned), each room flips its housekeeping status, and per-room balances are reported.
- The reservation POST accepts `groupMaster` so the payer room is marked for charge routing and the consolidated GST invoice.

### Verified end-to-end
- Primary + 2 extra rooms created under one guest and group; bulk check-in checked in all rooms in one call (auto-assign included); bulk check-out departed all rooms with per-room balances and dirty statuses.

---

## [2.20.0] — 2026-12-31 · Clear Dues

### Improved — the folio cards now answer "kitna paid, kitna due" at a glance
- The third card reads **"Due ₹X"** (amber while money is owed, green "Paid in full" when not) instead of the ambiguous "Advance on file".
- A pending **food & services due** is called out on the card itself.
- When a room advance is sitting against unposted room rent, the card explains it: *"Room rent ₹1,500 advance se settle hoga (night audit)"* — so the ₹1,500 "advance" and the ₹0 due stop looking contradictory.

### Added — checkout shows the FULL due and warns before confirming
- The check-out dialog now computes the **complete expected due**: posted folio balance **+** the room rent night audit has not posted yet (it is departure-posted during checkout) — including early-departure re-pricing to the nights actually stayed.
- A prominent **⚠ alert** appears when money is owed: "Checkout par ₹X due hai… pehle payment collect kar lein (Make Payment ya Billing & Folio se)" — with the room-rent component spelled out.
- The folio table gains a **"Room rent — checkout pe post hoga"** row, the totals read "Due at checkout", and the confirm button carries the pending due ("Confirm Check-out · Due ₹X") until it is settled.

---

## [2.19.0] — 2026-12-31 · Paper Trail

### Added — two bill formats: GST Invoice + plain Bill (No GST)
- The Billing & Folio invoice tab now has a format toggle: **GST Invoice** (CGST/SGST breakup, HSN/SAC codes, GSTIN — for business guests and filings) and **Bill (No GST)** — the same folio as a plain invoice: pre-GST amounts, no tax columns, no GSTIN, totals split into Room Charges and Food & Other Services. Print and Download PDF both follow the selected format.

### Changed — every document download is now a PDF (was .html)
- GST invoice, simple bill, payment receipts, the group consolidated invoice and POS bills download as **A4 PDF** generated in the browser (html2canvas + jsPDF, lazily imported so the app loads as fast as before) from the exact sheet the Print button uses — logo, fonts and layout preserved, with automatic multi-page slicing for long folios.

---

## [2.18.0] — 2026-12-30 · Own The Series

### Added — the hotel's own GST invoice number series, managed from Settings
- GST invoices were numbered `INV-<confirmation#>` — opaque and outside the hotel's control. Now every property owns a **series**: a **prefix** and a **running number**, set in **Settings → GST & Legal → Invoice Number Series** (e.g. prefix `RK`, next number `51` → the next GST invoice is **RK-0051**, then RK-0052…). The card shows a live preview of the next number, so a hotel continuing an existing register can start the counter wherever it left off.
- Allocation is **race-safe** — the counter bumps atomically inside Postgres (`UPDATE … RETURNING`) — and a reservation's invoice number is **assigned once and stored on the reservation**: re-opening, printing, downloading or emailing the bill never burns or changes the number.
- Additive columns (`Property.invoicePrefix`, `Property.invoiceNextNumber`, `Reservation.invoiceNo`) apply themselves at runtime via the idempotent runtime migration — no manual DB step.

### Fixed — food charges read clean on invoices
- POS-to-folio charges printed as `POS ORD-67508224 — 1× Pyaj Pakode…` — the internal order reference cluttered the guest's invoice. New postings describe only the food ("1× Pyaj Pakode (10 pcs.), 1× Masala Papad — 2 items"); the order link stays internal (`FolioItem.posOrderId`), and already-posted items are stripped of the prefix at invoice render too.

---

## [2.17.0] — 2026-12-30 · Full Stay Bill

### Changed — the bill now covers the ENTIRE stay (room + food = final total)
- **What it looked like:** a guest pays a room advance (₹1,500 for 3 nights), orders food (₹80) — the invoice/bill showed only ₹80 of posted charges against ₹1,500 paid, reading as a −₹1,420 credit. The room accommodation itself never appeared until night audit posted it night-by-night.
- **Now:** the bill and the GST tax invoice cover the **full stay** — Room accommodation (all booked nights × rate) + every posted food & service charge = the final total (₹1,500 + ₹80 = ₹1,580 in the example). Posted room charges are **netted against the projected room line** so the total is stable as night audit posts each night — never double-counted, never short.
- **Paid vs due:** Paid shows what the guest has handed over; **Due** shows the remainder until the guest settles it (₹80 in the example), flipping to "Settled ₹0.00" once paid — and "Advance on file ₹X" if the guest overpaid. Make Payment pre-fills the remaining due.
- The GST invoice (screen, print, download) carries the same full-stay totals with the legally required CGST/SGST breakup and a billing note explaining the upfront room billing. The group consolidated invoice shows "Advance on file" for credit folios too.

---

## [2.16.1] — 2026-12-30 · Fair Folio

### Fixed — a paid room advance no longer reads as a negative balance
- **What it looked like:** guest pays a room advance (₹1,500), then orders food from the POS (₹84) — the folio balance went **−₹1,416** in red, as if the hotel owed the guest, and the folio list badge said "Settled" while food money was still outstanding.
- **The model (now explicit):** the advance is understood as **room money**. Food & other service charges (F&B, bar, laundry, misc) read as their own **due** — never netted against the room advance:
  - Balance card: an overpaid folio shows **"Advance on file ₹X"** (green) plus a "Food & services due ₹Y" line, instead of a negative number.
  - Folio footer: the same split inline ("Food & services due ₹84.00 · Room advance on file ₹1,416.00").
  - Make Payment pre-fills the **food due** (not 0) so it settles in one tap; after paying, food due clears and the advance grows by exactly that payment.
  - GST invoice (screen + print/download) and the group consolidated invoice: a credit folio shows **"Advance on file ₹X"** instead of a negative Balance Due.
  - Folio list: an advance folio reads "Advance ₹X" — **"Settled" only when the folio truly nets to zero**.
- The ledger `balance` (charges − payments) remains the single source of truth — this is a presentation layer over it, computed from posted room vs food charges and the reservation's expected room rent (nights × rate).

---

## [2.16.0] — 2026-12-30 · One Click Connect

### Added — Google Business Profile is now PLATFORM-WIDE (owner console)
- The software owner saves Velurex's **own Google OAuth client once** in the owner console (**Integrations → Google Business Profile — platform connection**): Client ID, Client Secret (encrypted at rest) and an optional redirect-URI override, with the exact redirect URI to register in Google Cloud shown right on the card (copy button included).
- From then on **every hotel tenant connects with a plain "Connect with Google" click** — Google shows "Velurex HMS wants to access your Business Profile", the hotel signs in with the account that manages its listing, and reviews/rating/replies go live. No Google Cloud setup, no per-hotel configuration.
- Resolution order per property: its **own** per-tenant client (if saved, v2.15.0 self-service) → the **platform client** (this release) → the `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` environment (original fallback). Status, source and a masked client preview are shown on the owner card; Clear removes the platform client and falls back.

### Fixed — CRITICAL: encrypted platform settings were silently broken
- `setPlatformSetting` stored sensitive values **as plaintext** while flagging the row `encrypted` — but `getPlatformSetting` decrypts on read, so every encrypted platform setting round-tripped to **null**: Razorpay key secret, WhatsApp token, SMTP password — and the Google OAuth client secret — were unusable even when "saved" from the owner console.
- Sensitive values are now truly **AES-256-GCM encrypted at rest** and read back correctly. Any previously saved sensitive setting should be re-saved once from the owner console to migrate it into the encrypted format.

---

## [2.15.0] — 2026-12-30 · Front Desk Plus

### Added — OTA bookings say where they came from
- Reservation form: when Source = OTA, a second picker appears (Booking.com, MakeMyTrip, Airbnb, Agoda, Expedia, Goibibo, Yatra, Cleartrip, OYO, Other). The choice is saved on the reservation and rendered on every list row (`OTA · Booking.com`).

### Added — GST billing details, optional, flowing into the invoice
- The reservation form gains an optional "GST Billing Details" section: Company Name, Guest GSTIN, Company Billing Address. Saved on the reservation, they print in the invoice's **Bill To** block (a distinct "GST Billing Details" sub-panel on screen and in the printed/downloadable document) so business guests can claim input tax credit.

### Added — hotel logo on every invoice
- The photo uploaded in Settings now prints as the invoice header logo (screen document + print/download HTML), with a graceful text-only fallback when no photo is set.

### Added — bills deliver themselves (WhatsApp + email)
- The moment an invoice is generated/opened, the bill is auto-sent to the guest: a formatted bill summary on **WhatsApp** (via the connected WhatsApp number) and the full GST invoice document by **email**. Manual WhatsApp / Email buttons sit next to Print and Download for re-sending; every attempt reports honestly (sent / needs-setup / failed with the reason).
- Email transport is Resend (HTTP-based — works on Workers). Two secrets switch it on: `RESEND_API_KEY` + `RESEND_FROM`; until then the route answers 501 with that exact guidance instead of pretending.

### Improved — guest picker (Existing Guest tab)
- Shows **3 matches at a time** with a slim scroll (previously a long unbroken list), a hint line when more matches exist, and every match now carries one-tap **Google search** and **Call** buttons in place of the raw phone number.

### Improved — Google Business Profile is self-service
- No more "the platform owner must add secrets" dead end: the Settings card now walks the hotel admin through creating their own Google OAuth client, shows the **exact redirect URI to register** (copy button included), and saves the Client ID + Secret **encrypted at rest** on the property. The connect flow uses the tenant's app first and the platform environment as fallback.

### Improved — room status dropdown shows every status
- Occupied is now always listed alongside Vacant/Dirty/Clean/Out of Order (selectable only for rooms that are actually in-house — it reads "Occupied — check a guest in" otherwise), so nothing is hidden from the operator.

### Added — runtime additive schema migration
- New additive columns (OTA name, GST fields, Google client config) apply themselves once per isolate as idempotent `ADD COLUMN IF NOT EXISTS` ALTERs, awaited before the first authenticated query — deployments no longer need a manual `db push` for additive changes.

---

## [2.14.2] — 2026-12-30 · Clear Layers

### Fixed — select dropdowns blended into dense tables (Rooms grid "ghost item")
- **What it looked like:** opening a room's status dropdown, the next row's "Vacant" trigger peeked out under the menu's bottom edge — same width, same cream styling, zero separation — reading as a broken fifth item ("vacant") in the list.
- **Root cause (two layers):** every select rendered in Radix's **item-aligned** mode — the selected item aligned exactly over the trigger, making the menu grow out of the table itself; and nothing visually separated the floating menu from the rows it covered.
- **Fix:** `SelectContent` now defaults to **`position="popper"`** (the mode the shadcn classes were already written for) with a solid `shadow-lg`, and a subtle **scrim** dims the page behind any open select menu (`body::after` gated by `:has()` on Radix's popper wrapper — mounts and unmounts with the menu itself, no lifecycle code, scoped to select menus only). The scrim also absorbs the outside click, so tapping anywhere closes the menu instead of activating whatever sits underneath. Verified in a real browser against the Rooms grid: menu floats above a dimmed table, outside click closes it.

---

## [2.14.1] — 2026-12-29 · Fresh Shell

### Fixed — returning browsers/PWAs never received new releases (this masked the v2.14.0 fixes on real devices)
- **Root cause:** the service worker served **every page and static asset cache-first**, and its cache name (`velurex-v2.13.0`) had not been bumped since v2.13.0 — three releases shipped without touching it. The browser's SW update check compares `/sw.js` bytes: unchanged file → no new SW installed → the old shell (old JS chunks, old upload code, old everything) kept being served from cache forever. Deployed v2.14.0 fixes were therefore invisible on devices that had used the app before, even though `GET /api/health` reported the new version.
- **Fix:** navigation requests are now **network-first** (a fresh shell on every online open; the cached page remains the offline fallback — offline-first intent preserved), and the cache name is bumped to `velurex-v2.14.1`, which purges the stale shell and old chunks on activation. A comment in `sw.js` now reminds every release to bump the name.
- **Deploy hardening:** `wrangler.jsonc` declares Observability `traces` + `issues` explicitly — dashboard-set debugging flags no longer get silently reset by `wrangler deploy`.

---

## [2.14.0] — 2026-12-29 · Solid Ground

### Fixed — every save answered "Hard-refresh the app (Ctrl/Cmd + Shift + R)"
- **Root cause (reproduced on the Workers runtime):** the Neon **HTTP** driver adapter (`PrismaNeonHTTP` — the only Neon transport that works inside workerd) rejects *all* transactions with `Error: Transactions are not supported in HTTP mode`. Prisma's WASM query compiler plans many everyday writes as **implicit transactions** — not just explicit `db.$transaction(...)`: every `create`/`update`/`delete` with `include`, every `updateMany`/`deleteMany`, and of course every explicit transaction. On the live deployment each such statement crashed the Worker with an opaque non-JSON 500, which the client surfaced as the "hard-refresh" toast. That is why creating a reservation, editing it, checking in/out, group actions, promo redemptions, rate overrides — virtually anything that wrote — failed.
- **Fix:** `src/lib/prisma-neon-http-tx.ts` wraps the stock adapter so `startTransaction()` returns a sequential "transaction" — each statement runs immediately over the same stateless endpoint and `commit`/`rollback` are no-ops. Single statements stay atomic (Postgres auto-commits each one), guarded claim patterns (`updateMany({ where: { id, status: "active" } … })` — hold redemptions, oversale guards) remain race-safe because the guard lives inside the statement, and reads mid-transaction still work. Cross-statement all-or-nothing is the documented trade-off of the stateless transport; the alternative transports (Neon WebSocket pooling) break on workerd's cross-request I/O rules, and Hyperdrive would force every deploy to change. `db.ts` now installs the wrapper on Workers only — Node runtimes are untouched.
- **Verified on a local workerd reproduction of the production stack** (OpenNext build + wrangler dev + Neon-protocol proxy + Postgres): reservation create/edit, room assignment, check-in (`$transaction`), image upload + fetch, storefront photo patch, guarded `updateMany` claims — all 200/201.

### Fixed — photo uploads never worked in Settings, Guests and Maintenance
- **Root cause:** those three views POSTed `FormData` to **`/api/upload`** — an endpoint that does not exist (the real asset API is `POST /api/uploads`, JSON `{ mime, dataBase64 }`). Every attempt got the 404 "Server action not found" HTML → the same hard-refresh toast, and Settings additionally rejected the resulting URL prefix.
- **Fix:** new shared helper `src/lib/upload-client.ts` (in-browser compression to ≤512px JPEG + `POST /api/uploads`) now backs Settings (property photo), Guests (guest photo) and Maintenance (ticket photos); `PUT /api/settings` accepts `/api/uploads/…` photo URLs (the `/uploads/` legacy prefix still passes).

---

## [2.13.2] — 2026-12-29 · Steady Send

### Fixed — "Send custom message" → Request failed (500)
- **Cause (reproduced):** the plan/entitlement lookup used by `/api/whatsapp/send` parsed the plan's `features` JSON and dereferenced the subscription's plan without guards — a damaged plan row (or a plan deleted from the plan editor) threw and the route died with a blank 500.
- **Fix:** the lookup is null-safe and JSON-safe now (such a subscription degrades to "no plan" instead of crashing), and the send route wraps its body so any remaining failure comes back as a readable message — never an opaque 500.
- Toasts tell the truth: refused (with the TEST-number recipient-list fix), simulated, or accepted.

---

## [2.13.1] — 2026-12-29 · Delivery Proof

### Fixed — WhatsApp test message "sent" but never arrives
- **Root cause:** Meta answers `200 + message id` as soon as a message is *accepted*; the old test reported "Delivered" on that alone. Meta's free **test number** only delivers to recipient numbers listed (and verified) under *WhatsApp → API Setup → "To"* — to anyone else it accepts the message and silently drops it.
- **Delivery check:** the test send now asks Meta for the message's real status (`GET /{message id}` — sent / delivered / read / failed) and reports success only on delivered/read. If it did not arrive, the toast explains why and what to do.
- **Test-number detection:** the Verify step reads `code_verification_status`; a `NOT_VERIFIED` line is labelled "TEST number" with the recipient-list instruction instead of "the hotel's WhatsApp number is live".
- **Template fallback:** a business-initiated free text outside the 24h window (error 131047) is re-sent as the approved `hello_world` template.

---

## [2.13.0] — 2026-12-29 · Open Lotus

### Added — launch animation on every open (all devices)
- Opening the app (phone, tablet, desktop, installed PWA) now plays a launch splash: the real Velurex mark pops in, a brass halo expands behind it, a highlight sweeps across the tile, the wordmark and caption rise, a thin progress line fills — then the veil lifts and the dashboard appears. It is rendered from the root layout so it covers every entry screen (login, hotel dashboard, owner console, booking page) and uses CSS keyframes that start at first paint, before hydration. `prefers-reduced-motion` gets a quiet fade.
- The splash background is the manifest `background_color`, so the OS-generated install splash hands over seamlessly to the animated one.
- Removed: the once-per-session overlay that sat above the page and the animated logo in the login header (header mark is static now). Redirect bounces (OAuth/payment return within 15s) are not a fresh open and skip the choreography.

### Added — Google Business Profile, real and live
- **Real OAuth connection.** "Continue with Google" starts an authorization-code flow with PKCE and the `business.manage` scope only. The round-trip is bound to the tenant by an encrypted, one-shot state cookie; Google returns to `/api/settings/google/callback`, which exchanges the code, lists the account's Business Profile locations, binds the matching one and lands back with a toast. Access + refresh tokens are encrypted at rest (AES-256-GCM) inside `Property.googleProfile` and are stripped from every client payload.
- **Live data.** `GET /api/settings/google` reads locations, reviews, average rating and review count straight from Google (refreshing the token transparently). The Settings card and dialog show rating / review count / latest reviews, refresh every 60s while connected and also instantly on the realtime event `google:update` (pushed after every sync, reply and disconnect).
- **Interaction.** Owners write replies to Google reviews from Settings (publish / update / delete) — written to Google immediately. Several listings on one account → a picker binds the right one.
- **Reconnect flow.** When Google rejects the stored sign-in (revoked token, testing-mode expiry) the card flips to a reconnect state with Google's own reason.
- **Credentials only in the environment.** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (and optional `GOOGLE_BP_REDIRECT_URI`) — never in source. Until configured, the connect step returns a plain explanation of what the platform owner must add; a dev-only `GOOGLE_DEV_BASE` (ignored in production) lets the whole flow run against a mock.

### Fixed — hotel-owner dashboard error noise
- Google connect no longer answers **400** for an empty/invalid typed email (the typed-email step no longer exists; a missing setup is reported as a clear message, not a 4xx).
- Platform console **Health** view can no longer 500 when the database-size raw query is unsupported — size reports as unavailable instead.
- Non-JSON server failures now read as an actionable sentence ("hard-refresh and retry") instead of a bare `Request failed (501)`.
- Service-worker cache version bumped so installed PWAs pick up the new shell on the next open.

---

## [2.12.4] — 2026-12-29 · Pinned

### Fixed — sidebar actually frozen now
- **Root cause found.** The global `overflow-x: hidden` rule on `html, body` turned the page into a scroll container, which silently disables `position: sticky` for every descendant — so the platform-console sidebar (and topbar) still moved up/down with the page despite the sticky classes.
- **`overflow-x: clip` instead of `hidden`** on `html, body`: same no-horizontal-scroll protection, but without creating a scroll container, so sticky works again everywhere (sidebar, topbar, booking summary). Browsers without `clip` fall back to `hidden`.
- **Belt & suspenders:** the desktop sidebar in both the platform console (`OwnerShell`) and the tenant app (`AppShell`) is now `position: fixed` (`fixed inset-y-0 left-0 z-40 w-64`) with the content column offset by `md:ml-64` — the sidebar is pinned to the viewport and can never scroll away, no matter what overflow rules exist. Mobile drawer behaviour is unchanged.

---

## [2.12.3] — 2026-12-29 · Full Frame

### Layout — everything fits the screen
- **Add Business as a proper full page.** The wizard widens to a full-page frame (`max-w-5xl`) and each step uses desktop side-by-side panels — Business details shows Identity and Location & contact as two columns, Admin account pairs the form with the generated-password explainer, Plan & billing shows plan cards next to the billing controls. Less scrolling, no wasted space, mobile keeps the single-column stack.
- **Business detail dialog fits the viewport.** Title, entitlement warning and the Overview / Subscription / Users / WhatsApp / Audit-trail tab bar are pinned; only the active tab's content scrolls (`max-h-[92dvh]`, inner `overflow-y-auto`), so the Save buttons and every section are reachable without the whole dialog wandering off-screen.
- **Frozen sidebar + visible scrollbar, whole app.** Both the platform console and the tenant app keep the pine sidebar frozen while content scrolls, and its nav scrollbar is now clearly visible — wider (8–9px), brass thumb with hover state, track tint, and a `scrollbar-color` fallback for Firefox — so all menu items are reachable on short screens, including the mobile drawer.

### Security — no credentials left in code
- `prisma/seed-real-account.ts` no longer contains the real owner password: it requires `VLX_OWNER_SEED_PASSWORD` from the environment and refuses to run without it (the created account's email is unchanged; existing accounts are never touched).
- `prisma/seed-console-test.ts` no longer falls back to a fixed test password — it takes `VLX_TEST_PASSWORD` or generates a random throwaway per run and prints it once.
- The demo Razorpay key id in `prisma/seed.ts` is now an unmistakable placeholder (`rzp_test_seed_placeholder`); `.env.example` documents the two seed variables by name only.

---

## [2.12.2] — 2026-12-29 · Live Wire

### Platform — first auto-deploy through the reconnected Git pipeline
- Verification release: the version bump touches `src/lib/version.ts`, one of the configured build watch paths, so this push reliably triggers a Workers Build after the Git reconnect. The dashboard footer and `GET /api/health` report 2.12.2 — if you can see that version, the push → build → deploy loop is live and every future push ships itself.
- No application changes in this release.

---

## [2.12.1] — 2026-12-29 · Reconnect

### Fixed — Cloudflare auto-deploy never firing
- **Worker name mismatch.** The Cloudflare dashboard project is `velurex`, but the repo's `wrangler.jsonc` still declared `name: "velurex-hms"` — so even when a Workers Build ran, `npx wrangler deploy` shipped a *different* Worker and the dashboard kept showing the yellow "update wrangler.jsonc to keep settings in sync" banner. The config now matches the project exactly (`"name": "velurex"`), with a comment warning future edits never to let the two diverge.
- **Disconnected Git integration runbook.** DEPLOYMENT.md §1a now leads with the blue "this project is disconnected from its Git account" banner — the actual reason pushes silently stopped deploying: reconnect via Settings → Build → Manage → re-authorize GitHub → `Devloper2003/VELUREX` + branch `main`; if the repo is missing from the picker, grant it under GitHub → Settings → Applications → Installed GitHub Apps → Cloudflare Workers & Pages → Repository access; then Retry build once. The symptom table's "no build appears at all" row now points at the disconnected banner first.
- Version display and `GET /api/health` report 2.12.1. No application code changed — this release is deploy plumbing only.

---

## [2.12.0] — 2026-10-11 · Social Command

### Fixed — the WhatsApp connection that never connected
- **Root cause.** Saving tenant credentials always wrote `status: "disconnected"` and **no route ever flipped it to `"connected"`** — worse, the Settings → WhatsApp API panel's *Test connection* button called `/api/whatsapp/config/test`, an endpoint that **does not exist** (404 on every click). Connections therefore never went live and sends silently fell back to the platform or mock mode.
- **New verify endpoint.** `POST /api/whatsapp/config {action:"verify"}` performs a real Graph API round-trip (`GET /{phoneNumberId}?fields=id,display_phone_number,verified_name`), flips the connection to `connected`/`error` with a human-readable `lastError`, and is audit-logged (`WHATSAPP_VERIFY_OK/FAILED`). The panel now calls it (auto-saving dirty fields first) and surfaces Meta's exact failure in a toast.
- **Actionable error translation.** `explainWaError()` maps Meta's raw codes into the exact next step — token expired (190), wrong Phone Number ID (100/404), recipient not in the test-number allow-list (131026), outside the 24h window (131047) — and every text send now returns/stores that error instead of a bare `failed`. Repeated send failures demote a `connected` tenant config to `error` so the panel shows the real reason.
- **Guest replies finally land.** `POST /api/whatsapp/webhook` no longer stops at the handshake: inbound guest messages (text, button and interactive replies) are stored in a new `WhatsAppInbound` table, routed by phone-number-id, and delivery/failed receipts update message state. The WhatsApp view gains a **Guest replies** inbox with unread counter and one-click reply (`POST /api/whatsapp/inbound`).

### Added — Meta (Facebook/Instagram) complete integration, both dashboards
- **Per-tenant connection** (Dashboard → Meta & Social → Connect): App ID, Page ID, Instagram business ID, Ad Account ID and Page/System-user token — encrypted at rest (AES-256-GCM) with live Graph-API verification and a tenant-scoped webhook (`/api/meta/webhook`, `hub.verify_token` + optional `X-Hub-Signature-256` HMAC check).
- **Lead ads pipeline.** `leadgen` webhook events and a Page backfill sync (`POST /api/meta/leads {action:"sync"}`) land in `MetaLead` with form, contact fields and raw payload; the Leads tab is a small CRM (new → contacted → converted → lost) per tenant.
- **DM inbox.** Facebook/Instagram messages arrive via the same webhook into `SocialMessage` and are answered through the Page send API (`POST /api/meta/messages`).
- **Ad campaign management.** `POST /api/meta/campaigns {action:"sync"}` mirrors campaigns + live insights (spend, impressions, clicks, leads, reach, budgets) from the Marketing API into `MetaAdCampaign`; `action:"set_status"` starts/pauses campaigns in Ads Manager. The Campaigns tab shows summary tiles and per-campaign rows with one-click Start/Pause.
- **Software-owner console additions** (new "Growth & Messaging" group):
  - **WhatsApp Broadcast** — compose once, deliver from the platform WhatsApp number to every hotel owner/business contact (or custom numbers), with full delivery history (`PlatformWhatsAppMessage`) and per-recipient provider errors.
  - **Meta Ads & Leads** — platform-level Meta config (encrypted token + app secret), live campaign management on the platform ad account and a cross-tenant lead overview (counts + latest responses by business, without exposing any other tenant data).

### Added — opening animation & all-device polish
- **Brand intro splash.** A once-per-session opening animation: the VELUREX lotus petals draw in with a stagger, letters rise, a brass underline sweeps and the veil lifts (`BrandIntro`, framer-motion, honours `prefers-reduced-motion`); the login brand mark petals bloom on arrival.
- **Responsive hardening.** Global mobile polish in `globals.css`: no horizontal overflow, wrapping table cells, scrollable panel headers, touch-action tuning, graceful reduced-motion, `MetaView`/owner tabs switch to scrollable chips on small screens.

### Platform
- **Cloudflare auto-deploy.** `wrangler.jsonc` now declares `build.command` + `watch_dirs` for Workers Builds; DEPLOYMENT.md gains a full *Auto-deploy from GitHub* runbook (connect Git, build/deploy commands, env vars) with a symptom→fix table for pushes that don't deploy.
- **Schema.** Additive migration `v2.12.0_meta_whatsapp.sql` (WhatsAppInbound, PlatformWhatsAppMessage, MetaIntegration, MetaLead, SocialMessage, MetaAdCampaign) — zero existing columns touched; health now reports v2.12.0.

---

## [2.10.1] — 2026-10-10 · Fast Pass

### Fixed — Razorpay's "Contact details" wall (and the untouchable keyboard)
- **Symptom.** Every Razorpay charge stopped at a *"Contact details — Enter mobile number to continue"* screen with an empty prefilled-nothing field, and typing into it did nothing — the payment felt bricked.
- **Cause 1 — no guest details passed.** The checkout was opened with `prefill: { method }` only, so Razorpay had no name/email/mobile and asked for the mobile itself. **Fix:** `POST /api/payments/checkout` now resolves the payer server-side — the reservation's guest for folio payments, the linked reservation's guest for room-service POS orders, or the order's guest name for walk-ins — and returns `customer { name, email, contact }`. The dialog prefills all three (mobile normalized to bare digits, `+91`/leading-0 stripped), so known guests skip the contact step entirely.
- **Cause 2 — our own dialog ate the keystrokes.** While Razorpay's hosted window is open, the app's payment dialog stays mounted underneath — and Radix (shadcn/ui) dialogs run a focus trap that yanks focus back from anything outside itself, including Razorpay's iframe. Clicks landed in the mobile field; the trap stole focus before a single digit could be typed. **Fix:** the app dialog now unmounts while the gateway window is up and returns automatically on dismiss or verification failure — every field inside Razorpay (mobile, UPI, card) is freely typeable. Razorpay's iframe covers the screen, so nothing visually changes until the window closes.
- **Hardening.** A synchronous crash of the Razorpay constructor (bad/restricted key) is now caught and reported with an actionable message instead of leaving the flow hanging silently.

### Verified
- Checkout API returns the stay's guest contact for folio payments (browser-verified payload); mock-path payment regression clean (sandbox confirm → recorded); `normalizeContact` unit-checked (`+91 98765 43210` / `09876543210` / `919876543210` → `9876543210`); lint clean; health reports v2.10.1.

---

## [2.10.0] — 2026-10-10 · Clean Slate

### Fixed — online payments can finally open their window
- **Root cause found: our own security headers.** Every Razorpay charge failed in the browser with *"Could not load the payment window — Check the connection and try again"* even though the order was created fine server-side. The app's Content-Security-Policy (`next.config.ts`) allowed only same-origin scripts and **no frames at all** (`frame-src 'none'`), so `checkout.razorpay.com/v1/checkout.js` was blocked from loading and Razorpay's hosted payment modal could never be embedded.
- **Surgical CSP allowance.** The policy now permits exactly what Razorpay's hosted checkout needs — the checkout script (`https://checkout.razorpay.com`), the payment-modal iframes (`https://api.razorpay.com`, `https://checkout.razorpay.com`), its in-page XHR/telemetry endpoints and badge images (`https://*.razorpay.com`) — and the Payment Request permission for the checkout frame. Every other third-party origin, plugin media and framing of the app itself stay blocked (`frame-ancestors 'none'` unchanged). Verified in-browser: the checkout script now loads (`window.Razorpay` available) under the new policy.
- **Loader hardened.** The checkout script is loaded exactly once even if several payment dialogs open in parallel (single-flight promise, no duplicate `<script>` tags), a transient network failure gets one automatic retry, and if loading still fails the message now gives real remedies — internet connection, ad-blocker on this site, app version — plus the reassurance that the order is safe and no money moved.

### Added — delete reservations (hotel admin)
- **Delete icon in the Reservations desk.** Completed stays (checked-out, cancelled, no-show) now show a red trash icon next to the Invoice action. Clicking it opens a confirmation that names the guest, amount and status and warns the confirmation number can never be recovered — preferring *Cancel* for stays that belong in the books.
- **Guarded end-to-end.** `DELETE /api/reservations/[id]` is `hotel_admin`-only, refuses live stays (hold / confirmed / checked-in → 409 "cancel or check out first"), and removes the reservation together with its folio items and payments in a single transaction so no orphaned charges survive. POS orders and WhatsApp messages are kept as history and merely detached. Every deletion is written to the audit trail (`RESERVATION_DELETE`) with confirmation number, guest, status and amount.

### Verified
- In-browser: `checkout.razorpay.com/v1/checkout.js` loads under the new CSP; Reservations → checked-out row shows Invoice + delete icon → confirm dialog → "Reservation deleted — RG-1022 — Neha Gupta removed with its folio and payments" → row gone; zero console errors; lint clean.

---

## [2.9.3] — 2026-10-08 · Steady Hand

### Fixed — gateway test survives Razorpay's rate limiter (HTTP 429)
- **429 resolved with transparent retry.** After linking a gateway, "Test connection" could fail with *"Razorpay responded with HTTP 429"* — Razorpay rate-limits a key that receives too many requests in a short window (repeated test clicks, or a key shared with another busy system). All gateway API calls now run through a small retry helper (`src/lib/http-429.ts`): a `429` is retried up to twice with capped backoff (honouring Razorpay's `Retry-After` hint, never sleeping longer than ~2.2s per attempt) before surfacing. A 429 is always safe to retry — the gateway did not process the request, so there is no double-charge risk.
- **A message that tells you what to do.** When Razorpay still throttles after the retries, the result now reads *"Razorpay rate-limited this key (HTTP 429 — too many requests in a short window). Wait about a minute and test again; the saved keys are not the problem. If it keeps happening, another system may be sharing this key."* — instead of the bare status code.
- **Rate-limit-proof test button.** The Test connection button now cools down for 20 seconds after every attempt (a live "Retry in Ns" countdown, disabled while counting) so rapid clicking can no longer trip the gateway's limiter in the first place.
- **Money paths covered too.** Razorpay order creation (POS/folio/booking checkout) and hosted payment-link creation use the same retry and return *"Razorpay is busy (rate limit) — wait about a minute and try the payment again."* Stripe's connection test got the identical treatment.

### Verified
- Unit: `fetchRetry429` with stubbed fetch — 429→429→200 recovers in 3 attempts with capped waits; persistent 429 returns the last response without throwing; immediate 200 makes exactly one call.
- Browser QA (Settings → Payments): link gateway with dummy keys → "Gateway linked" → Test connection → button instantly shows disabled "Retry in 20s" countdown, inline 401 message from the real API round-trip appears alongside, countdown ticks to expiry and the button re-enables. Zero console errors.

---

## [2.9.2] — 2026-10-08 · Plug Proof

### Fixed — "Test connection" works: the missing test endpoint exists now
- **404 resolved.** After linking their own gateway, clicking **Test connection** failed with `Test failed — Request failed (404)`: the button shipped in v2.9.0 but its dedicated endpoint (`POST /api/settings/payment-gateways/[id]/test-connection`) never made it into the release. The route now exists — role-guarded to the tenant's `hotel_admin`, scoped to their own property's gateways, and running inside the shared error wrapper.
- **A real round-trip, not a fake check.** The test performs an authenticated call *from the server* to Razorpay (`GET /v1/orders?count=1` with Basic auth) or Stripe (`GET /v1/balance` with the secret key) using the tenant's decrypted credentials, with a 10s timeout; manual methods (UPI-QR / bank) get a credential-completeness check instead.
- **Precise results, inline and as a toast.** Credential rejection (401), other HTTP statuses and network failures each map to their own actionable message — e.g. *"Razorpay rejected these credentials (401 Unauthorized) — re-check the Key ID / Key Secret pair"* — so the tenant always knows whether the keys, the mode or the network is at fault.
- **Audit trail** — every test is logged (`GATEWAY_TEST_OK` / `GATEWAY_TEST_FAILED`) with provider, mode and outcome.

### Verified
- curl: dummy Razorpay credentials → `200 { ok: false, "Razorpay rejected these credentials (401 Unauthorized)…" }` — a real API round-trip through the new endpoint.
- Browser QA (Settings → Payments): gateway link flow → "Gateway linked" toast → Test connection → inline red chip with the precise 401 message; zero console errors; audit entry written.

---

## [2.9.1] — 2026-10-08 · Settle Sure

### Fixed — payments work again in production + errors you can actually read
- **Production payment 500 resolved.** Every payment mode (POS settle Cash/UPI/Card, folio "Record Payment", booking-widget payments) failed with `Settle failed — Request failed (500)` on the production database: the v2.9.0 release added `Payment.gatewayId` / `Payment.gatewayRef` columns but the production database had not received that additive migration yet, so every `Payment` write crashed. The guarded additive patch (`ADD COLUMN IF NOT EXISTS`) has been applied to production — zero data touched, payments verified working.
- **Money-path APIs hardened.** All payment routes (POS settle, post-to-folio, folio GET/POST, gateway checkout & verify, booking payment-intent, group payments, POS order create/list) now run inside a shared error wrapper (`src/lib/route-error.ts`) that translates database failures into precise, actionable messages: a schema-drift `500` becomes a `503` that names the missing column and the fix, unique-constraint conflicts return `409`, record-not-found returns `404`, and connection failures return a `503` pointing at `DATABASE_URL` — no more blind "Request failed (500)" toasts.
- **Double-pay guard on the settle dialog.** The Cash/UPI/Card buttons now disable with a "Paying…" spinner while the charge is in flight (and the server already rejects a second settle on a paid order), so a double-click can never fire two payments.

### Verified
- Local end-to-end: orders settled via UPI, Cash and Card (all `200 · paid`), double-settle cleanly rejected (`400 · "Order is already paid"`), unknown order returns `404`.
- Browser QA: full golden path (add to cart → send to kitchen → settle via UPI) with the "Settled via UPI" toast, orders flipping to Completed + Paid, zero console errors.
- Production database: `Payment` table now carries `gatewayId`/`gatewayRef`; `PaymentGateway` and all key tables present.

---

## [2.9.0] — 2026-10-07 · Own Rails

### Added — tenants link their OWN payment gateway; guest money runs on the tenant's rails
- **Settings → Payments (tenant self-service).** A new settings tab where the *tenant* links their own gateway account — Razorpay, Stripe, Cashfree, PayU, Paytm, PhonePe, plus manual UPI-QR / bank-transfer methods. Until now gateways could only be assigned by the platform owner; the tenant's own account was unreachable. Keys are encrypted at rest (AES-256-GCM, `src/lib/crypto.ts`), masked everywhere in the UI (`rzp_••••••00`) and never returned by the API after saving.
- **Real charges, not labels.** POS settle, folio "Record Payment" and the public booking widget now create an actual order *at the tenant's gateway* (`POST /api/payments/checkout` → Razorpay Orders API with the tenant's keys), open Razorpay's hosted checkout, and verify the `HMAC(order_id|payment_id)` signature server-side (`POST /api/payments/verify`) before the payment is applied. Previously a "razorpay" payment merely recorded a label — no gateway call, no verification, no money movement evidence.
- **Hosted payment links** (`POST /api/payments/link`) — staff can generate a Razorpay Payment Link against a folio (guest pays on Razorpay's page via WhatsApp/SMS) and the money still lands in the tenant's account.
- **Per-gateway webhook** (`POST /api/payments/webhook/[gatewayId]`, public allow-listed, `x-razorpay-signature` verified with the gateway's own webhook secret): `payment.captured` / `order.paid` / `payment_link.paid` auto-finalize pending payments and settle the folio or POS order even when the guest's browser never returns to the app; `payment.failed` marks them failed.
- **Booking widget upgraded** — `/api/booking-engine/payment-intent` now prefers the property's default online gateway (tenant's keys) over platform env keys, and the public `/book` page opens the *real* Razorpay checkout when the intent is real (hold is released instantly if the guest dismisses the gateway).
- **Sandbox simulation** — a gateway without a full credential pair runs a clearly-labelled simulated checkout (`order_mock_*` → `pay_mock_*`), so the entire flow stays demoable/testable without live keys; simulation is server-guarded and can never bypass a real credential pair.
- **Audit & reporting** — `Payment` gained additive `gatewayId` + `gatewayRef` columns (safe for the Neon production sync) so every online payment records which gateway processed it and the provider-side payment id; activity log entries `GATEWAY_PAYMENT` / `GATEWAY_PAYMENT_FAILED` track the full trail.
- **Test connection** button does a real authenticated round-trip to Razorpay/Stripe from the server and reports credential problems precisely (401 vs network).

### Security
- Secrets only decrypt server-side at call time; checkout/verify/link endpoints are role-guarded (`hotel_admin`, `front_desk`, `restaurant_staff` for collection; `hotel_admin` only for key management); webhook signature failures return 400 so misconfigurations surface in the gateway dashboard; deleting a gateway with pending payments is refused (409).

### Verified
- agent-browser QA: gateway linked via Settings (masked key, webhook URL copy, test-connection banner), POS settle via gateway (order → Completed/Paid, toast with `pay_mock_*` ref), folio payment via gateway (balance ₹5,500 → ₹0, Settled), payment history row shows method + gateway reference. Zero console errors, zero page errors.
- API E2E: login → checkout (`order_mock_*`, pending) → PATCH webhook secret → correctly-signed webhook event → payment `success` with `gatewayRef`, folio balance decremented by the exact amount (8250.00 → 8126.55). Tampered webhook signature → HTTP 400.
- Responsive: 390px viewport has zero horizontal overflow (fixed a pre-existing Settings tab-bar wrap issue); desktop layout intact.

---

## [2.8.1] — 2026-10-07 · Crisp Sheets

### Fixed — invoices now print perfectly
- **Rebuilt the entire print pipeline.** Every print button used to call `window.print()` on the app shell (or rely on a `visibility:hidden` + `position:fixed` hack that breaks inside dialogs — a transformed ancestor re-anchors the fixed sheet and the dialog's scroll clip truncates it), so printed invoices came out wrapped in navigation/sidebar chrome, on the dark theme, cut off mid-document, or spread over stray blank pages.
- **New hidden-iframe print pipeline** (`src/lib/print.ts`): each print button now hands a *complete standalone document* to the printer — identical to the Download HTML sheets — with `@page` margins, exact color printing and a proper document title for the print queue. Nothing from the app UI can leak onto paper, and nothing clips.
- **Print documents added for every surface**:
  - Folio tax invoice (Billing) and reservation invoice — reuse the shared `invoiceHtml` sheet (GSTIN, HSN/SAC, CGST/SGST breakup, amount in words, declaration, signature block).
  - Restaurant guest bill — reuse the shared `posBillHtml` sheet.
  - **KOT — new thermal-style print document** (`kotPrintHtml`) mirroring the on-screen receipt 1:1 (big order number, brass qty column, hanging notes, gross → discount → taxable → **CGST @ 2.5% → SGST @ 2.5%** → total), prints correctly on both 80mm rolls and A4.
  - **Day Sales Summary — new Z-report print document** (`daySummaryPrintHtml`) with the full CGST/SGST collection split and per-method collections.
  - Platform-owner SaaS invoices — new standalone print sheet with line items, GST and payment history.

### Verified
- agent-browser QA on all surfaces: folio invoice (INV-RG-1001 — TAX INVOICE, GSTIN, HSN 996311/996331/998613, amount in words), KOT (CGST @ 2.5% / SGST @ 2.5% / Total incl. GST), guest bill (RESTAURANT TAX INVOICE + signatory) and Z-report (CGST/SGST collected, collections by method) each produced a clean standalone print document with **zero app chrome** and correct GST figures. Zero console errors, zero 4xx/5xx after seed.

---

## [2.8.0] — 2026-10-06 · Official POS GST

### Added — the official way, in the POS
- **Official GST marking on every POS surface**: the cart totals, KOT receipts and the order-detail bill breakdown now render the exact same structure as the folio tax invoice — gross amount → discount → **taxable value → CGST @ 2.5% → SGST @ 2.5%** → grand total. Labels adapt automatically if an admin ever overrides a dish's slab.
- **Guest Bill (restaurant tax invoice)**: a new receipt-icon action on every order row (and in the order detail sheet) opens a full official tax invoice — property masthead with **GSTIN**, **Place of Supply**, numbered item table with rate & amount, CGST/SGST rate breakup, **amount in words**, payment status (DUE / method / Room Folio), declaration and authorised signatory — with **Print** and **one-click HTML download** in the same visual language as the folio invoices.
- **Order-level discounts**: apply **% off or flat ₹** per order, before GST — tax is charged on the *discounted* taxable value (CGST §15, mirroring the promo handling on folio invoices). The math lives in one shared engine (`pos-gst.ts`) used by both the API (authoritative) and the cart (live preview), clamped server-side so no discount can exceed the bill.
- **Day Sales Summary (Z-report)**: a printable today-so-far report with order count, gross, discounts, taxable value, **CGST/SGST collected**, net sales, collections grouped by payment method (cash / UPI / card / gateways / room folio) and an unpaid-orders warning.
- **Reorder**: one tap pulls any of today's orders back into the cart — sold-out or removed dishes are skipped and reported in the toast.
- Menu composer: GST field defaults to the flat **5%** slab with a "CGST 2.5% + SGST 2.5%" hint (removes the old bar-at-12% leftover), and the property's **state** now flows into the bill's Place of Supply via Settings.

### Verified
- End-to-end QA: 10% discount on ₹740 → taxable ₹666 → CGST ₹16.65 + SGST ₹16.65 → total ₹699.30, identical in cart preview, API, KOT receipt and guest bill; flat discount clamps at the bill total; settle uses the discounted grand total. Zero console errors, zero 5xx.

---

## [2.7.0] — 2026-10-06 · Flat Five & Instant Payroll

### Changed — Flat 5% GST across the property
- **One slab for everything**: room, F&B, bar, laundry, misc and no-show charges now all bill at **5% GST — CGST 2.5% + SGST 2.5%** (previously rooms & bar billed at 12%, laundry & misc at 18%). Reservation invoices, folio bills, group consolidated bills and POS orders all compute from the same table, so the taxable value, CGST/SGST amounts, grand total and amount-in-words now line up everywhere.
- Menu items default to 5% GST for new dishes (the per-dish override stays available to admins), and the POS order tax math uses the same flat rate.
- No stored data was rewritten: GST is computed at billing time from the category table, so the change applies cleanly to existing and future folios without touching guest records.

### Added — Instant staff ⇆ payroll sync
- **Payroll follows the directory in real time**: creating a staff member now creates their current-month payroll draft in the same breath — the register shows them the moment you open it, no "Generate drafts" needed. The payroll read also self-heals: any active staff member missing from the register gets a draft on view.
- **HR profile at add time**: the Add-Staff dialog gains Designation, Department, Monthly salary and Join date fields (all optional), so payroll drafts are born with a real salary instead of zero.
- **Salary edits flow through**: changing salary in the HR directory refreshes the current-cycle payroll draft (net pay recomputed with manual allowances / bonus / advance preserved); processed and paid cycles stay frozen.

---

## [2.6.0] — 2026-10-06 · Golden Ticket

### Added — Invoice & details on every reservation
- **Actions menu on every reservation row**: the Reservations desk now gives each booking a row-level actions menu (⋯) — "Invoice & Details" opens the complete white-labeled GST tax invoice for that reservation, available for open *and* checked-out bookings, so the front desk can pull up (or re-issue) any guest invoice in two clicks.
- The invoice sheet shows the full stay summary alongside the statutory format: numbered line items (Qty, Rate, Taxable, GST%), CGST/SGST split, Place of Supply, payments recorded, amount in words, declaration and Authorised Signatory — with **Download** (standalone styled HTML, named by invoice number) and **Print** (print-isolated so only the invoice leaves the printer).

### Changed — One shared invoice format
- **New shared invoice primitives** (`src/lib/invoice-format.ts` + `src/components/shared/InvoiceDoc.tsx`): the payload types, money formatting, invoice notes (promo discounts, early-departure credits, departure postings) and the standalone HTML document builder now live in one place.
- **Billing & Folio refactored onto it** — folio bills, group bills and reservation invoices all render the identical white-labeled format from the same code path; formatting drift between surfaces is now impossible by construction.

### Changed — Refined kitchen tickets (KOT)
- **One shared receipt component** (`KotReceipt`): the "order sent" dialog and the order detail sheet print from the exact same redesigned ticket — property masthead in the display face with a brass rule, "KITCHEN ORDER TICKET" eyebrow, giant order number, a where/when strip (time · table/room/takeaway), items with a brass quantity column and hanging cooking notes, and a subtotal · GST · TOTAL (incl. GST) footer. No platform branding anywhere.
- **Richer WhatsApp broadcasts** (`kot-broadcast.ts`): ticket images gain a taller pine header with a brass underline rule, an "ITEMS · N" counter, brass quantity figures and an itemised Subtotal / GST / TOTAL block; plain-text broadcasts now carry the same Subtotal + GST breakdown lines before the total.

---

## [2.5.0] — 2026-10-05 · White Label

### Added — Payment Gateways (platform owner → tenants)
- **New owner-console module — Revenue → Payment Gateways**: the software owner can now assign online payment providers to any tenant business. Supported providers: Razorpay, Cashfree, PayU, Paytm, PhonePe, Stripe, UPI QR (manual) and bank transfer, plus a Custom option.
- **Per-gateway configuration**: display label, test/live mode, merchant/key ID, key secret (encrypted at rest with AES-256-GCM, never returned by any API, never shown to the tenant), enable/disable switch, a per-property default, and platform-side notes. Secrets cannot be stored on demo tenants; one default gateway per property is enforced server-side.
- **Tenant side**: the assigned gateways appear read-only on Settings → Property ("Online Payments" card), and usable at the point of payment — the POS settle dialog gains "Pay via <gateway>" buttons and the folio/group payment dialogs gain an "Online gateway" section in the method selector.
- **Server-side method validation**: `/api/payments` and the POS settle endpoint accept any method matching an *enabled* gateway of the property (e.g. `razorpay`), so a tenant can only pay through gateways the owner actually assigned.
- New `PaymentGateway` Prisma model (`prisma/manual-migrations/v2.5.0_payment_gateways.sql` carries the idempotent PostgreSQL migration for production; local SQLite was pushed with `db:push`).

### Added — Openable orders in the POS
- **Tap any order to open its details**: the Today's Orders table is now fully openable (click the row or the eye button) — a detail sheet shows every item with its live kitchen status, cooking notes, the bill breakdown (subtotal, GST, total) and payment info.
- **KOT updates from the POS terminal**: the separate `KOT Display` tab is gone. Item statuses (Pending → Preparing → Ready → Served) are driven directly from the order detail sheet — tap a status chip to advance, plus All-ready, Mark-served and Print-KOT (reprint) actions. The Kitchen Display under PMS keeps the same powers for the kitchen.
- **Live progress on the rows**: each order row now carries a `2/3 ready` chip (amber while cooking, green when plated) so the kitchen queue reads at a glance without any extra tab.

### Changed — White-labeled documents
- **KOT is now fully the hotel's**: the printed kitchen ticket header shows the property's own name instead of the platform name, and the "Sent via Velurex HMS" signature was removed from KOT printouts, WhatsApp text messages and the ticket image (image height tightened accordingly).
- **GST tax invoice format upgraded** (screen, print and HTML download): numbered line items with Qty and Rate columns, a CGST/SGST split GST summary, Place of Supply, Amount in words (Indian numbering), a legal declaration line and an Authorised Signatory block — every line branded to the tenant hotel, zero platform branding. The consolidated group invoice also gained amount-in-words and the signature block.

### Notes
- No breaking changes; the invoice payload gained `hotel.state`/`hotel.email` (additive). Existing orders, folios, invoices and payments are untouched.

---

## [2.4.0] — 2026-10-05 · Kitchen Wire

### Added — KOT WhatsApp broadcast (F&B / POS → Settings → WhatsApp API → Step 4)
- **KOTs now reach WhatsApp automatically**: the moment an order is sent to the kitchen, the full ticket — items, quantities, cooking notes and GST total — is broadcast to the property owner(s) and a tenant-managed group list. Owner numbers are picked up automatically from active admin accounts (deduplicated); the group list holds up to 12 numbers configured per tenant.
- **Branded ticket images**: the KOT is rendered server-side as a pine-and-brass receipt image (hotel name header, KOT number, table/room strip, monospace item lines with amber note lines, GST total footer) via SVG → PNG, sent with a one-line caption. If image delivery fails, the plain-text version is sent instead; a "Text only" format switch is available.
- **KOT broadcast settings card**: on/off toggle, image/text format selector, group-number editor (one per line) with counts, and a live text-message preview. Every send is logged in the WhatsApp message log (`kot_broadcast`, per-number delivery status; "Simulated" until Cloud API credentials are live).
- **Zero-schema-change config**: broadcast settings ride inside the existing WhatsApp config JSON alongside the template switches — nothing to migrate, existing tenants default to enabled/image and can switch off any time. Recipients are hard-capped at 10 per ticket; a KOT is not a marketing channel.

### Added — KOT Display tab inside the POS
- **Live kitchen queue in the POS**: a new `Ordering | KOT Display` segmented control at the top of the POS; the KOT Display shows pending kitchen tickets as receipt-style cards (order number, table/room badge, elapsed minutes with late-ticket amber highlight, item lines with notes).
- **Item-level progression from the POS**: status chips on every item (Pending → Preparing → Ready → Served) tap to advance — the same API and realtime feed as the Kitchen Display — plus All-ready and Served actions per ticket, a live pending count badge on the tab, 15s auto-refresh and instant SSE updates.

### Changed — POS terminal layout
- **Fixed-height menu panel**: the dish grid now scrolls inside its own panel (slim brass scrollbar, category tabs and search pinned) instead of stretching the page — the POS behaves like a terminal on desktop while mobile keeps a capped 62vh scroller.
- **Bounded cart**: long orders scroll internally (max 300px) so Totals and Send to Kitchen stay reachable.

### Security & data
- Broadcast sends are strictly best-effort and never block or fail order creation; recipients resolve server-side (owner accounts + tenant config — never client-supplied); phone-shape validation on save; every send is audit-logged per number. No data hard-coded in source, no schema changes, no existing data touched.

---


## [2.3.2] — 2026-10-05 · Menu Craft

### Changed — Menu management redesigned (F&B / POS → Manage)
- **Two-pane manager replaces the scroll list**: a course rail (All · Starter · Main · Dessert · Beverage · Bar) with live dish counts and a live/sold-out summary sits beside a detail pane — jump straight to a course instead of scrolling one mixed list. On mobile the rail becomes horizontally scrollable chips.
- **Wider dialog, pinned chrome**: `sm:max-w-3xl` with the header and summary footer always visible and a single clean scroll area (rail stays sticky while the pane scrolls).
- **Item rows rebuilt**: photo thumb, veg dot, full-width dish names (no more truncation), category chip, ₹-prefixed price field, availability switch with sold-out badge + dimmed row, and admin-only delete — all in one card row with hover feedback.
- **Inline rename**: click any dish name (pencil affordance on hover) to rename in place — Enter saves, Esc cancels; saved via the existing role-guarded `PATCH /api/menu/[id]`.
- **Collapsible composer**: the "+ New dish" form now collapses to a button, auto-opens on an empty menu, labels every field (dish name, course, price with ₹ prefix, GST with % suffix, Veg/Non-veg segmented control, description, photo) and auto-jumps the rail to the course you just added. Enter submits from any field.

### Fixed
- Mobile (≤390px) horizontal overflow: the manager dialog could exceed the viewport and clip row controls (flex `min-width:auto` on the scroll container + grid min-content widths) — fixed with `min-w-0` containment and a wrapping photo/add row. Nothing overflows now.

### Security & data
- Pure UI reorganization: zero API changes (existing auth-guarded, property-scoped menu endpoints only), zero DB writes beyond the usual item edits, no data in source code, no existing data touched.

---

## [2.3.1] — 2026-10-05 · Resilience Patch

### Fixed — production 500s on pre-v2.3.0 databases
- **Root cause**: v2.3.0 added `Plan.tagline` / `Plan.badge` columns and the `AddonCatalog` table as an additive migration, but production databases that have not applied `prisma/manual-migrations/v2.3.0_subscription_redesign.sql` yet made every full-column Plan read (and any AddonCatalog read) throw Prisma P2021/P2022. Because the entitlements engine is used by nearly every guarded route, this surfaced as 500s across Channels & OTAs ("Could not load channels"), My Subscription ("Unexpected end of JSON input" — non-JSON error body) and the entire owner console.
- **Schema-resilient reads** (`src/lib/plan-safe.ts`): hot paths (entitlements, guards, cron) now select only the core Plan columns that exist in every schema version; marketing columns and the add-on catalogue are read through helpers that degrade gracefully (`""` / `[]`) on older schemas and return real data automatically once the migration is applied. A per-process memo stops repeated doomed queries from re-running (one attempt, then the resilient path; self-heals after restart/migration).
- **Graceful writes**: owner plan create/update retries with core columns (tagline/badge edits are skipped harmlessly on old schemas); add-on catalogue reads/writes return honest 503 JSON (`SCHEMA_NOT_MIGRATED`) instead of crashing; tenant `buy_addon` reports the same clear message.
- **Zero data touched**: the patch is read/write resilient on both pre- and post-v2.3.0 schemas — no existing plans, subscriptions, invoices, add-on purchases or overrides are modified, and no destructive SQL is introduced. Security middleware (rate limits, CSRF guard, proxy headers, AES-256-GCM secrets) is untouched; no data was hard-coded into source.
- **Verification**: old-schema simulation on a live database (rename-based rollback of tagline/badge + AddonCatalog) confirmed every entitlements call, plan read and catalog read degrades gracefully with legacy add-on fallbacks intact, then restores with zero data loss; full browser QA (owner console, impersonation, tenant My Subscription + Channels) passed with zero console errors.

---

## [2.3.0] — 2026-10-05 · Pricing Studio

### Added — subscription model redesign (4 tiers + add-ons marketplace)
- **Four-tier plans** replace the three-tier model: **Starter ₹1,999** (10 rooms / 3 staff / 1 OTA / 50 WA msgs — guesthouses & small B&Bs), **Basic ₹4,999** (25 rooms / 10 staff / 3 OTA / 200 WA msgs + Restaurant POS + Excel export), **Pro ₹9,999** (75 rooms / 30 staff / 3 properties / 6 OTA / 1000 WA msgs + Night Audit + WhatsApp Automation + Advanced Reports + Multi-property — badge *Most Popular*), **Enterprise ₹19,999** (unlimited rooms/staff/properties/OTA, 5000 WA msgs + Dynamic Pricing + API & Webhooks + White-label — badge *Best Value*).
- **Add-on catalog** (`AddonCatalog` table): 15 seeded add-ons in three categories — *Feature unlocks* (Restaurant POS, Night Audit, WhatsApp Automation Suite, Dynamic Pricing Engine, Advanced Reports, Excel Export, API & Webhooks, White-label, Priority Support), *Capacity packs* (Extra Rooms +10, Extra Staff Seats +5, WhatsApp Messages +500, Extra OTA Channel, Extra Property) and *Services* (Assisted Onboarding one-off). Each carries a `grants` JSON (feature flags / limit boosts / support tiers), plan availability, marketing badge and icon; capacity packs stack, feature unlocks are single-purchase.
- **Owner console → Add-ons Catalog** (new Revenue nav item): full CRUD with a live grants editor (per-feature toggles, limit boosts, support-tier picker), plan-applicability chips, badge/icon/price/sort controls, purchase counters and safe delete (deactivates when holders exist; hard delete only when never purchased). Every mutation is audit-logged and clears the entitlements cache.
- **Plan editor upgraded** (Subscriptions → Manage plans): tagline + marketing badge fields on create & edit, richer feature template (16 keys from the shared catalog), plan cards show badge & tagline.
- **Tenant Billing → My Subscription redesigned**: 4 plan cards with badges/taglines/premium feature highlights, "Compare all features" table (16 rows), add-ons grouped by category with "In your plan" / "Active" / "Add more" states, and owned-add-on chips on the current-plan card.
- `src/lib/feature-catalog.ts` — single source of truth for feature keys (16 features: 5 limits, 9 module flags, support & backup tiers) shared by the owner editors and the pricing UI; `AddonCatalog.grants` merged into effective entitlements between plan features and per-tenant overrides (legacy pre-catalog add-on rows keep working).
- `GET /api/subscription` now returns `catalog` + `ownedAddons`; `buy_addon` validates against the owner-managed catalog (plan applicability, duplicate protection, stackable quantity) and prices come server-side only.
- `POST/PATCH /api/owner/plans` accept `tagline`/`badge`; new `GET/POST /api/owner/addons` + `PATCH/DELETE /api/owner/addons/[id]` (requireOwner-guarded, audit-logged, input-validated).
- `Plan.tagline` / `Plan.badge` columns; manual migration SQL shipped at `prisma/manual-migrations/v2.1.0_subscription_redesign.sql` + `prisma/seed-live.ts` seeds the four plans & the catalog idempotently.

### Fixed — errors found in full-app QA
- **Tenant self-service actions were completely broken in production**: the subscription view POSTed to `GET`-only `/api/subscription` → 405 on every upgrade / downgrade / add-on purchase / pay-now. Actions now target `/api/subscription/actions`.
- **Radix Select crash**: badge pickers fed empty-string item values → client-side exception blew up the Add-ons editor and plan dialogs; empty badge now uses a `none` sentinel.
- **Add-on grants double-serialization**: the owner API re-serialized an already-JSON grants string, silently saving `{}` — grants never persisted from the editor; now normalized on both create and update.
- **Subscription view dead-ended on refresh**: the view refused to load without the in-memory JWT even though the HttpOnly session cookie was valid; Bearer header is now optional and cookie auth carries refreshes (pattern aligned with the rest of the app).

### Security review (this release)
- New owner routes are `requireOwner`-guarded with platform-role write-matrix support (`addons` added for platform_admin/platform_finance), CSRF-guarded, audit-logged, with key regex validation, price clamping, category whitelist and string-length caps.
- Add-on purchase pricing is resolved server-side from the catalog row (body price never trusted); plan applicability and duplicate/stack rules enforced server-side; `propertyId` always derived from the session (no IDOR surface).
- All DB access parameterized via Prisma; no raw SQL on user input; no secrets in client bundles.

---

## [2.2.0] — 2026-10-04 · WhatsApp Studio

### Added — WhatsApp tab upgrades (req ⑦ parity)
- **Template Studio**: tenants customize the copy of Booking Confirmation, Pre-arrival and Post-stay messages with placeholders (`{hotel}`, `{guest}`, `{confirmation}`, `{room}`, `{checkin}`, `{nights}`, `{amount}`), live preview on sample data, placeholder quick-chips and one-click "Reset to default". Stored per property (`WhatsAppConfig.templatesJson`, additive — default copy unchanged until customized).
- **Automation switches**: per-template auto-send toggles (`WhatsAppConfig.automationJson`) — pause/resume the automatic booking confirmation, the night-audit pre-arrival campaign and post-stay sends. Manual bulk triggers always remain available.
- **Enforced everywhere**: online bookings (`booking-guard`), the night-audit auto campaign (`source:"auto"` now skips when toggled off), manual bulk triggers and reservation-linked sends all render the customized copy (`buildTemplateBody`).
- New `GET/PATCH /api/whatsapp/templates` (PATCH is hotel_admin-only, validated ≤1000 chars, activity-logged).
- Message log: search box filtering phone / body / confirmation number; empty-search state.
- Header: "Manage connection" button jumps to Settings → WhatsApp API.
- Plan note: WhatsApp automation remains a Pro+ feature — Basic tenants see the existing upgrade dialog.

---

## [2.1.0] — 2026-10-04 · Always Live

### Fixed — realtime status stuck on "Polling"
- **Root cause**: the browser's socket.io client connected through the sandbox gateway (`/?XTransformPort=3003`), which does not route bare-`/` requests — the handshake got Next.js HTML back, so the realtime connection never established and the topbar permanently showed "Polling". Any deployment without that gateway had the same problem by design.

### Changed — in-app realtime (Server-Sent Events)
- New in-process event bus (`src/lib/event-bus.ts`) + `GET /api/realtime/stream` SSE endpoint: same-origin, authenticated by the existing session cookie/proxy, heartbeat every 25s, auto-reconnect. No extra port, no gateway dependency — works on every host the app runs on.
- `emitRealtime` (used by ~15 server call sites: POS/KOT, folio, night audit, activity log, channel sync) now publishes to the bus — call sites unchanged.
- Client (`src/lib/realtime.ts`) rewritten on `EventSource` with the identical public API (`connectRealtime`, `useRealtime`, `pingRealtime` via new `GET /api/realtime/ping`).
- `GET /api/health` no longer probes the external service — realtime is reported from the process itself.
- **Polling floor**: when push is unavailable, the shell refreshes notifications and the sync marker every 45s — "Polling" is now an honest, working fallback mode.
- The standalone realtime mini-service keeps running (dev-server keeper role) but is no longer on the critical path.

---

## [2.0.1] — 2026-10-04 · Polish Patch

### Changed
- Tenant sidebar/footer and platform-console footer: the version marker is now plain, non-interactive text (`Velurex HMS v2.0.1`) — the brass highlight pill and the clickable "What's new" dialog were removed per product decision. Release history remains documented here and in `src/lib/version.ts`; `GET /api/health` still reports `APP_VERSION`.

---

## [2.0.0] — 2026-10-04 · Growth Release

First feature drop under the version series — three major tenant capabilities plus platform polish.

### Added — Staff Management (Task 35-a)
- Staff directory with KPIs (headcount, monthly base-salary total) and per-staff profiles.
- **Attendance register**: per-day Present/Absent/Leave/Half-day marking, punch-in / punch-out, monthly attendance summary per staff member.
- **Payroll**: one-click "Generate drafts" for the month (prorated by attendance), review, "Mark paid" freezes the record (status, paid date, payment method) — full audit via activity log.

### Added — Menu images & Advanced Booking Engine (Task 35-b)
- Image upload infrastructure: `POST /api/uploads` (role-guarded, MIME + magic-byte validated, size-capped, stored as immutable public assets) and `GET /api/uploads/[id]`.
- Menu items accept photos — client-side canvas compression (512px, JPEG q0.82), thumbnail previews in add/manage/ordering grids.
- **Storefront tab**: stay policies (check-in/out times, minimum nights 1–30, cancellation policy), room-type photo galleries (up to 6 each), paid add-ons (upsells: flat / per-night / per-guest pricing, ordering, active toggle).
- Booking flow upgrades: photo galleries on room cards, policy chip strip, dedicated add-ons step with running total, min-nights enforcement in search/hold/book (422 with clear messaging), upsell-inclusive tax & grand totals, breakdown on confirmation.
- **Per-tenant hosted storefronts**: every property gets `GET /book?property=<id>`; availability dates header fix.

### Added — Revenue & Marketing (Task 35-c)
- Growth overview: KPIs (revenue, ADR, RevPAR, ARPU), revenue trend, 7-day weekday-moving-average forecast, booking funnel, guest segments, channel mix, marketing and payment summaries, period comparison.
- **Marketing Studio**: campaigns CRUD (linked promo codes, budget, audience), activate/pause, record results (reach, conversions, revenue, spend) with computed ROI and summary strip.
- Owner console analytics: MRR basis & trends, signups, GMV, top businesses, plan mix, retention.

---

## [1.1.0] — 2026-10-03 · Distribution Release

### Added — Channel management
- Normalized OTA connect with three link technologies: **API keys**, **OAuth 2.0** (scoped tokens: inventory.write / rates.write / bookings.read) and **iCal** (3-step connect → map → go-live wizard).
- Credentials encrypted at rest (AES-256-GCM `v1:iv:tag:cipher`), inbound booking webhooks, outbound iCal feed per property, channel room mapping and a full Sync Log audit trail.
- Plan-gated OTA slots with upgrade prompts.

---

## [1.0.0] — 2026-09-29 · First Light

### Added — Initial production release
- Hotel operations: property setup, room types & rooms, rate plans, reservations lifecycle, guest CRM, folio & billing with GST, payments, housekeeping, maintenance, POS with kitchen KOT, night audit with business-date roll, dynamic pricing, reports.
- Booking engine with promo codes and guard rails; channels groundwork; WhatsApp tab & config.
- SaaS platform: Plan / Subscription / add-ons / feature overrides, GST invoices (VXL-YYYY-XXXX), platform payments, coupons (incl. trial-extension), support tickets, announcements, onboarding checklists & leads, usage metrics, platform audit log.
- Auth & security: JWT httpOnly sessions, TOTP 2FA (RFC 6238, AES-256-GCM secrets, scrypt recovery codes), rate limiting, CSRF guard, CSP/HSTS headers, forced password reset for temp-password tenants (`Vlx@XXXXXXXX`).
