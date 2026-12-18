# Barzman Digital Platform: rules for every change

Monorepo: `server/` (Fastify + PostgreSQL API), `web/` (React + Vite website and `/admin` back office), `mobile/` (Expo customer app), `driver/` (Expo driver app: run, stops, GPS, day close), `shared/` (EN/AR copy, money and date helpers).
Design system: **read `design-system/consumer/MASTER.md` before touching any UI.** Operations design system (planner, van sales) is not written yet; do not invent one.

## Checks before you finish
- `npm test` (resets the local database) and `npm run typecheck` from the repo root.
- Mobile and driver apps: `cd mobile && npx tsc --noEmit` (same in `driver/`); bundle check `EXPO_OFFLINE=1 npx expo export --platform ios`.
- Repo uses SHA-256 git objects; a fresh local repo must be `git init --object-format=sha256`.

## UI rules (both platforms)
1. **Arabic (RTL) and English (LTR) parity.** Every string goes through `shared/i18n.ts` in both languages.
   - Web CSS: logical properties only: `margin-inline-start/end`, `padding-inline-*`, `inset-inline-*`, `text-align: start/end`, `border-inline-*`. Never `margin-left/right`, `padding-left/right`, `left/right` or `text-align: left/right` (maps and charts excepted). If Tailwind is adopted later the same rule means `ms-* me-* ps-* pe-* start-* end-*`, never `ml-* mr-* pl-* pr-* left-* right-*`.
   - App: use the `Row` component (flips in Arabic) and `marginStart/End`, `paddingStart/End`, `start/end`; never `marginLeft/Right`, `paddingLeft/Right`, `left/right`.
2. **Tokens only.** Colours, radii and fonts from MASTER.md (web `:root` variables in `web/src/styles.css`, app `colors` in `mobile/src/core.tsx`). No new hex values in components. No gradients, no purple/indigo, no drop shadows: 1px `#E2E8F0` borders.
3. **Numbers are `tabular-nums`.** Money only through `omr()`: `OMR 1.000`, three decimals.
4. **Oman VAT and e-invoicing.** Prices are VAT-inclusive at 5%. Every receipt/invoice view shows the VAT included in the goods amount, lists the bottle deposit separately as not subject to VAT, and carries an e-invoice QR placeholder until the real QR is issued. Do not invent tax registration numbers.
5. **Three separate customer ledgers.** Wallet balance (OMR), bottle deposit held (OMR liability) and empties held (18.9L count) are separate in the database, the API and every screen. Never add them together or show them on one line.
6. **Dual status on operational records.** Orders, trips, settlements and sync jobs show two independent pills: operational status (Placed, Confirmed, Loaded, Out for delivery, Delivered, Settled, Cancelled, Failed) and NetSuite posting status (Pending, Posted, Retrying, Failed). There is no NetSuite integration yet: show **"NetSuite: Pending" marked as a placeholder**, never a fake "Posted".
7. **Field guardrails.** Failed, partial, rescheduled or cancelled deliveries require a reason code from a fixed list (no free text alone). Proof of delivery has explicit states (none, photo, signature). Driver day-close uses **blind cash entry**: never show the expected cash total to the driver.
8. **No slop.** No generic SaaS hero cards, stock people, lorem ipsum or fake stats. Use real Omani places (Al Khuwair, Qurum, Al Ghubra, Bausher, Al Maabilah, Al Mawaleh, Seeb, Ruwi, Barka, Sohar), Barzman's real SKUs (customer-facing names "5 Gallon (18.9L)" and "5 Gallon (18.9L) Disposable"; 12L, 1.5L x 6, 1.0L x 12, 500ml x 24, 250ml x 30) and van codes like `VAN-01`. Images: Barzman's own photos only.
9. Accessibility: touch targets ≥ 44px (48px for primary app actions), text contrast ≥ 4.5:1, real buttons/links, labels on inputs.

## Domain rules (server)
- Money in integer baisa (1 OMR = 1000). Never floats for money.
- Returnable bottles swap against empties held; new bottles carry a refundable deposit; short empties at the door add deposit. Deposit never touches the wallet.
- Delivery: any day in the booking window, in one of the active slots (`slot_templates`). A slot is bookable only if the planner (`server/src/planner.ts`) can add the stop to a van on duty without making any stop late, exceeding the van's EF load or the driver's max day. Never bypass it except for subscription runs (`force`), which the planning board flags.
- Travel time comes from the road matrix in `server/src/roadmatrix.ts` (Mapbox, refresh if anchors change); never reintroduce a straight-line-only estimate for planning. Service area is Barka to Muscat; Sohar is inactive.
- Territories: every area belongs to one territory (`territories`, editable in Settings). A van serves one territory per day (pinned in Roster, or Auto = territory of its first stop) and never takes a stop from another; a territory uses a free van only when its own vans are full. Booking, replan and manual moves all enforce this.
- Delivery fee: below `freeDeliveryFromBaisa` (OMR 10.000) of paid goods the order pays `deliveryFeeBaisa` (OMR 1.000, VAT-inclusive, shown on its own line and inside the VAT line); deposit never counts toward the threshold. Promotions add free units as zero-price lines; bundles ship as `bundle_qty` units of `bundle_of`. Stock, EF, load sheets and empties always use physical units (`order_items.stock_product_id/stock_qty`).
- EF = base units per pallet (165) / product units per pallet. Truck capacity = pallets x 165.
- Stock: available = on hand − reserved (open orders not yet loaded). Never let an order book more than available. Stock movements always carry a reason code.
- An address's area comes from its map pin (nearest area within 15 km); the warehouse is the nearest active one.
- Driver GPS (`/api/driver/ping`) is the only source of live van position; tracking older than 15 min falls back to the simulated view, labelled. Driver day close stays blind: never return the expected cash to the driver API.
- Demo-only shortcuts (OTP 1234, test cards, simulated van position) stay clearly labelled.
