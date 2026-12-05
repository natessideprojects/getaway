# Getaway Flight Finder

A small airport-board styled PWA for “Where can I go, how soon, and how cheap?” Built in this folder from `Getaway — Codex Prototype Build Han.txt` (the supplied handoff is a TXT, not the named Markdown file). Both original documents are preserved. The later user request adds provider fallback.

## Run

Node.js 22+ (tested with 24). No dependencies, install step, bundler or build command required.

```powershell
cd 'C:\Users\Nathan\Documents\Getaway Flight Planer'
npm start
```

Open <http://localhost:3000>. Stop with Ctrl+C. `npm run dev` restarts Node on source changes. `npm test` runs the automated checks. `npm run test:live` makes up to two real searches (ATL / anytime / $500, LHR / next week / $500) and writes a nonsecret `test-results/live-report.json`. It records a blocker and uses zero provider requests without configured keys. Do not run the live script concurrently with the server: the local quota file is intended for one process at a time.

## Providers and carrier selection

The supplied SerpApi key is configured locally in ignored `.env.local`. It never goes to the browser. For a fresh copy, copy `.env.example` to `.env.local`, fill in credentials and restart. Do not copy `.env.example` over an existing key file.

- SerpApi: `SERPAPI_KEY`. One `google_travel_explore` request, with one-week stay suggestions for round trips. No automatic detail requests.
- Travelpayouts: `TRAVELPAYOUTS_TOKEN`. One cached-fare discovery page (up to 1,000 returned records). If the page is full, the UI warns that more provider records may exist.
- Amadeus Self-Service is retired and has been removed from the runtime, UI and key template. Old Amadeus environment variables, if present, are ignored.

**All sources** is the default: configured SerpApi, Travelpayouts and Google direct run concurrently. Matching options are merged, duplicates collapse and source records remain attached. Each source can also be selected explicitly. Google direct needs no subscription key; set `GOOGLE_DIRECT_ENABLED=false` to disable it. Demo is explicit or automatic only when no source is configured.

The old up-to-three-search control is removed. Date-options searches can make up to seven actual-date requests each to SerpApi and Google direct, plus one Travelpayouts cached-fare request. Monthly deals is a single-request SerpApi alternative. A failed or exhausted provider does not block other sources.

The optional **Carrier** field accepts a two-character airline IATA code (for example `DL` for Delta). A small common-carrier list provides names, while manual valid codes remain supported. These are not verified carriers operating at the selected airport. SerpApi receives `include_airlines` so a requested carrier can be discovered upstream; Travelpayouts' cached-fare endpoint does not support that query filter, so its returned records are filtered locally. Quotes with no matching reported carrier code are excluded. Connecting segments may involve other airlines.

The app does not reserve slots for Frontier, deduplicate by cheapest carrier, or remove more expensive carriers on the same route. Explore and cached-fare discovery themselves favor low prices and do not return every alternative airline, departure or itinerary. A carrier filter cannot recover offers that a source never returned, except by making a carrier-specific provider query where supported.

Actual SerpApi searches used, monthly allowance, total credits remaining and renewal date come from its free Account API. Travelpayouts reports endpoint rate limits in response headers, with remaining requests for the current minute. Unknown and stale snapshots are labeled. Local attempt counters are only diagnostics/optional safeguards; they never define the provider plan. Travelpayouts rate-limit responses pause only for the reported window, not until the next month. A verified positive SerpApi account balance clears a previous exhaustion flag. No automatic subscriptions or paid upgrades.

Results are cached in memory for 15 minutes (failure responses 30 seconds); identical simultaneous searches share one request. At most 100 normalized searches are cached. Opening/reloading the app or expanding a result spends no live quota. The free SerpApi Account API is called for usage reports; it does not spend search credits. External links never contain API keys.

## Scope and data honesty

