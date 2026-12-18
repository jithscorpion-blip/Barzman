# Barzman consumer design system (website + customer app)

Scope: the public website, customer account, checkout, subscriptions, tracking and the iOS/Android customer app.
The operations system (dispatch planner, back office, van-sales field app) is parked until stage 1 is signed; until then the back office reuses these tokens.

Direction: **clean, tactile Swiss minimalism.** Off-white canvas, white surfaces, one blue, deep navy text, 1px borders. Structure comes from spacing, borders and type, not from shadows or gradients.

## 1. Colour tokens

| Token | Hex | Use |
|---|---|---|
| `canvas` | `#F4F7FA` | Page background |
| `surface` | `#FFFFFF` | Cards, sheets, inputs, header |
| `ink` | `#0B2239` | Headings, body text, primary icons (midnight navy) |
| `ink-muted` | `#4A5D72` | Secondary text, captions (6.8:1 on white) |
| `line` | `#E2E8F0` | Every border and divider, 1px |
| `line-strong` | `#CBD5E1` | Input borders, stepper rings, hover borders |
| `brand` | `#0077C8` | Primary buttons, links on white, selected chips, active tab (4.7:1 on white) |
| `brand-press` | `#00609F` | Pressed / hover state of `brand`; text on `brand-tint` or `canvas` (small `brand` text there is under 4.5:1) |
| `brand-tint` | `#E8F2FA` | Selected backgrounds, info notes, tags |
| `success` | `#1D7A46` / tint `#E7F5EC` | Delivered, paid, area covered |
| `danger` | `#B3261E` / tint `#FBECEB` | Errors, cancelled, failed, remove |
| `warning` | `#8A5A00` / tint `#FFF4DB` | Placeholder states (NetSuite pending), low balance |

Rules
- Back-office planning map series (one colour per van, reused in order): `brand`, `ink`, `success`, `warning`, `brand-press`, `ink-muted`. Unassigned stops: dashed `danger`.
- One accent only: `brand`. No purple, indigo or teal. **No gradients.** No glass, no glow.
- **No drop shadows** on cards, buttons or bars. Elevation = 1px `line` border. Only exception: a floating control over a map (back button, pin) may use a 1px `line` border plus a white ring.
- The full-bleed `brand` band is reserved for: website hero, app home header, website footer band, subscription promo. Nothing else.
- Text on `brand` is white. Text on `canvas`/`surface` is `ink` or `ink-muted`; never `brand` for body copy.

## 2. Typography

| Role | Latin | Arabic | Size / line height |
|---|---|---|---|
| Display (hero) | Space Grotesk 700 | IBM Plex Sans Arabic 700 | 52/1.1 web, 28/1.15 app |
| Heading | Space Grotesk 700 | IBM Plex Sans Arabic 700 | 30, 22, 18 |
| Body | Inter 400/500 | IBM Plex Sans Arabic 400/500 | 15/1.5 (app 15) |
| Label / button | Inter 600 | IBM Plex Sans Arabic 600 | 14–16 |
| Caption | Inter 400 | IBM Plex Sans Arabic 400 | 12–13 |

- Space Grotesk is the geometric display face and stays from the existing brand work; Inter carries UI text; IBM Plex Sans Arabic replaces both when the language is Arabic (never mix Latin display fonts into Arabic lines).
- **`tabular-nums` on every number**: prices, totals, bottle counts, deposits, wallet, quantities, dates, times, order numbers. Web: `font-variant-numeric: tabular-nums` is set on `body`. App: `fontVariant: ['tabular-nums']` is set in the base text component.
- Money is always `OMR 1.000` (EN) / `1.000 ر.ع.` (AR), three decimals, via `omr()` in `shared/i18n.ts`. Never format money inline.

## 3. Spacing, radius, borders

- Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 48, 64. Card padding 20 (web) / 16 (app). Section gap 56 web.
- Radius: cards 16, inputs 12, chips and buttons full pill (999), small tags 999, map 14.
- Borders: 1px `line` on all cards and dividers; 1.5px `line-strong` on chips, steppers and inputs; selected state = 1.5px `brand` border + `brand-tint` fill.
- Touch targets ≥ 44px everywhere; primary actions on the app are 48px tall.

## 4. Components

| Component | Spec |
|---|---|
| Primary button | `brand` fill, white Inter 600, pill, 44–48px. Pressed `brand-press`. Disabled 50% opacity. |
| Secondary button | `surface` fill, 1.5px `line-strong` border, `brand` text. |
| Chip / segmented choice | Pill, 1.5px `line-strong`; selected = `brand` fill, white text. Used for days, slots, frequency, payment, labels. |
| Card | `surface`, 1px `line`, radius 16, no shadow. |
| Ledger card | One per ledger (see §5). Caption label, big tabular number in Space Grotesk, optional sub-line. Never two ledgers in one card. |
| Status pill | Tint background + strong text: placed/confirmed/loaded = `brand-tint`/`brand-press`; out for delivery = `brand`/white; delivered = success tint; cancelled/failed = danger tint. |
| Integration pill | `warning` tint, text "NetSuite: Pending" with a dotted border, marked placeholder until the integration exists. Never show "Posted" without a real posting. |
| Stepper | 40px round minus (outline) and plus (`brand` fill), tabular count between. |
| Slot picker | Day chips (a day with no open slot is disabled), then one card per slot with a status pill: Open = success tint, Few left = warning tint, Full = danger tint, Closed = `line` grey. Full and closed cards are disabled, never hidden. |
| Stock state | "Only N left" in `warning` text under the product; "Out of stock" as a danger-tint pill replacing the Add button; image at 45% opacity. |
| Map + pin | Map in a 1px `line` frame, radius 14; `brand` pin; "Use my current location" primary button above; area match note in success tint, outside-area note in danger. |
| Receipt block | Lines with tabular amounts; goods shown incl. VAT with a "VAT 5% included" line; deposit listed separately as "not subject to VAT"; e-invoice QR placeholder square (dashed `line-strong`, labelled). |
| Bottom bar (app) | `surface`, top 1px `line`, label + tabular total on the start side, primary button on the end side. |

## 5. Domain display rules

- **Three ledgers, always separate**: Wallet balance (OMR), Bottle deposit held (OMR, refundable liability), Empties with you (5 Gallon bottle count). Separate cards or columns, never summed, never one line.
- Returnable swaps: show "Swap N empties with the driver" before payment and "Keep N empties ready" on tracking.
- Delivery days are not fixed per area: show the next days and the slot statuses from capacity. Never show a slot as bookable when the server says full or closed.
- Demo/test states are labelled honestly: test card hint, demo OTP, NetSuite placeholder.

## 6. Content

- Real Omani places (Al Khuwair, Qurum, Al Ghubra, Bausher, Al Maabilah, Al Mawaleh, Seeb, Ruwi, Barka, Sohar), the real Barzman SKUs and van codes like `VAN-01`. No lorem ipsum, no "John Doe", no stock-photo people. Product images: Barzman's own photos only.
- Tone: short, plain, helpful. Arabic copy written as Arabic, not word-for-word translation.
