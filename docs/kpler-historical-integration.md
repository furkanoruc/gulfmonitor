# Kpler AIS Historical Integration (GMI)

This app derives Top-Right (trend) and Bottom (entry/exit) panels from the Kpler `AIS - Historical` endpoint (not `exportvesseltrack`).

Reference spec provided by product owner:

- https://developers.kpler.com/spec/dfdcdd47-ed9d-4fe1-bcc1-1f736a0a0266#AIS%20-%20Historical

## Source Contract Used

The implementation expects a GeoJSON `FeatureCollection` payload from AIS Historical with per-feature vessel static + dynamic data in `feature.properties`, including fields like:

- `vesselUid`, `mmsi`, `imo`
- `longitude`, `latitude` (or `geometry.coordinates`)
- `sog`, `cog`, `heading`, `navStatus`
- `vesselName`, `flag`, `vesselType`, `dwt`, `destination`, `eta`
- `posDt` (primary timestamp)

No `vesselmasterdata` call is used.

## Query Construction

Implemented in:

- `src/services/kplerHistorical.ts`

Required env vars:

- `VITE_GMI_KPLER_API_KEY`

No other env var is required by default. The service defaults are:

- `VITE_GMI_KPLER_BASE_URL=https://api.kpler.com`
- `VITE_GMI_KPLER_AIS_HISTORICAL_PATH=/v2/maritime/ais-historical`
- `VITE_GMI_KPLER_AUTH_MODE=basic`
- request header `Authorization: Basic <API_KEY>`

Auth modes:

- `VITE_GMI_KPLER_AUTH_MODE=basic|header|bearer|query`
- `VITE_GMI_KPLER_API_KEY_HEADER` (default `x-api-key`)
- `VITE_GMI_KPLER_API_KEY_QUERY_PARAM` (default `api_key`)

Query params (configurable names):

- BBox param: `VITE_GMI_KPLER_AIS_BBOX_PARAM` (default `bbox`)
- Time range param: `VITE_GMI_KPLER_AIS_DATETIME_PARAM` (default `datetime`)
- Limit param: `VITE_GMI_KPLER_AIS_LIMIT_PARAM` (default `limit`)
- Offset param: `VITE_GMI_KPLER_AIS_OFFSET_PARAM` (default `startIndex`)

## Trend Derivation (Panel 2)

Pipeline:

1. Query Gulf bbox in date chunks.
2. Parse FeatureCollection features into normalized track points.
3. Deduplicate `(vesselKey, timestamp, lat, lon)`.
4. Keep earliest point per vessel per UTC day.
5. Classify vessel type from AIS `vesselType` + `dwt` fallback rules.
6. Count `LNG` and `Crude` daily.

Tunables:

- `VITE_GMI_KPLER_TREND_CONCURRENCY` (default `4`)
- `VITE_GMI_KPLER_TREND_MAX_DAYS_PER_REQUEST` (default `45`)
- `VITE_GMI_KPLER_TREND_CACHE_MS`

## Entry/Exit Derivation (Panel 3/4)

Pipeline:

1. Query Strait of Hormuz bbox for recent lookback window.
2. Group points by vessel and sort by time.
3. Detect Gulf boundary transitions:
   - outside -> inside = entry candidate
   - inside -> outside = exit candidate
4. Require crossing to occur in Strait corridor bounds.
5. Confirm direction with longitude delta and gate longitude.
6. Build rows; compute `daysInsideGulf` on exits when prior entry is known.

Tunables:

- `VITE_GMI_KPLER_FLOW_LOOKBACK_DAYS` (default `14`)
- `VITE_GMI_KPLER_FLOW_MAX_ROWS` (default `80`)
- `VITE_GMI_KPLER_FLOW_CACHE_MS`

## Pagination

The client paginates AIS Historical requests using configurable `limit` + `offset` parameter names.

Tunables:

- `VITE_GMI_KPLER_AIS_PAGE_SIZE` (default `2000`)
- `VITE_GMI_KPLER_AIS_MAX_PAGES` (default `20`)

## Where To Review In Code

- Integration entry: `src/services/dataBridge.ts`
- AIS Historical request + parsing + derivations: `src/services/kplerHistorical.ts`
- App wiring and refresh cadence: `src/App.tsx`

## Constraints

- Browser-side API key usage is suitable for prototyping only. Production should proxy AIS Historical through a backend.
- Trend accuracy depends on AIS update density around UTC day boundaries.
- If your endpoint uses different query parameter names, set the corresponding `VITE_GMI_KPLER_AIS_*_PARAM` env vars.