- Origin search includes 49 common worldwide airports, including ATL, CHA, TYS, JFK, LHR, CDG and HND. Entering an unlisted three-letter code requires its IANA timezone; the provider ultimately determines whether a code has coverage.
- Today/tomorrow use the airport's local date. Next week means next Monday–Sunday; Next 30 days includes today plus 29 days; Anytime includes today plus 59 days. Custom dates and round-trip returns are bounded by today + 90 days. Dates without supplied times remain dates, not invented departures.
- Budget is an inclusive maximum on quoted total trip fare, with blank meaning uncapped. Round trip and one way are distinct; USD and EUR never mix. Price sort is the default; missing durations sort last.
- Explore uses flexible months and preset one-week suggestions; all-month queries may return fares beyond the app horizon which are removed locally. Arbitrary date-window coverage is incomplete. No exhaustive inventory claim. Today/tomorrow can legitimately return no matching suggestions.
- Every matching offer in the retrieved set is rendered; no local pretty-list cutoff. The visible audit shows provider offers retrieved, matching and excluded, with zero locally truncated results. An automated 502-offer case retains all 501 offers at/below the cap. Multiple provider destination labels can share an arrival airport. Some labels are attractions; arrival airport is shown, ground transport is not included.
- Expand Details for the provider's flight-search link. Unsafe URLs fall back to an explicitly labeled generic Google Flights search. Only HTTPS on exact Google/Aviasales allowlisted hosts is accepted. A search link does not guarantee a specific ticket or price.
- Explore provides indicative fares and source retrieval timestamps, not a guaranteed fresh ticket quote. No departure times, layover airports/lengths or tax inclusion are inferred. Optional fees may apply.

## PWA and phone use

Includes a web manifest, 192px and 512px PNG icons, standalone display, install prompt support and a service worker that caches only the app shell. `/api/` responses and secrets are never stored by the worker. Searches need internet; offline or disconnected-server failures are visible.

On supported Chrome/Edge, use Install app; on iPhone Safari use Share → Add to Home Screen. Installation needs HTTPS or desktop localhost. `http://localhost:3000` on your phone refers to the phone, **not this PC**. A real phone needs an HTTPS deployment of the Node server or an HTTPS LAN proxy with `HOST=0.0.0.0`. Never publish `.env.local` or serve the project root as static files. This is a local single-user prototype; public deployment requires rate limiting/access control and a multi-instance quota store before sharing credentials with traffic.

## Files

- `server.mjs`: tiny Node HTTP server; static files from `public/` only, server-only API proxy.
- `lib/search.mjs`, `lib/providers.mjs`, `lib/engine.mjs`: validation, normalization, adapters, fallback, quota and caching.
- `public/`: single-screen interface, local airport catalogue, fictional fixture, styles, manifest, icons and offline worker. Reference photographs informed the design; no stock-photo watermarks or unlicensed images were embedded.
- `tests/search.test.mjs`: meaningful logic/adapter/HTTP regression checks with fake provider responses.
- `scripts/live-check.mjs`: explicit bounded live smoke test; no keys logged.
- `VERIFICATION.md`: tested results and remaining limits.

## Vercel

