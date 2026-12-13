# DarziHunar | UAT engineering handoff

13 December 2026 · DarziHunar/DarziHunar---tailoring-project · uat · 9c6372e3d4f5bbddf75a4d26595178f190636fc8

**Status — Local implementation for review.** No remote writes, pull requests, pushes, provider changes or changes to an existing database. This is a substantial incremental release candidate with open production checks. The ZIP contains a patch, this guide, the exact list of changed paths and an offline browser preview. It depends on your existing checkout.

## Apply on your laptop

Extract the ZIP to ~/Downloads/DarziHunar-UAT. Run the following in your existing repository using a clean working tree. The example uses macOS or Linux and Node.js 26. Resolve any mismatch or local edits before applying. The second apply command changes your working files. Neither command commits or pushes.

```sh
git status --short
git switch uat
git rev-parse HEAD
PATCH="$HOME/Downloads/DarziHunar-UAT/DarziHunar.patch"
git apply --check --whitespace=nowarn "$PATCH"
git apply --whitespace=nowarn "$PATCH"
git status --short
```

Compare HEAD to the hash above. For a separate local working branch, run `git switch -c review/darzi-marketplace` before applying. Generated Prisma code contains generator whitespace. The whitespace flag leaves those bytes intact. Include the new untracked files, especially the migration, when you review and stage your own commit.

### Start the API

Use your existing private settings. Point DATABASE_URL at a disposable development database with PostGIS for the first run. The compose service uses PostgreSQL 16 with PostGIS 3.4. Verify your local port 5432 and credentials before using it. Back up any database with data before deployment. No reset, seed or schema push is needed.

```sh
node --version
docker compose up -d
npm ci
npx prisma validate
npx prisma generate
npx prisma migrate status
npx prisma migrate deploy
npm run build
npm run lint
npm test
PORT=5000 npm run start:dev
```

A pending migration can make the status command return nonzero before deployment. Resolve drift or failures before deploying. Use matching AWS_REGION, AWS_S3_BUCKET, DATABASE_URL, JWT_SECRET and optionally JWT_EXPIRES_IN. Use your existing AWS credential provider or role. Preserve GROQ_API_KEY and any GROQ_MODEL override. Set only test payment credentials during UAT.

### Start mobile in a second terminal

Set EXPO_PUBLIC_API_URL to an API address reachable from the device, including the actual port. For example, use http://10.0.2.2:5000 on a local Android emulator if cleartext is allowed. Use HTTPS on physical devices. The original mobile start:dev script assumes port 3000 and a Mac network interface. The server defaults to 5000. The following commands avoid that override.

```sh
cd mobile
npm ci
npx tsc --noEmit
npx expo lint
npx expo export --platform android --platform ios
npx expo run:android
```

On a Mac with Xcode, use `npx expo run:ios` instead for iOS. For subsequent sessions with a rebuilt development client, run `npx expo start --dev-client --clear`. Rebuild the native client after adding sharing and file system support. Use a compatible native runtime before distributing any OTA update. Expo Go cannot exercise the full native stack. Preserve EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN and configure the native Mapbox build as in your existing project.

### Reproduce the isolated HTTP suite

Run from the root after building the API, with local port 55324 free. The fixture creates a temporary in-memory PGlite database with the PostGIS extension. The isolated package prefix avoids a different PGlite dependency bundled by Prisma. It uses synthetic customers, randomly generated test signing material and synthetic provider events. External push delivery and payment calls are disabled in this fixture.

```sh
export DH_TEST_TOOLS="$(mktemp -d)"
npm install --prefix "$DH_TEST_TOOLS" --ignore-scripts @electric-sql/pglite@0.6.3 @electric-sql/pglite-postgis@0.3.3 @electric-sql/pglite-socket@0.3.3
node test/marketplace.cjs
```

## Audit and sequence

I inventoried the recursive UAT tree, reviewed the live source and configuration, and checked the integration points and migrations before changing the application. I worked from the branch source rather than the archived ZIPs. Historical SQL backups, credentials and unrelated documents were excluded. I verified each modified source file's original Git blob against UAT. This was a workflow-focused engineering review, not a comprehensive production certification or an inspection of live cloud settings.

