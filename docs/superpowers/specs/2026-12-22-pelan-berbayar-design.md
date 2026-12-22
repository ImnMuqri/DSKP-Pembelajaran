# Paid plans: design

Status: ready for owner approval · 2026-12-22

## Why

Bahan Cikgu is a business, not a free tool. Each generated document costs real money (Claude API), so usage must be paid for, with a margin. Teachers and parents pay as individuals first; school licences come later, once there are paying teachers to point to. The free tier exists to win sign-ups, not as charity, but the product must *feel* generous.

This replaces the "free web tool" framing in [README.md](../../../README.md) and [docs/README.md](../../README.md); both are updated as part of this work.

## Goals

- Users can buy a plan or a credit pack and start generating immediately after paying.
- Two ways to pay: **prepaid passes** (FPX, card, DuitNow QR, e-wallet: 1, 3 or 12 months) and **monthly auto-renew** (card only).
- Every set given or used is traceable: monthly allowance, rollover, packs, free sets, referral bonuses, refunds.
- A user is never charged twice, never charged after cancelling, and never loses sets they paid for because of a failure on our side.
- The free tier and plan pages read as generous and honest.

## Non-goals (this project)

- School licences, seats and invoicing.
- The parent sign-up path and parent wizard (separate project). Ibu Bapa Plus exists in the catalogue but is hidden until that ships.
- Automatic refunds through CHIP. Refunds are done by an admin in CHIP's dashboard and recorded in our admin screen.
- Proration when changing plans mid-period (see Plan changes).
- PDF receipts (HTML receipts first).

## Anti-goals (a failure even if it works)

- Dark patterns: fake countdowns, hidden cancel, pre-ticked upsells, small print for anything that costs money.
- Any path where a paid set silently disappears, or a failed generation is counted.
- Charging a card the user cancelled, or charging twice for one period.

## Plans and prices

Prices are drafts until a real generation run measures cost per document (estimate after the cost cuts: RM0.35–0.70). They live in one catalogue in `packages/kongsi` so they change in one place, and the web and API read the same values.

| Plan | Monthly auto-renew (card) | Prepaid passes | Allowance |
|---|---|---|---|
| Percuma (free) | – | – | 3 sets once at sign-up · 10 single-question regenerations once |
| Cikgu Plus | RM14.90 | 1 month RM14.90 · 3 months RM39.90 · 12 months RM139 | 30 sets a month, all 4 document types |
| Ibu Bapa Plus (hidden) | RM19.90 | 1 month RM19.90 · 3 months RM54.90 · 12 months RM189 | 30 worksheets a month |
| Pek kredit | – | RM20 | 25 sets, never expire |

