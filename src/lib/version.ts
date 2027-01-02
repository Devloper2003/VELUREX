/**
 * Velurex HMS — release versioning (single source of truth).
 *
 * Convention (SemVer MAJOR.MINOR.PATCH) — the release series is continuous:
 *  - MAJOR  big milestone / pricing or data-model migration / rebrand
 *  - MINOR  a feature drop shipped to production (new functionality)
 *  - PATCH  bug fixes & UI polish with no new features
 * Every change that lands on `main` MUST carry a version bump and a
 * CHANGELOG.md entry. Keep this file in sync with CHANGELOG.md — that file is
 * the human-readable record; RELEASES below is the machine-readable mirror.
 */

export const APP_NAME = "Velurex HMS";
export const APP_VERSION = "2.26.0";
export const APP_VERSION_TAG = `v${APP_VERSION}`;
export const APP_RELEASE_CODENAME = "Referrals";
export const APP_RELEASE_DATE = "2026-12-29";

export type ReleaseNote = {
  version: string;
  date: string;
  codename: string;
  highlights: string[];
};

/** Newest first — every shipped release, one entry each. */
export const RELEASES: ReleaseNote[] = [
  {
    version: "2.26.0",
    date: "2027-01-02",
    codename: "Referrals",
    highlights: [
      "New Referrals tab (Growth & Revenue → Referrals): manage referral & travel-agent partners with auto-generated shareable codes — live stats per code show bookings and revenue each partner has brought",
      "Booking form: Source gains Travel Agent and Referral options with a partner picker (agent bookings link to agents, referral bookings to referrers); the partner code saves on the reservation and drives the per-code stats",
      "Deactivate/reactivate partners without losing their history; codes are unique per property and race-safe on creation",
    ],
  },
  {
    version: "2.25.0",
    date: "2027-01-02",
    codename: "Portal Money",
    highlights: [
      "Record Payment gains an OTA method — payments the guest already made through a travel portal (Booking.com, MakeMyTrip collections…) can now be recorded on the folio with the portal reference, badge-coloured like the OTA source",
    ],
  },
  {
    version: "2.24.0",
    date: "2027-01-02",
    codename: "Full Address",
    highlights: [
      "New Reservation (New Guest) gains Address, City and Pincode fields — the guest's address prints in the invoice's Bill To block (address, city — pincode) so GST invoices carry complete customer details",
      "Guest profiles (Guests tab) gain a Pincode field alongside address/city; the guests API saves it and the invoice carries it",
    ],
  },
  {
    version: "2.23.0",
    date: "2027-01-01",
    codename: "Smart Dial",
    highlights: [
      "Every phone number field now syncs the country code automatically: type just the mobile digits and the number stores as +91 98765 43210 (India default) — a country selector (India, UAE, Saudi, Nepal, US/CA, UK, Australia, Singapore, Malaysia) covers NRI and international guests",
      "Applied everywhere phones are entered: New Reservation guest, Guest profiles, Booking engine (guest-facing), Hotel phone in Settings, Business creation in the owner console. WhatsApp sends, tel: links and guest lookups always carry the dialling code",
      "Legacy numbers without a code gain it as soon as the field is edited; digits-only validation everywhere keeps passing",
    ],
  },
  {
    version: "2.22.0",
    date: "2027-01-01",
    codename: "Repeat & Hourly",
    highlights: [
      "Booking source gains two options: Repeat (loyal returning guest) and Google (booked via Google) — both colour-badged on the reservations list",
      "Check-in / check-out now accept TIME along with the date — hourly / day-use guests (same-day 14:00 → 20:00) can be entered directly. A same-day timed stay bills as one night, the times round-trip exactly in the hotel's timezone, and check-out must simply be after check-in",
      "Time-aware editing too: the modify-reservation flow keeps a stay's time components instead of stripping them to midnight",
    ],
  },
  {
    version: "2.21.0",
    date: "2026-12-31",
    codename: "Multi Room",
    highlights: [
      "One booking, MULTIPLE ROOMS: the New Reservation form now lets you tick extra rooms of the same type — all rooms land under one auto-generated group with the same guest, dates and rate. Check-in and check-out offer a one-tap “saare rooms ek saath” toggle (bulk endpoints handle every room, auto-assigning a free room to the master if needed), and the group's consolidated bill covers them all",
      "The reservation POST accepts groupMaster so the primary room is marked the group payer — food/extra charges can be routed to it and one consolidated GST invoice covers every room",
    ],
  },
  {
    version: "2.20.0",
    date: "2026-12-31",
    codename: "Clear Dues",
    highlights: [
      "Billing & Folio cards now answer the two questions that matter — PAID kitna, DUE kitna. The third card reads “Due ₹X” (warn when money is owed, green Paid-in-full when not); a pending food due is called out on the card, and an unconsumed room advance explains itself (“Room rent ₹1,500 advance se settle hoga (night audit)”)",
      "Check-out shows the FULL due before confirming: posted folio balance + room rent night audit has not posted yet (departure-posted at checkout) — with a prominent ⚠ alert to collect the payment first. The confirm button reads “Confirm Check-out · Due ₹X” until the dues clear, and the folio table gains a “Room rent — checkout pe post hoga” row so nothing surprises at settlement",
    ],
  },
  {
    version: "2.19.0",
    date: "2026-12-31",
    codename: "Paper Trail",
    highlights: [
      "Two bill formats in Billing & Folio: GST Invoice (CGST/SGST breakup, HSN codes) for business guests and filings, and a plain Bill (No GST) — pre-GST amounts, no tax columns, for walk-ins and non-GST customers. Print and Download PDF both follow the selected format",
      "All document downloads are now PDF (was .html): GST invoice, simple bill, payment receipts, group consolidated invoice and POS bills — A4 pages generated in the browser from the same sheet the Print button uses, with multi-page slicing for long folios",
    ],
  },
  {
    version: "2.18.0",
    date: "2026-12-30",
    codename: "Own The Series",
    highlights: [
      "Invoice numbers are now the HOTEL'S OWN SERIES: set the prefix (RK, VXL, INV…) and the starting number in Settings → GST & Legal — every GST invoice is numbered prefix-0001, prefix-0002 … in sequence, and the number stays the same on re-print, download and WhatsApp/email copies",
      "Food charges on invoices read clean — the POS order reference (POS ORD-xxxx) no longer prints in the description; the order link is kept internally",
      "Allocation is race-safe (atomic counter bump in Postgres) and burned numbers are impossible: a reservation's invoice number is assigned once and stored",
    ],
  },
  {
    version: "2.17.0",
    date: "2026-12-30",
    codename: "Full Stay Bill",
    highlights: [
      "The bill now covers the ENTIRE stay: room accommodation for all booked nights (room ₹ + food ₹ = final total) is invoiced upfront — not just what night audit has posted so far. Posted folio charges are netted against the projected room line, so nothing double-counts as nights post",
      "Billing & Folio header now reads Total bill ₹X / Paid ₹Y / Due ₹Z — e.g. room ₹1,500 + food ₹80 = ₹1,580 total, paid ₹1,500, due ₹80 until the guest settles it; the GST tax invoice (screen + print/download) shows the same full-stay totals with the legally required GST breakup",
      "Make Payment pre-fills the remaining due; a settled folio shows Settled ₹0.00, an overpaid one shows Advance on file",
    ],
  },
  {
    version: "2.16.1",
    date: "2026-12-30",
    codename: "Fair Folio",
    highlights: [
      "Billing & Folio: a paid room advance no longer reads as a negative balance. Food & other service charges now show as their own DUE (the advance is understood as room money), the balance card reads “Advance on file ₹X” in green instead of a red −₹X, and Make Payment pre-fills the food due so it can be settled in one tap",
      "Same treatment on the GST invoice (screen + print/download) and the group consolidated invoice: a credit folio shows “Advance on file” instead of a negative Balance Due",
      "Folio list: a folio with an advance on file now shows “Advance ₹X” instead of the misleading “Settled” badge — Settled only when the folio truly nets to zero",
    ],
  },
  {
    version: "2.16.0",
    date: "2026-12-30",
    codename: "One Click Connect",
    highlights: [
      "Google Business Profile is now PLATFORM-WIDE: the software owner saves Velurex's own OAuth client once in the owner console (Integrations → Google Business Profile) and every hotel tenant connects with a plain Connect click — no Google Cloud setup, no per-hotel config. Resolution order per property: own client → platform client → environment",
      "CRITICAL platform-settings fix: setPlatformSetting stored sensitive values as plaintext while flagging them encrypted, so every read (which decrypts) returned null — Razorpay secret, WhatsApp token, SMTP pass and the Google client secret were silently unusable. Values are now truly encrypted at rest (AES-256-GCM) and round-trip correctly",
    ],
  },
  {
    version: "2.15.0",
    date: "2026-12-30",
    codename: "Front Desk Plus",
    highlights: [
      "OTA bookings now say WHERE they came from — pick the OTA (Booking.com, MakeMyTrip, Airbnb, Agoda…) when the source is OTA and it shows on every reservation row",
      "GST invoices done properly: optional GST billing details (company name, guest GSTIN, address) on the reservation flow into the invoice's Bill To section, and the hotel's uploaded logo now prints on every invoice",
      "Bills deliver themselves — generating an invoice auto-sends it to the guest's WhatsApp and email (print/download still there, plus manual WhatsApp/Email buttons). Email needs RESEND_API_KEY + RESEND_FROM secrets; WhatsApp uses the connected number",
      "Guest picker: shows 3 matches with a scroll, and every match carries one-tap Google-search and Call buttons",
      "Google Business Profile is now self-service — save your own OAuth Client ID/Secret right from Settings (encrypted at rest) and connect, no platform secrets needed. The card shows the exact redirect URI to register",
      "Room status dropdown lists every status in one place, including Occupied (selectable only when a guest is checked in)",
      "Schema additions (OTA name, GST fields, Google client config) now apply themselves at runtime as additive ALTERs — no manual migration step on deployments",
    ],
  },
  {
    version: "2.14.2",
    date: "2026-12-30",
    codename: "Clear Layers",
    highlights: [
      "Fixed: select dropdowns opening over dense tables (Rooms grid) blended into the rows beneath — the next row's status trigger peeked out under the menu edge and looked like a broken extra item. Menus now render as clearly floating layers: Radix popper positioning (with a solid shadow) app-wide, plus a subtle scrim that dims the page behind any open select menu and absorbs the outside click",
    ],
  },
  {
    version: "2.14.1",
    date: "2026-12-29",
    codename: "Fresh Shell",
    highlights: [
      "Fixed: installed PWAs and returning browsers never received new releases — the service worker served the app shell cache-first and its cache name had not been bumped since v2.13.0, so the browser saw an unchanged sw.js and kept everyone frozen on the old shell (this masked the v2.14.0 fixes on real devices). Navigations are now network-first (offline still served from cache) and the cache name is bumped per release — plus a reminder comment in sw.js so it never silently rots again",
      "Deploy hardening: wrangler.jsonc now declares Observability traces + issues explicitly so dashboard debugging settings survive every deploy",
    ],
  },
  {
    version: "2.14.0",
    date: "2026-12-29",
    codename: "Solid Ground",
    highlights: [
      "Fixed: every hotel-side write on the Cloudflare deployment — new reservations, edits, check-in/out, group actions, promo redemptions — died with the “hard-refresh” 500. Root cause: Prisma plans writes with include / updateMany / $transaction as implicit transactions, and the Neon HTTP driver adapter rejects all transactions. A wrapper adapter (src/lib/prisma-neon-http-tx.ts) now runs those statements sequentially over the same stateless transport — writes work everywhere again",
      "Fixed: photo uploads in Settings (property photo), Guests (profile photo) and Maintenance (ticket photos) always failed — those views posted FormData to /api/upload, an endpoint that does not exist. They now compress in-browser and use the real JSON asset endpoint /api/uploads (shared helper src/lib/upload-client.ts), and Settings accepts /api/uploads/… URLs",
    ],
  },
  {
    version: "2.13.2",
    date: "2026-12-29",
    codename: "Steady Send",
    highlights: [
      "Fixed: Send custom message (WhatsApp Business page) could answer an opaque 500. Two causes closed — the plan/entitlement lookup no longer crashes on a damaged plan row or a deleted plan (it degrades to no-plan instead), and the route now returns the real reason as a readable message instead of a blank 500",
      "Honest toasts — a message Meta refused is reported with the TEST-number recipient-list fix, a simulated message says it was not sent, and an accepted message says exactly that (accepted, delivery shown in the log)",
    ],
  },
  {
    version: "2.13.1",
    date: "2026-12-29",
    codename: "Delivery Proof",
    highlights: [
      "WhatsApp test message now tells the truth — Meta saying OK is not the same as delivered, so after every send Velurex asks Meta for the real delivery status of that message and reports success only when it actually reached the handset",
      "Meta TEST numbers explained — if the connected line is Meta's free test number (verified as NOT_VERIFIED) the Verify step says so, and a test that did not arrive shows the exact fix: Meta App Dashboard → WhatsApp → API Setup → To → manage phone number list → add your number and verify the code",
      "Template fallback — when Meta refuses a business-initiated text outside the 24h window the test re-sends as the approved hello_world template",
    ],
  },
  {
    version: "2.13.0",
    date: "2026-12-29",
    codename: "Open Lotus",
    highlights: [
      "Launch animation on every open — the app now opens with the real Velurex mark blooming in (tile pop, brass halo, highlight sweep, wordmark rise, progress fill) and then the veil lifts onto the dashboard. It plays on phone, tablet and desktop alike, including the installed PWA, because the splash background now matches the manifest native install splash, and honours reduced-motion. The old once-per-session overlay and the animated logo in the login header were removed; headers are still",
      "Google Business Profile is now a real, live integration instead of a typed-in email: the hotel admin signs in with Google (OAuth 2.0 + PKCE, Business Profile scope only), access/refresh tokens are AES-256-GCM encrypted in the property row and never leave the server. Settings shows the listing rating and review count read live from Google (60s auto-refresh plus an instant realtime push on every sync/reply), lists latest reviews and lets the owner publish or delete replies directly on the listing. If several listings belong to the account, one is picked to bind. Reconnect is prompted the moment Google rejects the stored sign-in",
      "Google credentials live only in the environment (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET) — add them with `wrangler secret put`. Until they exist the connect button explains exactly what the platform owner must add, instead of throwing an error",
      "Fixed the 4xx/5xx noise in the hotel-owner dashboard: connecting Google no longer fails with a 400 on an empty or invalid email (the typed-email step is gone), the platform Health view can no longer crash on the database-size probe, and non-JSON server failures now read as an actionable sentence instead of a bare Request failed (501).",
      "Service-worker cache bumped so every installed PWA picks up the new opening animation and Google screens on the next open",
    ],
  },
  {
    version: "2.12.4",
    date: "2026-12-29",
    codename: "Pinned",
    highlights: [
      "Sidebar truly frozen now — the global `overflow-x: hidden` rule on html/body was silently breaking position:sticky, so the platform-console sidebar still moved up/down with the page. The rule now uses `overflow-x: clip` (same no-horizontal-scroll behaviour, no scroll container) and both shells pin the sidebar with position:fixed, so it can never scroll away regardless of any ancestor overflow rule",
      "Bonus: the sticky topbar in both shells (and any other sticky element) sticks to the viewport again — same root cause",
    ],
  },
  {
    version: "2.12.3",
    date: "2026-12-29",
    codename: "Full Frame",
    highlights: [
      "Add Business is a proper full-page workspace now — wider frame with side-by-side panels on desktop (Identity + Location & contact, Plan + Billing), so the whole form fits the screen instead of a narrow column",
      "The business detail dialog fits the screen: title and the Overview/Subscription/Users/WhatsApp/Audit tabs stay pinned while only the tab content scrolls, on every screen size",
      "Sidebar hardened across the whole app — it stays frozen while pages scroll, and its scrollbar is now clearly visible (wider, brass thumb, Firefox scrollbar-color fallback) so every menu item is reachable on short screens",
      "Security sweep: no credentials left in code — the real-owner seed now requires VLX_OWNER_SEED_PASSWORD at run time (the script refuses to run without it), the console-test seeder generates a random throwaway password per run, and the demo gateway key uses an obvious rzp_test_seed_placeholder",
    ],
  },
  {
    version: "2.12.2",
    date: "2026-12-29",
    codename: "Live Wire",
    highlights: [
      "First push through the reconnected Git pipeline — this src/ bump is deliberately inside the configured build watch paths so Workers Builds fires on it; the sidebar footer and /api/health now report 2.12.2, the visible proof that push → build → deploy works end-to-end",
    ],
  },
  {
    version: "2.12.1",
    date: "2026-12-29",
    codename: "Reconnect",
    highlights: [
      "Cloudflare deploy fix — wrangler.jsonc worker name synced to the dashboard project (velurex); the old mismatch (velurex-hms vs velurex) made every Workers-Builds deploy run against the wrong Worker and kept the settings page in a permanent 'update wrangler.jsonc' warning state",
      "DEPLOYMENT.md gains a 'project disconnected from Git account' runbook: the exact reconnect path for the blue banner (Settings → Build → Manage → re-authorize GitHub → Devloper2003/VELUREX + main), the GitHub-side Cloudflare app repository-access check, and a retry-build verification step",
    ],
  },
  {
    version: "2.12.0",
    date: "2026-10-11",
    codename: "Social Command",
    highlights: [
      "Fixed: the WhatsApp connection that never connected — the Test connection button hit a non-existent endpoint (404) and no code path ever flipped a saved config to connected; a real Graph-API verify endpoint now goes live (or explains exactly why not, in Meta's own words), guest replies land in a new inbox with one-click reply, and delivery failures surface their actionable reason instead of a bare 'failed'",
      "Meta (Facebook/Instagram) complete integration: per-tenant Page connection with encrypted token + webhook signature checks; lead-ads responses become a built-in CRM (new → contacted → converted → lost); Facebook/Instagram DMs arrive in an inbox and are answered from the dashboard; ad campaigns sync live from the Marketing API with spend/impressions/clicks/leads and one-click Start/Pause",
      "Software-owner console: new Growth & Messaging group — WhatsApp Broadcast (message every hotel owner from the platform number with delivery history) and Meta Ads & Leads (platform campaign management + cross-tenant lead overview)",
      "Opening logo animation — a once-per-session VELUREX splash (petals bloom, letters rise, brass underline sweeps; reduced-motion aware) — plus all-device responsive polish (no horizontal overflow, wrapping tables, scrollable tab rails)",
      "Cloudflare auto-deploy: wrangler.jsonc now carries the Workers Builds build command + watch paths, and DEPLOYMENT.md documents connecting GitHub with a push-doesn't-deploy troubleshooting table",
    ],
  },
  {
    version: "2.10.1",
    date: "2026-10-10",
    codename: "Fast Pass",
    highlights: [
      "Fixed: Razorpay checkout demanded the guest's mobile number on every payment (\"Contact details — enter mobile number to continue\") and the field could not be typed into. Two causes, both fixed: the checkout was opened without any guest details, and the app's own payment dialog kept a focus trap alive that stole every keystroke from Razorpay's window",
      "Guest details now ride along automatically — the checkout API resolves the stay's guest (folio payments), the linked reservation's guest (room-service POS orders) or the order's guest name (walk-ins) and prefills name, email and a normalized mobile number into Razorpay, so regular guests skip the contact step entirely",
      "The payment dialog now steps out of the way while the gateway window is open (and returns on dismiss or verification failure), so every field inside Razorpay — mobile number, UPI, card — is freely typeable; a crashed gateway constructor is caught with a clear message instead of a silent hang",
    ],
  },
  {
    version: "2.10.0",
    date: "2026-10-10",
    codename: "Clean Slate",
    highlights: [
      "Fixed: online payments could never open their window — \"Could not load the payment window\" on every Razorpay charge. The app's Content-Security-Policy blocked Razorpay's checkout script, its payment-modal iframe and its API endpoints; the policy now allows exactly the Razorpay origins needed (checkout script, api.razorpay.com/checkout.razorpay.com frames, telemetry, badge images) while everything else stays blocked",
      "Delete for reservations — hotel admins now get a delete (trash) icon on completed reservation rows (checked-out / cancelled / no-show) next to Invoice, with a red confirm dialog that spells out exactly what is removed. The server enforces the same rules: admin-only, terminal stays only, folio charges and payments removed in one transaction, POS orders and WhatsApp history kept and merely detached; every deletion is audit-logged",
      "Checkout script loader hardened — loaded exactly once (no duplicate script tags on parallel opens), one automatic retry on a transient network blip, and if it still fails the message now explains the actual remedies (internet, ad-blocker, app version) and reassures that the order is safe and no money moved",
    ],
  },
  {
    version: "2.9.3",
    date: "2026-10-08",
    codename: "Steady Hand",
    highlights: [
      "Fixed: gateway Test connection failing with \"Razorpay responded with HTTP 429\" — Razorpay rate-limits keys that get too many requests in a short window (e.g. repeated test clicks); the server now transparently retries a 429 with capped backoff (honouring Retry-After) before giving up, and the failure message explains exactly what to do — wait a minute and test again, the saved keys are not the problem",
      "Test-connection button now cools down for 20s after every attempt (Retry in Ns countdown) so rapid clicks can no longer trip the gateway's rate limiter",
      "Razorpay order creation and hosted payment-link creation got the same 429 retry + a clear \"Razorpay is busy (rate limit) — wait about a minute\" message instead of a bare HTTP error",
    ],
  },
  {
    version: "2.9.2",
    date: "2026-10-08",
    codename: "Plug Proof",
    highlights: [
      "Fixed: \"Test connection\" on a linked gateway returned \"Request failed (404)\" — the dedicated test endpoint was missing from the v2.9.0 release even though the button shipped; POST /api/settings/payment-gateways/[id]/test-connection now exists and performs the real authenticated round-trip (Razorpay orders API / Stripe balance API) from the server",
      "The result now surfaces precisely: Razorpay/Stripe credential rejections (401), other HTTP errors and network failures each get their own actionable message — inline on the gateway card and as a toast — so a tenant always knows whether the keys, the mode or the network is at fault",
      "Every test attempt is audited (GATEWAY_TEST_OK / GATEWAY_TEST_FAILED) with the provider, mode and outcome",
    ],
  },
  {
    version: "2.9.1",
    date: "2026-10-08",
    codename: "Settle Sure",
    highlights: [
      "Fixed: production 500 on every payment (POS settle cash/UPI/card, folio payments, booking payments) — the v2.9.0 gateway columns were missing on the production database; the additive migration has been applied and payments work again",
      "Payment routes hardened — every money-path API (POS settle, post-to-folio, folio charges, gateway checkout/verify, booking payment-intent, group payments) now returns precise, actionable JSON errors instead of an opaque \"Request failed (500)\", including a dedicated \"schema out of sync\" message if a deployment ever runs ahead of its database again",
      "Settle dialog double-pay guard — payment buttons disable with a Paying… spinner while the charge is in flight, so a double-click can never fire two payments",
    ],
  },
  {
    version: "2.9.0",
    date: "2026-10-07",
    codename: "Own Rails",
    highlights: [
      "Tenants can now link THEIR OWN payment gateway (Razorpay, Stripe, Cashfree, PayU, Paytm, PhonePe + manual UPI/bank methods) from Settings → Payments — guest payments are charged through the tenant's account and settle into the tenant's bank",
      "Real gateway collection: POS settle, folio payments and the public booking widget create orders at the tenant's gateway with encrypted-at-rest keys (AES-256-GCM), open Razorpay's hosted checkout and verify signatures server-side before applying",
      "Hosted payment links + per-gateway webhook endpoint (signature-verified) so payments taken on Razorpay pages/mark links auto-settle the folio; sandbox simulation keeps the whole flow demoable without live keys",
    ],
  },
  {
    version: "2.8.1",
    date: "2026-10-07",
    codename: "Crisp Sheets",
    highlights: [
      "Print pipeline rebuilt — every print button (folio invoice, reservation invoice, POS guest bill, KOT, Z-report, platform invoice) now prints a pixel-perfect standalone sheet through a hidden iframe: no app chrome, no dark theme, no dialog clipping, no stray blank pages",
      "Thermal-ready KOT & Z-report print documents added, mirroring the on-screen receipts 1:1 including CGST @ 2.5% / SGST @ 2.5% labels",
      "Platform-owner SaaS invoices gained a matching print document with payments and GST breakdown",
    ],
  },
  {
    version: "2.8.0",
    date: "2026-10-06",
    codename: "Official POS GST",
    highlights: [
      "Official GST marking in the POS — the cart, KOT receipts and order details now break every bill down exactly like the folio tax invoice: gross amount → discount → taxable value → CGST @ 2.5% → SGST @ 2.5% → grand total",
      "Guest Bill — a proper restaurant tax invoice on every order (the receipt-icon button): property masthead with GSTIN, Place of Supply, item table, CGST/SGST rate breakup, amount in words, payment status, declaration and authorised signatory — print or one-click HTML download",
      "Order-level discounts — % or flat ₹, applied before GST (CGST §15): tax is charged on the discounted taxable value, with the same math enforced server-side and previewed live in the cart",
      "Day Sales Summary (Z-report) — today's orders with gross, discounts, taxable value, CGST/SGST collected, net sales, collections by payment method and an unpaid-orders flag, ready to print",
      "Reorder — pull any of today's orders back into the cart in one tap (sold-out items are skipped and reported)",
      "Menu composer flattened to the 5% slab with a CGST 2.5% + SGST 2.5% hint, and the property's state now feeds the bill's Place of Supply",
    ],
  },
  {
    version: "2.7.0",
    date: "2026-10-06",
    codename: "Flat Five & Instant Payroll",
    highlights: [
      "Flat 5% GST — every guest-facing charge (room, F&B, bar, laundry, misc, no-show) now bills at a single 5% slab: CGST 2.5% + SGST 2.5% on invoices, folio bills, group bills and POS orders alike, with taxable value, tax amount and grand total recalculated to match",
      "Instant payroll sync — adding a staff member now creates their current-month payroll draft immediately (with designation, department, salary and join date captured right in the Add-Staff dialog), so the payroll register always shows the full team the moment you open it",
      "Salary edits flow through — changing a staff member's salary in the directory refreshes their payroll draft (net pay recomputed, manual allowances/bonus/advance preserved) without needing a regenerate",
      "Menu GST default flattened to 5% for new dishes and existing demo data; admins can still override per dish",
    ],
  },
  {
    version: "2.6.0",
    date: "2026-10-06",
    codename: "Golden Ticket",
    highlights: [
      "Invoice & details on every reservation — each row in the Reservations desk now carries an actions menu; “Invoice & Details” opens the full white-labeled GST tax invoice for any booking (open or checked-out) with in-app view, print and one-click HTML download",
      "One shared invoice format — a new shared invoice document (InvoiceDoc + invoice-format) now powers folio bills, group bills and reservation invoices alike, so every surface renders the identical white-labeled GST format: numbered line items, CGST/SGST summary, amount in words, declaration and authorised signatory",
      "Refined kitchen tickets — the KOT receipt is redesigned around one shared component used by both the “order sent” dialog and the order detail sheet: property masthead with a brass rule, giant order number, where/when strip, a brass quantity column with hanging cooking notes and a subtotal · GST · total footer",
      "Richer KOT WhatsApp broadcasts — ticket images gain a brass underline rule, an “ITEMS · N” counter, brass quantity figures and an itemised Subtotal / GST / TOTAL block; text broadcasts now carry the same subtotal + GST breakdown",
    ],
  },
  {
    version: "2.5.0",
    date: "2026-10-05",
    codename: "White Label",
    highlights: [
      "Openable orders — tap any order in the POS (order number or the eye button) to see full details: every item with its live kitchen status, notes, bill breakdown and payment info",
      "KOT updates from the POS terminal — the separate KOT Display tab is gone; item statuses (pending → preparing → ready → served) are now driven from the order detail sheet, plus All-ready / Mark-served / Print-KOT actions",
      "Order rows now show a live kitchen progress chip (2/3 ready) so the queue reads at a glance",
      "White-labeled KOT — kitchen tickets print and WhatsApp under the hotel's own name; the platform signature was removed from ticket prints and broadcasts",
      "White-labeled GST tax invoice — richer format with numbered line items (Qty, Rate, Taxable, GST%), CGST/SGST split summary, Place of Supply, amount in words, declaration and an Authorised Signatory block, in-app, in print and in the download",
      "Payment Gateways — new platform-owner console module: assign Razorpay, Cashfree, PayU, Paytm, PhonePe, Stripe, UPI-QR or bank transfer to any business with test/live mode, encrypted secrets and a default gateway",
      "Tenants see their assigned gateway on Settings → Property and can settle orders / record folio payments via it; gateway methods validate server-side against the property's enabled gateways",
    ],
  },
  {
    version: "2.4.0",
    date: "2026-10-05",
    codename: "Kitchen Wire",
    highlights: [
      "KOT Display inside the POS — a new tab shows the live kitchen queue as receipt-style tickets with item-level status chips (tap to advance), All-ready / Served actions, late-ticket highlighting and realtime updates, sharing the exact feed as the Kitchen Display",
      "KOT WhatsApp broadcast — the moment an order is sent to the kitchen, the full ticket (items, notes, total) is WhatsApped to the property owner(s) and a tenant-managed group list",
      "Branded ticket images — KOTs are rendered as a pine-and-brass receipt image (item lines, cooking notes, GST total) with a text caption; plain-text format is a one-click switch and the automatic fallback",
      "KOT broadcast settings — Settings → WhatsApp API gains a step-4 card: on/off switch, image/text format, up to 12 group numbers, live message preview; owner numbers are picked up automatically from admin accounts",
      "POS menu becomes a true terminal — the dish grid now scrolls inside a fixed-height panel (slim brass scrollbar) so Search, categories and the cart stay put; long carts scroll internally while Totals + Send stay on screen",
    ],
  },
  {
    version: "2.3.2",
    date: "2026-10-05",
    codename: "Menu Craft",
    highlights: [
      "Menu management redesigned as a two-pane manager — a course rail with live dish counts replaces the cramped endless-scroll list; jump straight to Starters, Mains, Desserts, Beverages or Bar",
      "Inline dish rename (click any name), ₹-prefixed price editing, clearer live/sold-out states and a live · total · sold-out summary bar",
      "Collapsible “+ New dish” composer with properly labeled fields (name, course, price, GST %, food type, description, photo) — auto-opens on an empty menu and jumps the rail to the course you just added",
      "Fully responsive: course rail becomes scrollable chips on mobile, header/footer stay pinned, nothing overflows",
    ],
  },
  {
    version: "2.3.1",
    date: "2026-10-05",
    codename: "Resilience Patch",
    highlights: [
      "Fixed: production 500s on Channels & OTAs, My Subscription and the owner console when the database has not received the v2.3.0 migration yet — every plan/add-on read now degrades gracefully and self-heals once the migration is applied",
      "Fixed: API errors could return non-JSON bodies (\"Unexpected end of JSON input\") — add-on marketplace and self-service actions now return clear JSON messages instead of crashing",
      "Zero data touched: the fix is read/write resilient on both pre- and post-v2.3.0 schemas; no existing plans, subscriptions, invoices or add-on purchases are modified",
    ],
  },
  {
    version: "2.3.0",
    date: "2026-10-05",
    codename: "Pricing Studio",
    highlights: [
      "Four-tier subscription model — Starter ₹1,999 · Basic ₹4,999 · Pro ₹9,999 · Enterprise ₹19,999 with a full feature comparison table",
      "Add-ons marketplace — 15 owner-managed add-ons (feature unlocks, capacity packs, services) with highlight badges like Best Seller & Revenue Booster",
      "Owner console: Add-ons Catalog view — create/edit/deactivate add-ons, set what they grant, pricing, plan availability and badges; changes apply live to every subscriber",
      "Plan editor upgraded — tagline, marketing badge and the full feature matrix now editable from Subscriptions → Manage plans",
      "Fixed: tenant self-service actions (upgrade / downgrade / buy add-on / pay now) returned 405 and never worked — now fully functional with prorated invoices",
      "Fixed: add-on purchases and entitlement caps now apply instantly (rooms 10 → 20 after one pack in QA)",
    ],
  },
  {
    version: "2.2.0",
    date: "2026-10-04",
    codename: "WhatsApp Studio",
    highlights: [
      "Template Studio — customize the copy of all three lifecycle messages with {guest}/{hotel}/{confirmation}… placeholders, live preview and one-click reset",
      "Automation switches — pause/resume automatic sending per template (booking confirmation, pre-arrival at night audit, post-stay); manual bulk sends always available",
      "Custom copy is honoured everywhere: online bookings, night-audit campaigns, manual bulk triggers and reservation-linked sends",
      "Message log search (phone / text / confirmation) and a direct 'Manage connection' link into Settings → WhatsApp API",
    ],
  },
  {
    version: "2.1.0",
    date: "2026-10-04",
    codename: "Always Live",
    highlights: [
      "In-app realtime via Server-Sent Events — fixes the stuck 'Polling' status; dashboards now connect 'Live' on every host, including the live deployment",
      "Guaranteed polling floor: if push is ever unavailable, notifications and the sync marker still refresh every 45s",
    ],
  },
  {
    version: "2.0.1",
    date: "2026-10-04",
    codename: "Polish Patch",
    highlights: [
      "Tenant sidebar & platform-console footers: version is now plain, non-interactive text — no highlight pill, no click target",
    ],
  },
  {
    version: "2.0.0",
    date: "2026-10-04",
    codename: "Growth Release",
    highlights: [
      "Staff Management — attendance register (punch in/out, per-day marking) and full payroll (generate drafts, review, mark paid)",
      "Menu photo uploads — compress, attach and manage food photos across POS ordering & manage panels",
      "Advanced Booking Engine — storefront policies, room photo galleries, paid add-ons (upsells) with correct tax math, minimum-nights guard",
      "Per-tenant hosted storefronts — every property gets a shareable /book?property=<id> page",
      "Growth & Revenue suite — ADR/RevPAR/ARPU analytics, 7-day demand forecast, funnel, channel mix and Marketing Studio campaigns with ROI tracking",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-10-03",
    codename: "Distribution Release",
    highlights: [
      "OTA connect with three link methods — API keys, OAuth 2.0 and iCal sync (3-step wizard)",
      "Credentials encrypted at rest (AES-256-GCM), inbound webhooks, outbound iCal feeds and a full sync-log audit trail",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-09-29",
    codename: "First Light",
    highlights: [
      "Full hotel operations suite — PMS, reservations, folio & billing, housekeeping, POS, night audit",
      "SaaS platform layer — plans, subscriptions, GST invoicing, coupons, support tickets, announcements",
      "Security hardening — TOTP 2FA, rate limits, CSRF guard, JWT sessions, AES-256-GCM secrets at rest",
    ],
  },
];