1. Map the role flows, inspect the measurement API, preserve quotes and confirm where payment amounts originate.
2. Implement the offline renderer and connect it to the existing profile editor and checkout.
3. Add transaction controls, cancellation, payments, notifications, discounts and review actions.
4. Integrate role screens, support, portfolios, invoice export and catalogue controls.
5. Run builds and isolated regressions, then apply the patch against a fresh copy of the baseline files.

| Area | Audit finding and delivered work | Remaining scope |
| --- | --- | --- |
| Structure | NestJS 12, Prisma 7, PostgreSQL/PostGIS, Expo 58, React Native 0.88, Expo Router and existing React Native styles retained. The root navigator already manages its own stack. It now remounts on identity or role change. | Routing remains largely state-based. Legacy sample and starter components still exist. No wholesale redesign of the splash, onboarding, login, favorites or every settings page. |
| Customer | Home studio entry, shared palette, live tailor search, verified nearby results, direct selection from a tailor, portfolio, reviews, saved measurements, cart, quote discounts, status history, receipt, delivery confirmation and help. | Cart lives on one order screen for one tailor and one audience. Leaving the screen clears it. Existing external fashion imagery needs availability and rights review. |
| Tailor | Existing registration, shop, location and availability remain. Added portfolio upload and removal, image access, order mannequin, reasoned rejection and cancellation, completed sales and feedback. | Completed sales reflect successful completed orders. No settlement ledger, per-service pricing engine or booking calendar. Customers receive a single quote. |
| Admin | Existing user, verification, order, measurement and review management remain. Added offers, category availability, announcements, support replies, refund state and on-demand reconciliation. | One support request and one reply per order. Categories toggle existing garment families. No arbitrary catalogue authoring or advanced report exports. |
| Auth | Cognito Hosted UI with Google, PKCE, an ID token verified by aws-jwt-verify and an API JWT. Native callback normalized, domain validated, token endpoint response preview removed. Auth guard compares current database role to JWT role. | Console settings, SHA fingerprints, deployed build and live callback are inaccessible here. Existing email/password entry points retained. |
| Storage | Existing S3 upload tickets reused. Short-lived signed portfolio reads and owner or assigned tailor access to reference images added. Upload filenames constrained. | S3 integration, object contents, bucket policy, server-side size controls and cleanup of abandoned uploads need staging validation. Portfolio metadata can exist before the PUT finishes. |
| Repository hygiene | The public branch tree includes historical archives and an SQL backup filename. I did not inspect or redistribute their contents. | Review whether these files belong in the public repository and follow your data handling process. No history was modified. |

## How to evaluate the mannequin

Open DarziHunar-Studio.html locally in a modern browser. It embeds the same model and drawing functions as mobile. Use the example inputs or change the dimensions and garment. It works without cloud services. In the app, open Home → View in 360° → create or edit a measurement profile → Preview proportions. You can also preview current entries before adding a garment to the cart. The tailor sees only the measurements included with the order item. Optional body fields outside the garment snapshot can therefore produce different estimates in the tailor view.

- Profile data stays in MeasurementProfile.measurements, normalized to cm. One inch is 2.54 cm. Garment-specific fields stay separate from optional body dimensions. Profile ownership is checked on read, edit and order linkage. Order items keep their snapshot when a profile changes.
- Model version 1 uses vertical rings in three dimensions. An ellipse perimeter approximation converts bust or chest, waist and hip circumferences to widths and depths. Shoulder width sets the upper span. Inseam positions the pelvis. Height, arm length, bicep, wrist, thigh, neck and ankle measurements affect limb and torso geometry. Missing values use height-based ratios. Inseam takes precedence over leg length and estimated outseam. Measurements outside display bounds are clamped. The height fallback is 170 cm, so entering height matters especially for children.
- The local WebView projects and shades rotated mesh faces on Canvas. Web uses an isolated iframe. Drag horizontally for continuous rotation, vertically for repositioning. Buttons select front, side, back, zoom and reset. Selecting a profile or regenerating rebuilds locally. No remote viewer script, scan, camera input or AR is used for the mannequin. The existing camera feature is for an optional garment reference photo.
- The optional garment layer uses simple outlines for upper garments, dress lengths, sleeves or trousers. It does not reproduce a selected fabric, embroidery, exact cut, physical drape or ease. It is an approximation. Extreme proportions can cause overlaps. No body scan accuracy or fit guarantee is claimed.

## Order policy and money

These are proposed business defaults for review before launch. No price is payable until the assigned tailor submits a quote. Acceptance requires a positive quote. Starting work requires a captured payment.

