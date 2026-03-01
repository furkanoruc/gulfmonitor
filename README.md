# Gulf Maritime Intelligence (GMI)

Bloomberg-style maritime monitoring frontend focused on the Gulf region.

## Run

```bash
npm install
npm run dev
```

You can start from [`.env.example`](./.env.example).

## Panel 1 (Top-Left) Source

Panel 1 now embeds MarineTraffic directly and defaults to a Strait of Hormuz viewport.

Optional override:

```bash
VITE_GMI_MARINETRAFFIC_EMBED_URL=https://www.marinetraffic.com/en/ais/embed/zoom:8/centery:26.29/centerx:56.34/maptype:1/shownames:false/showmenu:false
```

Note: if you pass an old `.../ais/home/...` URL, the app auto-converts it to the embed format. If browser policy still blocks the iframe, the panel includes an `Open native view` fallback link.

## Data Integration (next step ready)

By default the app runs in mock mode with simulated AIS, trend, entry, and exit data.

### Option A: Generic API Adapter

Set these variables in `.env`:

```bash
VITE_GMI_API_BASE=https://your-api.example.com
VITE_GMI_VESSELS_ENDPOINT=/vessels
VITE_GMI_TREND_ENDPOINT=/trend
VITE_GMI_ENTRIES_ENDPOINT=/entries
VITE_GMI_EXITS_ENDPOINT=/exits
```

Expected payload shapes:

- `GET {API_BASE}{VITE_GMI_VESSELS_ENDPOINT}?includeGulfOfOman=true|false` -> `Vessel[]`
- `GET {API_BASE}{VITE_GMI_TREND_ENDPOINT}?range=24H|7D|30D|90D` -> `TrendPoint[]`
- `GET {API_BASE}{VITE_GMI_ENTRIES_ENDPOINT}` -> `FlowRecord[]`
- `GET {API_BASE}{VITE_GMI_EXITS_ENDPOINT}` -> `FlowRecord[]`

### Option B: Kpler AIS Historical (Top-Right + Bottom Panels)

Set:

```bash
VITE_GMI_KPLER_API_KEY=your_40_char_api_key
```

That is enough. By default the app uses:

- `GET https://api.kpler.com/v2/maritime/ais-historical`
- Header `Authorization: Basic <VITE_GMI_KPLER_API_KEY>`
- Header `Accept: application/json`

Optional tuning:

```bash
VITE_GMI_KPLER_BASE_URL=https://api.kpler.com
VITE_GMI_KPLER_AIS_HISTORICAL_PATH=/v2/maritime/ais-historical
VITE_GMI_KPLER_AUTH_MODE=basic
VITE_GMI_KPLER_API_KEY_HEADER=x-api-key
VITE_GMI_KPLER_API_KEY_QUERY_PARAM=api_key
VITE_GMI_KPLER_TREND_CONCURRENCY=4
VITE_GMI_KPLER_TREND_MAX_DAYS_PER_REQUEST=45
VITE_GMI_KPLER_FLOW_LOOKBACK_DAYS=14
VITE_GMI_KPLER_FLOW_MAX_ROWS=80
VITE_GMI_KPLER_AIS_PAGE_SIZE=2000
VITE_GMI_KPLER_AIS_MAX_PAGES=20
VITE_GMI_KPLER_AIS_BBOX_PARAM=bbox
VITE_GMI_KPLER_AIS_DATETIME_PARAM=datetime
VITE_GMI_KPLER_AIS_LIMIT_PARAM=limit
VITE_GMI_KPLER_AIS_OFFSET_PARAM=startIndex
```

Detailed derivation logic and code map:

- [`docs/kpler-historical-integration.md`](./docs/kpler-historical-integration.md)

Primary ingestion/derivation files:

- [`src/services/kplerHistorical.ts`](./src/services/kplerHistorical.ts)
- [`src/services/dataBridge.ts`](./src/services/dataBridge.ts)

See [`src/types.ts`](./src/types.ts) for full TypeScript interfaces.

## Render Deployment

This repo includes a Render blueprint at [`render.yaml`](./render.yaml).

Deploy steps:

1. Create a new Blueprint deploy in Render from this repo.
2. Render will run `npm ci && npm run build`.
3. Static output is served from `dist`.
4. Set environment variables in Render dashboard (`VITE_GMI_KPLER_API_KEY`, optional overrides from `.env.example`).

## Keyboard Shortcuts

- `1` -> focus live map panel
- `2` -> focus trend panel
- `3` -> focus entries panel
- `4` -> focus exits panel