- **A "set"** is one quota point as today (`kosKuota`, unchanged): a worksheet or teaching material is 1, a long assessment 2, a module 1 per theme with a minimum of 2.
- **Document types are not limited by plan** in this project: free, pack-only and both plans can generate all four types. The parent project decides what parents see. *(Builder's call.)*
- **Rollover:** unused monthly allowance carries over for one month (see Allowance ledger).
- **Daily safety cap:** at most 15 points a day per account on any plan (`DAILY_LIMIT`, default changes from 10 to 15). This guards against a runaway bill, not a selling point.
- **Single-question regeneration:** free accounts get 10 in total. Paid accounts keep today's daily limit (`BLOCK_REGEN_LIMIT`, 40 a day), not counted against sets. "Paid" here means a subscription in `aktif`, `batal` (until its period end) or `gagal_bayar`, **or** a pack balance above zero. When neither holds, the account goes back to whatever is left of its 10-use `blok` bucket. A failed regeneration is refunded to wherever it was taken from: the `blok` bucket for free accounts, the daily counter for paid ones. *(Builder's call.)*
- **Plan holders can also buy packs.** Sets from packs are used after the monthly allowance (they don't expire, so they go last).
- **When a plan ends,** the account returns to free. The library, editing and exporting stay. Sets already granted stay until they expire; packs and referral bonuses never expire.

### Generosity features (all in scope)

- Editing, re-exporting and printing are unlimited on every plan (already true; stated on the pricing page).
- The library is never deleted when a plan ends.
- Failed generations are not counted (already true; refunds now go through the ledger).
- **Referral:** each user has a share link. When a referred user's first document completes successfully, both get +1 set (never expires). A referrer earns at most 20 bonuses a month. One referrer per account, set only at sign-up.
- **Founding price:** the first 1,000 paid plans (counted by distinct users, not payments) are marked founding and keep the **launch price list** (every length, auto and prepaid, of their plan) as long as the plan stays continuous (auto-renew not cancelled, or a prepaid pass renewed before it expires). A gap ends it, and so does a refund. The kept price is the catalogue launch price, never a promo price, so the catalogue keeps a versioned launch price list and the subscription stores which version it holds. *(Builder's call.)*
- **Promo codes:** a code gives a fixed price for the **first month of monthly auto-renew only** (e.g. Hari Guru: "Bulan pertama RM1, kemudian RM14.90/bln. Batal bila-bila."). Not valid on prepaid passes or packs, and never combined with the founding price (a founding member keeps the launch catalogue price, not the promo price). Each code names one plan, has an end date, a use limit and one use per account. Admin creates them. *(Owner's decision.)*

## Approaches considered (for tracking sets)

| | Running record of every set (chosen) | Extend today's daily counters |
|---|---|---|
| How | Grants are buckets with a balance and an expiry; every use and refund is a ledger line pointing at its bucket | Add month, rollover and pack columns to `penggunaan` and update in place |
| Trade-off | One new pair of tables and a little more logic; rollover, packs, refunds and disputes all work the same way | Less code at first, but rollover and "use expiring sets first" become tangled multi-column updates, and refunds must guess which column to return to |

The owner chose the running record.

## Payment provider: CHIP

Chosen by the owner. Facts from CHIP's pricing page and docs (checked 2026-12-22):

| Method | Fee |
|---|---|
| FPX | RM1.00 flat |
| Local debit card | 1.0% |
| Local credit card | 2.0% |
| DuitNow QR | 1.0% |
| E-wallets | 1.4% |
| Setup / monthly | none |

- Checkout is CHIP's hosted page. We create a purchase through the API, redirect the user, and CHIP calls our callback when it is paid.
- **Auto-renew is card only and CHIP does not schedule it.** A purchase made with recurring enrolment yields a card token; we charge it each period through `POST /purchases/{id}/charge/` with `recurring_token`. A failed token (`invalid_recurring_token`) means asking the user for a new card, not retrying blindly.
- FPX's flat RM1 is why the smallest pack is RM20.
- The builder must confirm from CHIP's docs: how callbacks are signed and verified, the exact purchase and status fields, and how to enrol a card for recurring use on the hosted page. Callback handling must not trust the callback body alone: re-fetch the purchase from CHIP's API before granting anything.

## Data model

New tables (MySQL, new migration). All money is stored in sen (integer).

- **langganan** (one row per plan period chain): user, plan (`cikgu_plus` | `ibu_bapa_plus`), how (`auto` | `prabayar`), status (`aktif` | `batal` = auto-renew cancelled, runs to period end | `gagal_bayar` | `tamat`), current period start and end, next allowance date, CHIP recurring token and card last 4 (auto only), founding flag, locked price (sen) if founding.
- **pembayaran**: user, CHIP purchase id (unique), what was bought (plan + months, or pack, or renewal), amount, promo code, method, status (`menunggu` | `dibayar` | `gagal` | `dipulangkan`), receipt number (sequential, e.g. `BC-2027-000123`), paid at, raw CHIP response.
- **kantung** (bucket of sets): user, unit (`set` | `blok`), granted amount, balance, source (`percuma` | `elaun` | `pek` | `rujukan` | `pulang` | `admin`), expires at (null = never), source reference (payment or subscription id).
- **lejar**: one line per movement: user, bucket, signed amount, reason (`beri` | `guna` | `pulang` | `luput` | `pelarasan`), document id when it is a use or refund, note.
- **kod_promo**: code, plan, first-month price (auto-renew only), ends at, use limit, uses; plus one row per use (code, user, payment) to enforce one use per account.
- **pengguna** gains: referral code (unique), referred by, and `ibu_bapa` is added to the role enum later by the parent project, not here.

`penggunaan` stays for the daily safety cap and the paid daily regeneration limit. `dokumen.kos_kuota` and `kuota_dipulangkan` stay; the refund now goes back through the ledger.

## Allowance ledger: rules

- **Taking sets** (in the same transaction that creates the document, as today): lock the user's non-empty, unexpired `set` buckets (`SELECT … FOR UPDATE`), take from the soonest-expiring first (never-expiring last), write one `guna` ledger line per bucket touched, and refuse if the total is short. Two requests at once at the edge still cannot both pass, which keeps review-focus item 1 from the original plan.
- **Refund** of a failed document: return exactly what was taken, to the same buckets, once (the existing `kuota_dipulangkan` flag guards it). If a bucket has expired since, the returned sets go into a new `pulang` bucket that expires in 7 days.
- **Monthly allowance:** each grant is a bucket of 30 that expires at the end of the *following* period. Because the oldest is used first, this is exactly "unused allowance rolls over one month".
- **Granting** happens for both payment styles from one daily worker job: any active subscription whose next allowance date has passed gets its bucket, and the date moves on one month. A 12-month pass therefore gets 12 monthly grants, not 360 at once.
- **Expiry:** a nightly job writes a `luput` line zeroing expired buckets so balances and history agree.
- **Free tier:** at sign-up, a `percuma` bucket of 3 sets and a `blok` bucket of 10, both never expire. Existing users get the same once in the migration.
- **Displayed balance:** total usable sets, how many expire at the period end, the never-expiring part, and the next allowance date.

## Purchase and renewal flows

**Buying (either style).** Web calls `POST /v1/pembayaran` with plan + months (or pack) and an optional promo code. The API validates, prices from the catalogue (founding price if eligible), creates a `pembayaran` row (`menunggu`) and a CHIP purchase (recurring enrolment for auto), and returns CHIP's checkout URL. After paying, CHIP redirects the user to `/bayar/selesai?id=…`, which polls `GET /v1/pembayaran/{id}` until it is no longer pending. CHIP's callback is the source of truth: on it, the API re-fetches the purchase, and in one transaction marks the payment paid (idempotent on the CHIP purchase id), extends or creates the subscription, grants the first allowance or the pack, assigns the receipt number, and queues the receipt email.

**One subscription chain per user.** A user never has two running subscriptions. *(Builder's calls below.)*
- **Prepaid while a pass is active:** extends the end date.
- **Auto-renew while a prepaid pass is active:** allowed only in the pass's last 7 days (the expiry reminder links to it). The first month is charged at checkout and starts the day the pass ends; the receipt and email say "bermula [tarikh]". This is the only way to get a card token, and at most 7 days early.
- **Prepaid while auto-renew is active:** auto-renew is cancelled (no more card charges) and the pass starts when the current paid period ends. The checkout page says so before payment.
- **Replacing a card:** if the renewal failed, the new card purchase *is* that period's renewal payment. While active, the new card is enrolled by paying the next period early, starting at the current period end. The builder first checks whether CHIP can save a card without charging (pre-authorisation or zero amount) and uses that if it can.

**Grace after a failed renewal.** During `gagal_bayar` (up to the retry 3 days later) the user keeps plan benefits and any unexpired sets, but the new month's allowance is granted only when a charge succeeds, then immediately. *(Builder's call.)*

**Refunds and chargebacks.** Recording a refund (or a chargeback) on a payment zeroes the unused balance of every bucket that payment granted (a `pelarasan` ledger line each), ends the period it paid for (status `tamat` if it is the current period, with no further grants from a refunded pass), and removes founding status. Sets already used are not clawed back. *(Builder's call.)*

**Auto-renew.** A daily worker job finds auto subscriptions whose period ends today, charges the stored token, and on success extends the period, grants the allowance and emails the receipt. On failure: status `gagal_bayar`, email "update your card", one retry after 3 days, then `tamat`. A charge is keyed by subscription + period so a crash or rerun can never charge the same period twice.

**Cancel.** "Batal auto-baharu" sets status `batal`. No more charges; access and the current allowance continue until the period end, then `tamat`.

**Plan changes.** Switching between Cikgu Plus and Ibu Bapa Plus takes effect at the next period; no proration.

**Reminders.** Email 7 days before an auto renewal and 7 days before a prepaid pass expires.

## Email

Resend sends transactional email in BM: receipt, welcome to Plus, renewal reminder, prepaid expiring, card renewal failed. Emails are jobs in a new `emel` lane of the existing worker queue, so a Resend outage retries instead of failing a payment. Without `RESEND_API_KEY`, emails are written to the log (same pattern as the offline writer). The owner creates the Resend account and verifies the sending domain.

## API (new)

| Endpoint | Purpose |
|---|---|
| `GET /v1/pelan` | Catalogue, founding places left, the user's eligibility (public) |
| `GET /v1/me` (extended) | Plan, balance breakdown, next allowance date, referral code |
| `POST /v1/pembayaran` | Start a purchase; returns CHIP checkout URL |
| `GET /v1/pembayaran/{id}` | Payment status for the return page (owner only) |
| `GET /v1/pembayaran` | Payment history with receipt links |
| `GET /v1/resit/{no}` | HTML receipt (owner or admin) |
| `POST /v1/chip/callback` | CHIP callback; verified, idempotent |
| `POST /v1/langganan/batal` | Cancel auto-renew |
| `POST /v1/langganan/kad` | New CHIP purchase to replace the card token |
| `GET /v1/rujukan` | Referral link and earned bonuses |
| Admin: `GET admin/pembayaran`, `POST admin/kantung` (manual grant with note), `POST admin/pembayaran/{id}/pulang` (record a refund done in CHIP), `POST admin/kod-promo` | Support and promos |

`POST generations` and block regeneration switch from the daily counter to the ledger (plus the daily safety cap). The out-of-sets error says what the user can do: buy a pack, upgrade, or the date of the next allowance.

## Web

Screens follow the designs in [design/screens/harga](../../../design/screens/harga) (pricing page, choose how to pay, payment return states, balance meter, out-of-sets prompt, Pelan saya in Profil, plan ending banners, Ajak rakan, emails), with canvas source in [design/source](../../../design/source). The backend is built first, then these screens. The teacher Utama swaps its daily quota text for the meter component.

The meter's headline is the plan's sets left this month (monthly allowance + rolled over); pack and referral sets show as a separate chip, as in the mockup ("24 set lagi bulan ini" · Bulanan 18/30 · Dibawa 6 · Pek kredit 25). Free accounts show "x daripada 3". The card's expiry date in Pelan saya is shown only if CHIP returns it.

Out of scope here (later projects): the landing page and the parent screens in [design/screens/ibu-bapa](../../../design/screens/ibu-bapa).

## Configuration (new env)

`CHIP_BRAND_ID`, `CHIP_SECRET_KEY`, `CHIP_PUBLIC_KEY` (callback verification), `RESEND_API_KEY`, `EMAIL_FROM`. Without CHIP keys in development, a fake checkout page marks payments paid, so the whole flow runs locally and in e2e (same pattern as dev login).

## Testing

- Ledger: concurrent takes at the edge, soonest-expiry order, refund to the same buckets exactly once, refund after expiry, rollover across two periods, expiry job.
- Payments: callback replayed twice grants once; callback for an unknown or unpaid purchase grants nothing; renewal job run twice charges once; cancel stops the next charge.
- Founding: the 1,000th and 1,001st user.
- e2e: free user uses 3 sets, hits the prompt, buys a pack through the fake checkout, generates again.

## Decided by the builder

Table and column names, the receipt number format, exact retry timing within the rules above, Resend templates' markup, how the fake checkout looks.

## Open (owner)

- Final prices after the cost run.
- Whether prices include SST (assumed: no SST charged until the business passes the registration threshold; confirm with an accountant).
- The sending domain for email.
- Business details for receipts: registered name and SSM number. Until given, receipts show a placeholder that blocks production startup (same pattern as the session secret).