| Current state | Permitted next steps |
| --- | --- |
| Pending | Customer or admin can cancel. Tailor can reject or quote. Admin can reject via status API. |
| Accepted | Customer, tailor or admin can cancel. Tailor or admin can start paid work. |
| In progress | Tailor or admin can mark ready. Admin alone can cancel. |
| Ready | Customer or admin can confirm completion. Tailor or admin can resume work. |
| Completed, rejected, cancelled | Terminal. Completed orders support a review. Use support for disputes. |

Closing requires a 3–300 character reason. The order records actor, timestamp and reason. The customer history includes cancelled and rejected requests even without a payment. A paid cancellation queues a full refund of the captured, discounted amount. No partial refunds or post-completion returns. Late capture on a cancelled order also queues a refund.

The refund worker polls every 15 seconds when Razorpay keys exist. It leases queued rows, sends a stable X-Refund-Idempotency key and retries ambiguous failures with the same key. Five unsuccessful requests lead to CHECK for reconciliation. PENDING waits for a webhook or admin check. FAILED needs provider investigation. The admin check only reads provider records. A processed refund marks the payment REFUNDED. Do not issue an additional manual refund without reconciling the provider record. Attempt data and notification history are retained, not an immutable accounting journal.

Coupons operate on the entire quoted order. Percentages round down to whole INR. A cap applies and at least INR 1 must remain. Every item must qualify. Limits are reserved at application and released by removal before checkout. Applied discounts remain locked once a payment attempt exists. Cancelled orders with a code continue to count against usage. Review this policy before launch.

The branded PDF uses the recorded payment creation date, customer name, shop, garment quantities, quote, discount, total and current payment status. Multiple garments show bundled pricing because the existing quote is order-level. Taxes and delivery have no distinct stored amounts. No tax or rate is invented. This document needs accounting and local-language font review before use as a statutory invoice. Mobile download stores a copy inside app documents. Use Open or share to export to Files or a viewer. Web downloads the PDF.

## API and schema map

Nest's existing response envelope remains in place. Paths below are relative to the API root.

| Method and path | Change |
| --- | --- |
| POST /measurements, PATCH /measurements/:id | Optional dimensions, cm or in, normalized storage. |
| POST /orders, GET /orders, GET /orders/pending-payment | Optional per-item measurementProfileId, verified tailor requirement, garment checks, expanded status and payment summaries. |
| PATCH /orders/:id/quote, /orders/:id/status, /admin/orders/:id/status | Conditional transitions and reason field for cancellations or rejections. Update older clients before enforcing the reason. |
| PATCH /orders/:id/coupon | Send code. Empty string removes it. Server computes the net quote under row locks. |
| GET and POST /admin/coupons | List or upsert by code. Percent or fixed INR, minimum, cap, date window, active flag, total and per-user limits, category or service filters. |
| GET /admin/categories, PATCH /admin/categories/:key | List or change availability of catalogue garment families. GET /styles filters paused groups. |
| PATCH /orders/:id/support | Customer opens a case and admin replies using message. |
| GET /orders/:id/invoice | Authenticated PDF returned as base64 under data.pdf. |
| POST /payments/razorpay/order, /verify, /webhook under the same prefix | Existing provider order creation, capture verification and raw signature checks retained. Added failed payment notifications, late capture handling and refund events. |
| POST /payments/:id/refund/check | Admin reconciliation by internal payment ID. |
| GET, POST and DELETE /notifications/push | One opt-in Expo push device per user. Existing history and read actions remain. |
| POST /notifications/announcement | Admin announcement body to all inboxes. |
| POST /reviews, GET /reviews/tailor/:tailorId, DELETE /admin/reviews/:id | Existing review logic and moderation wired into the screens. Added tailor notification. |
| GET /tailors/:id/portfolio, GET /users/me/order-items/:id/references | Time-limited image links. Existing portfolio add and remove routes reused. |

Migration 20261213000100_marketplace is additive. It adds Coupon, PushPreference and GarmentCategory, profile modelVersion, order coupon, cancellation and support fields, payment refund state, attempts, scheduling and reference fields, plus a notification delivery flag. Existing migrations are untouched. The Prisma client is regenerated. No generated body assets are stored.

