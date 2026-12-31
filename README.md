# Barzman water delivery: demo build

Working demo of the Barzman customer website, the iOS/Android customer app and a simple back office, all on one backend.
Built for the presentation to Barzman management. **Dummy data and test payments only. NetSuite integration is out of scope for this stage.**

| Part | Folder | Stack |
|---|---|---|
| API + database | `server/` | TypeScript, Fastify, PostgreSQL |
| Website + back office (`/admin`) | `web/` | React, Vite, TypeScript |
| Customer app (iOS + Android) | `mobile/` | Expo SDK 58, React Native, TypeScript |
| Copy (EN/AR) and formatting shared by web and app | `shared/` | TypeScript |

## Design rules

Read `CLAUDE.md` (rules for every change) and `design-system/consumer/MASTER.md` (colour, type, components) before building UI.

## What the demo covers

- **Catalogue**: 5 Gallon (18.9L), 5 Gallon (18.9L) Disposable, 12L, 1.5L ×6, 1.0L ×12, 500ml ×24, 250ml ×30, plus a 5 Gallon (18.9L) 10-pack bundle (OMR 10.000). Every single item is OMR 1.000 (demo).
- **Delivery fee and offers**: orders under OMR 10.000 of goods pay OMR 1.000 delivery (VAT included); OMR 10.000 and above ship free. The deposit does not count toward the threshold. Promotions (e.g. buy 10 get 1 free) add the free units automatically; bundles ship as units of their product. All editable in the back office (Offers, Settings).
- **Bottles, deposit and wallet are three separate balances.** Returnable bottles swap against empties the customer holds; bottles that cannot be swapped carry a refundable deposit (demo OMR 1.000 each). Deposit never touches the wallet. If the driver collects fewer empties than expected, the missing deposit is added to the order and collected in cash.
- **Day and slot booking**: any day in the next 7, three slots a day (08–12, 12–16, 16–20, editable in the back office). Each slot shows Open, Few left, Full or Closed from live van capacity and closes by itself when full, or 2 hours before it starts.
- **Capacity planning**: every van runs one route a day from the Rumais warehouse (23.680015, 58.034456) and back. A booking fits a van if every stop on that van is still reached inside its slot (15–20 min service per drop plus travel), the day's load stays within the truck's EF (8 pallets x 165 = 1,320 EF) and the driver's day stays under 10 hours. EF = 165 / units per pallet. Travel time uses real road driving times between 25 anchor points from Barka to Muttrah and Al Amerat (Mapbox Matrix, `server/src/roadmatrix.ts`) x 1.15 for a loaded truck, plus a short local leg from each door to its nearest anchors. Service area: Barka to Muscat (Sohar is not served).
- **Map**: with `MAPBOX_PUBLIC_TOKEN` (a Mapbox `pk.` token) set on the server, maps use Mapbox Streets and each van's run on the planning board follows the real roads (Mapbox Directions). Without it: OpenStreetMap tiles and straight lines.
- **Stock**: on hand per warehouse, reserved by open orders until loaded, available = on hand − reserved. Out-of-stock items cannot be booked on web or app. Loading takes stock out; a failed delivery puts it back. Movements need a reason code.
- **Territories**: areas are grouped into four territories along the coast road (Barka; Seeb and Al Mawaleh; Al Ghubra, Bausher and Al Khuwair; Qurum and Ruwi), editable in Settings. Each van serves one territory per day and never mixes areas: pin a van to a territory in the roster, or leave it on Auto and it takes the territory of its first booking. A territory only uses a free van when its own vans are full; if none is left, its slot shows Full.
- **Back office**: Planning (map of every van's day, auto re-plan, move stops between vans, freeze and print the load sheet, demo button for sample orders), Stock (units per pallet and EF per SKU, movements), Driver roster (per van and slot on/off, pallets per truck), Customers (customer master with code, type, status, payment terms, credit limit; NetSuite ID placeholder), Settings (warehouse pin, slots, planning rules).
- **Ordering**: cart, quote (water + deposit), pay by wallet, test card or cash on delivery.
- **Subscriptions**: product, bottles per delivery, weekly / every 2 weeks / monthly, any weekday and slot. The first delivery is booked immediately; the back office generates the following ones. Pause, resume, cancel.
- **Order tracking**: placed → confirmed → loaded on van → out for delivery → delivered, with driver and van. While the van is on route, the driver app's GPS drives a live map (van and your door), the number of stops before yours and the ETA (road travel time plus service time of the stops ahead). Without a fresh GPS position (15 min) it falls back to a simulated route line, labelled as demo.
- **Driver app** (`driver/`, separate Expo app): van code + PIN login showing van and territory; load check against the frozen load sheet (differences flagged to dispatch); start route; route list with road map and a Navigate button (Apple Maps / Google Maps); stop screen with delivered, partial (delivered quantity per line) or failed, a reason code from a fixed list, empties collected, proof of delivery (photo or signature) and cash collected; day close with blind cash (the driver never sees the expected total; the back office sees the variance). While on route the phone sends GPS every ~15 s, which moves the live van on the planning map and the customer's tracking.
- **Help**: a floating Help button on every screen of the app and website opens the help chat bot (EN/AR).
- **Address book with map pin**: customers save several addresses (Home, Office or a custom name). Each one is pinned on a map from live GPS ("Use my current location"); the pin can be dragged or moved by tapping. The pin picks the delivery area and route automatically and refuses pins outside the delivery areas. Pick or add an address right inside checkout and subscription. Website: OpenStreetMap + Leaflet, reverse geocoding by Nominatim (free, fine for demo traffic; move to a paid tile/geocoding plan for production). App: native Apple Maps / Google Maps through Expo Go, GPS through expo-location. Back office shows an "Open in Maps" link for the driver.
- **Wallet**: test-card top-ups and a ledger. **Bottle history**: every swap and deposit change.
- **Back office** (`/admin`): KPIs, order queue with filters, move orders through the statuses, record empties collected, cancel with refund, mark failed, customer list, generate subscription orders.
- **Arabic and English** everywhere, right-to-left layout in Arabic. Fonts: Space Grotesk + Inter (Latin), IBM Plex Sans Arabic (Arabic).
- **No WhatsApp channel** in this stage.

### Demo logins

| What | Value |
|---|---|
| Customer | any Omani mobile number, code **1234**; or "Use demo account" (Ahmed: 6 bottles, OMR 6.000 deposit, OMR 5.000 wallet, Al Khuwair) |
| Back office | `/admin`, password `barzman-demo` (set `ADMIN_PASSWORD` in production) |
| Driver app | van code `VAN-01` … `VAN-06`, PIN **1234** (demo) |
| Test card | `4242 4242 4242 4242` approves, `4000 0000 0000 0002` declines |

## Run it locally

Needs Node 22 and PostgreSQL 14+.

```bash
createdb barzman                       # or use any Postgres URL
export DATABASE_URL=postgres://user:pass@localhost:5432/barzman
npm run setup                          # installs server, web and mobile
npm run build                          # builds the website into web/dist
npm start                              # API + website + back office on http://localhost:3000
```

The server creates the tables and demo data on first start. `npm run db:reset` wipes and re-seeds.

For live-reload development run `npm run dev:api` and `npm run dev:web` (Vite on :5173, proxies `/api`).

### The phone app (Expo Go, no store release)

1. Install **Expo Go** on the iPhone / Android phone.
2. Point the app at the API: the laptop's LAN address, or the hosted demo.
   ```bash
   cd mobile
   EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
   ```
3. Scan the QR code (Camera app on iPhone, Expo Go on Android). Phone and laptop must be on the same Wi-Fi, or use `npx expo start --tunnel`.

### The driver app

Same steps from the `driver/` folder (it is its own Expo app):

```bash
cd driver
npm install
EXPO_PUBLIC_API_URL=https://barzman-demo.onrender.com npx expo start
```

Demo run: in the back office open **Planning**, pick a day, press "Demo: add 12 sample orders", then **Freeze**. On the phone sign in with the van shown on the board (e.g. `VAN-02`, PIN 1234), pick the same day, do the load check, **Start route** and allow location. The van now moves on the planning map, and a customer of that van sees it live under their order. GPS is sent while the app is open (background tracking needs a store build and is the next step).

### Send the Android app to someone (APK, no Play Store)

From the laptop, once (Expo account `jithin_scorp`):

```powershell
cd Barzman\mobile
npm ci
npx eas-cli@latest login
npx eas-cli@latest init          # first time only: links the app to an EAS project
npx eas-cli@latest build -p android --profile preview
```

The build runs on Expo's servers (about 10 to 20 minutes) and ends with a link to the `.apk`. Send that link; on the Android phone open it, download, allow "Install unknown apps" for the browser, install. The `preview` profile points the app at the hosted demo. The driver app builds the same way from `driver\`.

Without a Google Maps API key in `app.json`, Android builds show a simple tile map (tap to move the pin) instead of Google Maps. Add `android.config.googleMaps.apiKey` to get the full native map.

For a TestFlight / installable Android build, release builds of both apps use the server address in `shared/server.ts` (one line; change it and rebuild), then run `npx eas-cli@latest build --profile preview` (Android APK) or `--profile testflight` (iOS, needs an Apple Developer account).

## Hosting (cheap)

One Docker container serves API + website + back office, plus one PostgreSQL. `render.yaml` is a ready Render blueprint (free web service + free Postgres is enough for the presentation; move to a paid plan or an Oman/GCC host before real customers). Any host that runs Docker and Postgres works the same way: set `DATABASE_URL` (and `DATABASE_SSL=true` if the provider requires it) and `ADMIN_PASSWORD`.

## Tests

```bash
npm test         # business-rule unit tests + full API journey against Postgres (resets the database)
npm run typecheck
```

## Deliberate demo shortcuts (to replace before go-live)

- OTP is fixed at 1234; no SMS provider.
- Card payments are simulated (Luhn check + decline card). A real gateway (e.g. a local acquirer) replaces `testCharge` in `server/src/logic.ts`.
- Driver GPS is sent only while the driver app is open (no background location in Expo Go). Without a fresh position, tracking falls back to a simulated van, labelled as demo.
- Driver PIN is 1234 for every van; no offline mode, van selling or printing in the driver app yet.
- No NetSuite sync. Orders, customers, deposits and wallet are designed to map to sales orders, customers and deposit/prepayment accounts later.
- Back office has one shared password and no user roles.
- Area matching uses the nearest area centre within 15 km, not drawn route polygons.
- A standalone Android build (outside Expo Go) needs a Google Maps API key in `app.json`.
- The mobile app uses a small built-in navigator instead of Expo Router, to keep the demo dependency-light.

## Second address (Netlify)
`netlify.toml` serves the website from Netlify and proxies `/api/*` to the Render server from Netlify's side, so browsers and phones never connect to onrender.com directly. To point the apps at it, set `DEMO_SERVER_URL` in `shared/server.ts` to the Netlify address and rebuild the APKs.