The existing GitHub repository is [natessideprojects/getaway](https://github.com/natessideprojects/getaway), and the Vercel project is `getaway` in Nathan Hudson's projects. `vercel.json` selects Node 24 through project/package configuration, runs `npm run build` (tests plus PWA asset checks), serves only `public/`, and routes `/api/*` to `api/index.mjs`. The serverless entry uses the same provider engine as localhost without filesystem writes.

Configure `SERPAPI_KEY` as a sensitive server-side Vercel environment variable; never put it in GitHub or public assets. The supplied key has been configured for Preview and Production. Existing Vercel deployment protection is preserved. Deployment verification is recorded in `DEPLOYMENT.md`.

On hosted instances, local counters and result caches remain per instance and can reset. Account balances still come from SerpApi; Travelpayouts rate windows come from the provider response for that endpoint. Optional local safeguards are separately labeled. A multi-instance reservation store would be needed for strict shared enforcement; the provider ultimately enforces account limits.

All dropdowns explicitly set popup background/text colors, avoiding the Windows white-menu/pale-text problem. The offline shell cache is versioned to pick up changed UI assets.

## Official API references

- [SerpApi Explore parameters and response](https://serpapi.com/google-travel-explore-api)
- [SerpApi free tier and caching billing](https://serpapi.com/pricing)
- [Travelpayouts Aviasales cached-fare API](https://support.travelpayouts.com/hc/en-us/articles/203956163-Aviasales-Data-API)
- [SerpApi upstream carrier parameters](https://serpapi.com/google-travel-explore-api)
- [Amadeus Self-Service retirement notice](https://developers.amadeus.com/toolbox)

## Destination regions

Choose Anywhere or North America, South America, Europe, Africa, Asia or Oceania. Both providers apply the selection against arrival-airport geography. SerpApi also receives the corresponding arrival region where a verified region ID exists; Oceania and Travelpayouts filter returned suggestions locally. Unknown destinations are excluded from selected regions, with counts under Data sources. North America includes Central America and the Caribbean. Geography is a compact server-only [OurAirports public-domain snapshot](https://ourairports.com/data/); see `lib/data/README.md`. This filter does not make discovery exhaustive.

## Date options (default)

All timeframe presets now query actual departure dates instead of filtering monthly cheapest-date suggestions. Today/Tomorrow query one date; Next week and custom windows of up to seven days query every day. Longer windows sample seven evenly spaced dates including endpoints, limited to returns within 90 days. The checked dates and partial failures are displayed. Round trips use 3, 7 (default) or 14 nights; both sources are filtered to that stay.

A search can consume up to seven SerpApi requests plus one Travelpayouts request. Each network request reserves quota. Date requests run with concurrency at most three after the first; completed dates survive errors/quota exhaustion and failed/unattempted dates are listed. Successful per-date responses cache for 15 minutes, including across budget changes. Monthly deals is an explicit one-request alternative. Neither mode is exhaustive flight inventory; Travelpayouts remains cached cheapest-fare data.

## Audit fixes — November 30, 2026
- `/api/*` rejects requests that the browser labels as coming from another site (`Sec-Fetch-Site`), so a page elsewhere cannot spend provider quota through a visitor's browser. Direct visits and the app's own requests are unaffected.
- The maximum fare is no longer part of the provider search or the cache key. Changing only the budget re-uses the cached provider answer and filters it on the server, with no new provider requests.
- A result with any failed or partial provider attempt is cached for 30 seconds instead of 15 minutes, so a retry can fetch the dates that failed.
- The hidden custom-date fields are disabled unless **Custom range** is chosen, and out-of-range dates are reset when the airport changes. Previously an evening switch to an airport a day ahead could silently block the Search button.
- `npm run test:live` now uses the one-request **Monthly deals** search for both checks.
- Text is at least 12px, phone controls are at least 44px tall and 16px (no iOS focus zoom), control edges are lighter, and screen readers hear the result count instead of the whole fare list.

**Still open — needs an owner decision.** The request counter lives in memory on each serverless instance and resets on a cold start, so it does not protect the monthly quota on a public deployment. A Vercel Firewall rate limit on `/api/explore` is the missing guard. The default search still uses up to seven SerpApi requests.

## Concurrent Google + API sources

All sources runs configured SerpApi, Travelpayouts and Google direct concurrently. The unofficial, keyless direct source is enabled by default (`GOOGLE_DIRECT_ENABLED=false` disables it); and still runs when API quotas are exhausted. It has no subscription quota counter, but Google may reject or rate limit it. No CAPTCHA solving, proxy rotation, browser impersonation or automatic network retries are used. Each source has its own failures and date coverage. Results keep the same board layout and source/freshness labels.

Duplicate fare options with the same arrival airport, trip, dates, currency, price and carrier codes are collapsed when their known times, duration and stop count do not conflict. Source records remain attached. Different prices/carriers or conflicting known schedules remain separate; anonymous carrier records are not merged. This identifies duplicate fare suggestions, not independently verified identical flight numbers. Audit counts separately show filter exclusions and duplicates removed.

Google round trips pin the request to the selected stay. Its outbound arrival date is never treated as the return date. The displayed return is calculated from the requested stay and visibly labeled requested; verify it on Google. The native Node adapter requires no Python installation on Vercel. `scripts/probe-google-direct.py` is an optional one-request research probe, with isolated dependencies in ignored `.runtime/`; it is not used by the app. See `THIRD_PARTY_NOTICES.md` for the Fli MIT notice.

## Provider-reported usage

SerpApi account usage is fetched server-side from its free Account API, with only whitelisted counts and renewal date returned to the browser. Account keys, email and account ID are never forwarded. Account status is cached for 60 seconds (failed refreshes for 30 seconds) and refreshed after new SerpApi search attempts. UI refresh and visible-page polling do not spend flight-search credits.

Travelpayouts reports `X-Rate-Limit`, `X-Rate-Limit-Remaining` and seconds-to-reset in `X-Rate-Limit-Reset` on flight responses. The UI shows that endpoint minute window, not an invented monthly allowance. Once the window ends, its remaining count is not presented as current. Missing headers and failed account checks remain unknown/stale, never zero. Google direct has no subscription balance to report.

Optional `SERPAPI_MONTHLY_LIMIT` and `TRAVELPAYOUTS_MONTHLY_LIMIT` are local safeguards only; defaults are now uncapped locally. They do not define the provider plan. Existing explicit overrides remain honored and separately labeled.