Added pdfkit and @types/pdfkit on the server. Added expo-file-system and expo-sharing with the matching Expo plugin, eslint and eslint-config-expo in mobile development. Both npm lockfiles changed. The standalone HTTP fixture uses separately installed PGlite tools. The existing react-native-webview handles the offline mesh.

## Configuration and release checks

**Google 400** — The Google page indicates a redirect mismatch on the Google-facing request. The precise configured mismatch is unconfirmed. The app uses Cognito federation, so check both redirects separately.

1. In the Google Cloud web OAuth client used by the Cognito Google identity provider, register exactly `https://<your-Cognito-hosted-domain>/oauth2/idpresponse`. Compare the Google error page's actual redirect_uri and client ID to this entry. Check custom versus default domain and trailing slash. Do this separately for development and production.
2. On the public Cognito app client allow `darzihunar://callback`. Enable Google, authorization code grant and openid, email and profile. Map and verify email. Keep Google client secrets in Cognito. For web, register the generated web callback separately.
3. Mobile uses EXPO_PUBLIC_COGNITO_DOMAIN, EXPO_PUBLIC_COGNITO_CLIENT_ID and optionally EXPO_PUBLIC_COGNITO_REDIRECT_URI=darzihunar://callback for native. The API uses COGNITO_USER_POOL_ID and COGNITO_APP_CLIENT_ID. Confirm the client IDs match. Android package com.tailoringproject.mobile and scheme darzihunar are declared. A native Android Google client and its SHA fingerprints are not used in this browser-based flow. Verify signing fingerprints separately if another native Google integration is enabled.
4. Rebuild and try sign-in, cancellation, return from browser, existing account and new customer and tailor flows on actual development and production-equivalent builds. Verify admin login separately. A Google error that stays inside the browser may never return to the app.

**Razorpay** — Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET server-side only. Configure the public HTTPS endpoint /payments/razorpay/webhook for payment.captured, payment.failed, order.paid, refund.created, refund.processed and refund.failed. Use Test Mode first. Confirm provider payment and refund IDs, amounts in paise, duplicate deliveries, timeout recovery and manual reconciliation against the dashboard. Keep an API worker running. Validate simultaneous checkouts on real PostgreSQL 16. Synthetic events do not establish real provider interoperability.

**Push and integrations** — After configuring EAS, FCM and APNs credentials, set EXPO_PUSH_ENABLED=true and EXPO_ACCESS_TOKEN if access control is enabled. Opt in on the Notifications page. Delivery is best effort with generic text, one device and no push receipt retries. The inbox is authoritative. Test logout and account switching on shared phones. Verify S3 permissions and upload limits, Mapbox and geolocation permissions, Groq responses, native sharing, small screens, screen readers and network recovery.

## Verification ledger

| Check | Observed result |
| --- | --- |
| Source and patch | 58 existing files matched GitHub blob IDs. 18 files added. Patch applied to a clean reconstructed source snapshot. Resulting tree matched the tested local tree. |
| Node 26, Nest build, backend lint, Prisma validation and generation | Passed. |
| Vitest | 9 files, 13 tests passed, including 5 new geometry and discount checks. Some original tests are only construction checks. |
| Migrations and HTTP | All 16 migrations ran sequentially in isolated PGlite with experimental PostGIS. 57 HTTP checks passed through Nest, including roles, verification, profiles, inches, nearby search, categories, coupon limits, review moderation, cancellation, notifications, support, PDF generation and signed synthetic payment and refund events. A pg client concurrency deprecation warning appeared. This is not PostgreSQL 16 load testing. |
| Mobile | TypeScript and Expo lint passed. Android and iOS production JavaScript bundles exported. No native executable or store build was produced. |
| Browser | Chromium confirmed front/side/back differences, reset, zoom, pointer rotation and repositioning, waist changes, inch conversion and garment toggle. PDF rendered for visual inspection with synthetic data. |
| Pending | Live Google/Cognito, Razorpay Test Mode, S3, Groq, Mapbox, native camera reference image, Expo push delivery, full device journeys and production deployment. |

Reference links — [Cognito social identity providers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-social-idp.html) · [Expo 58 AuthSession](https://docs.expo.dev/versions/v58.0.0/sdk/auth-session/) · [Expo 58 WebView](https://docs.expo.dev/versions/v58.0.0/sdk/webview/) · [Razorpay refunds](https://razorpay.com/docs/api/refunds/)
