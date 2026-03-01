import { CORE_GULF_BOUNDS, RANGE_TO_DAYS } from "../config";
import type {
  FlowKind,
  FlowRecord,
  TrendPoint,
  TrendRange,
  Vessel,
  VesselType
} from "../types";

interface Bounds {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

interface KplerTrackPoint {
  vesselKey: string;
  vesselUid?: string;
  mmsi?: string;
  imo?: string;
  timestamp: string;
  timestampMs: number;
  lat: number;
  lon: number;
  speedKnots: number;
  course?: number;
  heading?: number;
  status?: string;
  vesselName?: string;
  flag?: string;
  dwt?: number;
  destination?: string;
  eta?: string;
  vesselTypeRaw?: string;
}

interface FlowSnapshot {
  fetchedAt: number;
  entries: FlowRecord[];
  exits: FlowRecord[];
}

interface CollectionCounts {
  total?: number;
  returned?: number;
}

const DAY_MS = 86_400_000;

const KPLER_API_KEY = import.meta.env.VITE_GMI_KPLER_API_KEY?.trim();
const KPLER_BASE_URL = (
  import.meta.env.VITE_GMI_KPLER_BASE_URL?.trim() ?? "https://api.kpler.com"
).replace(/\/+$/, "");
const KPLER_AIS_HISTORICAL_PATH =
  import.meta.env.VITE_GMI_KPLER_AIS_HISTORICAL_PATH?.trim() ??
  "/v2/maritime/ais-historical";

const KPLER_AUTH_MODE = (
  import.meta.env.VITE_GMI_KPLER_AUTH_MODE?.trim().toLowerCase() ?? "basic"
) as "basic" | "header" | "bearer" | "query";

const KPLER_API_KEY_HEADER =
  import.meta.env.VITE_GMI_KPLER_API_KEY_HEADER?.trim() ?? "x-api-key";
const KPLER_API_KEY_QUERY_PARAM =
  import.meta.env.VITE_GMI_KPLER_API_KEY_QUERY_PARAM?.trim() ?? "api_key";

const KPLER_REQUEST_TIMEOUT_MS = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_TIMEOUT_MS ?? 25_000),
  5_000,
  60_000
);

const TREND_QUERY_CONCURRENCY = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_TREND_CONCURRENCY ?? 4),
  1,
  12
);

const TREND_CACHE_MS = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_TREND_CACHE_MS ?? 30 * 60_000),
  60_000,
  4 * 60 * 60_000
);

const FLOW_CACHE_MS = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_FLOW_CACHE_MS ?? 2 * 60_000),
  30_000,
  30 * 60_000
);

const FLOW_LOOKBACK_DAYS = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_FLOW_LOOKBACK_DAYS ?? 14),
  1,
  45
);

const FLOW_MAX_ROWS = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_FLOW_MAX_ROWS ?? 80),
  20,
  250
);

const TREND_MAX_DAYS_PER_REQUEST = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_TREND_MAX_DAYS_PER_REQUEST ?? 45),
  1,
  120
);

const KPLER_AIS_PAGE_SIZE = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_AIS_PAGE_SIZE ?? 2000),
  50,
  10_000
);

const KPLER_AIS_MAX_PAGES = clampInt(
  Number(import.meta.env.VITE_GMI_KPLER_AIS_MAX_PAGES ?? 20),
  1,
  200
);

const KPLER_AIS_BBOX_PARAM =
  import.meta.env.VITE_GMI_KPLER_AIS_BBOX_PARAM?.trim() ?? "bbox";
const KPLER_AIS_DATETIME_PARAM =
  import.meta.env.VITE_GMI_KPLER_AIS_DATETIME_PARAM?.trim() ?? "datetime";
const KPLER_AIS_LIMIT_PARAM =
  import.meta.env.VITE_GMI_KPLER_AIS_LIMIT_PARAM?.trim() ?? "limit";
const KPLER_AIS_OFFSET_PARAM =
  import.meta.env.VITE_GMI_KPLER_AIS_OFFSET_PARAM?.trim() ?? "startIndex";

const STRAIT_QUERY_BOUNDS: Bounds = {
  minLon: 55.8,
  maxLon: 56.9,
  minLat: 25.6,
  maxLat: 26.5
};

const STRAIT_GATE_LONGITUDE = 56.35;

const trendCache = new Map<string, { expiresAt: number; data: TrendPoint[] }>();
const areaTrackCache = new Map<string, { expiresAt: number; data: KplerTrackPoint[] }>();

let inFlightFlowSnapshot: Promise<FlowSnapshot> | null = null;
let flowSnapshotCache: FlowSnapshot | null = null;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, Math.round(value)));
}

function parseNumber(value: unknown): number | undefined {
  if (value == null) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseString(value: unknown): string | undefined {
  if (value == null) {
    return undefined;
  }
  const text = String(value).trim();
  return text.length ? text : undefined;
}

function parseObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function toIsoNoMillis(ms: number): string {
  return new Date(ms).toISOString().replace(".000", "");
}

function utcDayStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function utcHourStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    d.getUTCHours()
  );
}

function toGulfBounds(): Bounds {
  const [[minLon, minLat], [maxLon, maxLat]] = CORE_GULF_BOUNDS;
  return {
    minLon,
    minLat,
    maxLon,
    maxLat
  };
}

function isInsideBounds(point: KplerTrackPoint, bounds: Bounds): boolean {
  return (
    point.lon >= bounds.minLon &&
    point.lon <= bounds.maxLon &&
    point.lat >= bounds.minLat &&
    point.lat <= bounds.maxLat
  );
}

function navStatusToLabel(value: unknown): string | undefined {
  const code = parseNumber(value);
  if (code == null) {
    return undefined;
  }

  switch (code) {
    case 1:
      return "Anchored";
    case 5:
      return "Moored";
    default:
      return "Underway";
  }
}

function extractFeatureRows(payload: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is Record<string, unknown> => !!parseObject(item));
  }

  const obj = parseObject(payload);
  if (!obj) {
    return [];
  }

  if (Array.isArray(obj.features)) {
    return obj.features.filter((item): item is Record<string, unknown> => !!parseObject(item));
  }

  const candidates = [obj.data, obj.result, obj.records, obj.items];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter((item): item is Record<string, unknown> => !!parseObject(item));
    }
  }

  return [];
}

function extractCollectionCounts(payload: unknown, returnedFallback: number): CollectionCounts {
  const obj = parseObject(payload);
  if (!obj) {
    return { returned: returnedFallback };
  }

  return {
    total:
      parseNumber(obj.totalFeatures) ??
      parseNumber(obj.total) ??
      parseNumber(obj.numberMatched),
    returned: parseNumber(obj.numberReturned) ?? returnedFallback
  };
}

function normalizeTrackPoint(rawFeature: Record<string, unknown>): KplerTrackPoint | null {
  const properties = parseObject(rawFeature.properties) ?? rawFeature;

  const geometry = parseObject(rawFeature.geometry);
  const coordinates = Array.isArray(geometry?.coordinates)
    ? (geometry?.coordinates as unknown[])
    : undefined;

  const lonFromGeometry = coordinates ? parseNumber(coordinates[0]) : undefined;
  const latFromGeometry = coordinates ? parseNumber(coordinates[1]) : undefined;

  const lon = parseNumber(properties.longitude ?? properties.lon ?? properties.LON) ?? lonFromGeometry;
  const lat = parseNumber(properties.latitude ?? properties.lat ?? properties.LAT) ?? latFromGeometry;

  if (lon == null || lat == null) {
    return null;
  }

  const timestamp = parseString(
    properties.posDt ??
      properties.timestamp ??
      properties.insertDt ??
      properties.created_at ??
      properties.staticDt
  );

  if (!timestamp) {
    return null;
  }

  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(timestampMs)) {
    return null;
  }

  const vesselUid = parseString(properties.vesselUid ?? properties.vessel_uid);
  const mmsi = parseString(properties.mmsi ?? properties.MMSI);
  const imo = parseString(properties.imo ?? properties.IMO);
  const featureId = parseString(rawFeature.id ?? properties.id);

  const vesselKey =
    (vesselUid ? `uid:${vesselUid}` : undefined) ??
    (mmsi ? `mmsi:${mmsi}` : undefined) ??
    (imo ? `imo:${imo}` : undefined) ??
    (featureId ? `feature:${featureId}` : undefined);

  if (!vesselKey) {
    return null;
  }

  return {
    vesselKey,
    vesselUid,
    mmsi,
    imo,
    timestamp: new Date(timestampMs).toISOString(),
    timestampMs,
    lat,
    lon,
    speedKnots: parseNumber(properties.sog ?? properties.speed ?? properties.SPEED) ?? 0,
    course: parseNumber(properties.cog ?? properties.course ?? properties.COURSE),
    heading: parseNumber(properties.heading ?? properties.HEADING),
    status: parseString(properties.navStatusText ?? properties.status) ?? navStatusToLabel(properties.navStatus),
    vesselName: parseString(properties.vesselName ?? properties.name ?? properties.SHIPNAME),
    flag: parseString(properties.flag ?? properties.FLAG),
    dwt: parseNumber(properties.dwt ?? properties.DWT ?? properties.deadweight),
    destination: parseString(properties.destination ?? properties.DESTINATION),
    eta: parseString(properties.eta ?? properties.ETA),
    vesselTypeRaw: parseString(properties.vesselType ?? properties.vessel_type ?? properties.VESSEL_TYPE)
  };
}

function dedupeTrackPoints(points: KplerTrackPoint[]): KplerTrackPoint[] {
  const seen = new Set<string>();
  const result: KplerTrackPoint[] = [];

  for (const point of points) {
    const key = `${point.vesselKey}|${point.timestamp}|${point.lat.toFixed(5)}|${point.lon.toFixed(5)}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(point);
  }

  return result;
}

function chunksForRange(
  startMs: number,
  endMs: number,
  maxDays: number
): Array<{ fromMs: number; toMs: number }> {
  const chunks: Array<{ fromMs: number; toMs: number }> = [];
  let cursor = startMs;

  while (cursor <= endMs) {
    const toMs = Math.min(endMs, cursor + maxDays * DAY_MS - 1);
    chunks.push({ fromMs: cursor, toMs });
    cursor = toMs + 1;
  }

  return chunks;
}

function trackCacheKey(bounds: Bounds, fromMs: number, toMs: number): string {
  return [bounds.minLon, bounds.minLat, bounds.maxLon, bounds.maxLat, fromMs, toMs].join("|");
}

function buildAisHistoricalBaseUrl(): string {
  if (!KPLER_BASE_URL) {
    return "";
  }

  const path = KPLER_AIS_HISTORICAL_PATH.startsWith("/")
    ? KPLER_AIS_HISTORICAL_PATH
    : `/${KPLER_AIS_HISTORICAL_PATH}`;

  return `${KPLER_BASE_URL}${path}`;
}

function applyAuth(url: URL, headers: Record<string, string>): void {
  if (!KPLER_API_KEY) {
    return;
  }

  if (KPLER_AUTH_MODE === "basic") {
    headers.Authorization = KPLER_API_KEY.toLowerCase().startsWith("basic ")
      ? KPLER_API_KEY
      : `Basic ${KPLER_API_KEY}`;
    return;
  }

  if (KPLER_AUTH_MODE === "query") {
    url.searchParams.set(KPLER_API_KEY_QUERY_PARAM, KPLER_API_KEY);
    return;
  }

  if (KPLER_AUTH_MODE === "bearer") {
    headers.Authorization = `Bearer ${KPLER_API_KEY}`;
    return;
  }

  headers[KPLER_API_KEY_HEADER] = KPLER_API_KEY;
}

function buildAisHistoricalUrl(
  bounds: Bounds,
  fromMs: number,
  toMs: number,
  offset: number,
  limit: number
): URL {
  const baseUrl = buildAisHistoricalBaseUrl();
  const url = new URL(baseUrl);

  const fromIso = toIsoNoMillis(fromMs);
  const toIso = toIsoNoMillis(toMs);

  url.searchParams.set(
    KPLER_AIS_BBOX_PARAM,
    `${bounds.minLon},${bounds.minLat},${bounds.maxLon},${bounds.maxLat}`
  );
  url.searchParams.set(KPLER_AIS_DATETIME_PARAM, `${fromIso}/${toIso}`);

  url.searchParams.set(KPLER_AIS_LIMIT_PARAM, String(limit));
  url.searchParams.set(KPLER_AIS_OFFSET_PARAM, String(offset));

  return url;
}

async function fetchJsonWithTimeout(
  url: URL,
  headers: Record<string, string>
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), KPLER_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...headers
      }
    });

    if (!response.ok) {
      const body = (await response.text()).slice(0, 240);
      throw new Error(`AIS Historical request failed (${response.status}) ${body}`);
    }

    return await response.json();
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function fetchHistoricalTrack(
  bounds: Bounds,
  fromMs: number,
  toMs: number
): Promise<KplerTrackPoint[]> {
  if (!KPLER_API_KEY || !KPLER_BASE_URL) {
    return [];
  }

  const key = trackCacheKey(bounds, fromMs, toMs);
  const cached = areaTrackCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const allRows: KplerTrackPoint[] = [];

  for (let page = 0; page < KPLER_AIS_MAX_PAGES; page += 1) {
    const offset = page * KPLER_AIS_PAGE_SIZE;
    const headers: Record<string, string> = {};
    const url = buildAisHistoricalUrl(bounds, fromMs, toMs, offset, KPLER_AIS_PAGE_SIZE);
    applyAuth(url, headers);

    const payload = await fetchJsonWithTimeout(url, headers);
    const rows = extractFeatureRows(payload)
      .map(normalizeTrackPoint)
      .filter((value): value is KplerTrackPoint => value != null);

    if (!rows.length) {
      break;
    }

    allRows.push(...rows);

    const counts = extractCollectionCounts(payload, rows.length);
    const knownReturned = counts.returned ?? rows.length;
    if (knownReturned < KPLER_AIS_PAGE_SIZE) {
      break;
    }

    if (counts.total != null && offset + rows.length >= counts.total) {
      break;
    }
  }

  const deduped = dedupeTrackPoints(allRows);

  areaTrackCache.set(key, {
    expiresAt: Date.now() + 5 * 60_000,
    data: deduped
  });

  return deduped;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const current = cursor;
      cursor += 1;
      if (current >= items.length) {
        return;
      }

      results[current] = await worker(items[current]);
    }
  });

  await Promise.all(runners);
  return results;
}

function classifyVesselType(vesselTypeRaw: string | undefined, dwt: number | undefined): VesselType {
  const text = vesselTypeRaw?.toLowerCase() ?? "";

  if (text.includes("lng") || text.includes("liquefied natural gas") || text.includes("gas carrier")) {
    return "LNG";
  }

  if (
    text.includes("crude") ||
    text.includes("vlcc") ||
    text.includes("suezmax") ||
    text.includes("aframax")
  ) {
    return "Crude";
  }

  if (text.includes("product") || text.includes("chemical")) {
    return "Product";
  }

  if (text.includes("tanker")) {
    return (dwt ?? 0) >= 85_000 ? "Crude" : "Product";
  }

  return "Other";
}

function extractMmsiFromVesselId(vesselId: string): string | undefined {
  const text = vesselId.trim();
  if (!text) {
    return undefined;
  }

  const mmsiPrefixed = text.match(/mmsi[_:-]?(\d{7,9})/i);
  if (mmsiPrefixed?.[1]) {
    return mmsiPrefixed[1];
  }

  const plainDigits = text.match(/^\d{9}$/);
  if (plainDigits?.[0]) {
    return plainDigits[0];
  }

  return undefined;
}

function fallbackVesselByIdentifier(vessels: Vessel[]): Map<string, Vessel> {
  const index = new Map<string, Vessel>();

  for (const vessel of vessels) {
    if (vessel.imo) {
      index.set(`imo:${vessel.imo}`, vessel);
    }

    if (vessel.id) {
      index.set(`id:${vessel.id}`, vessel);
    }

    const mmsi = extractMmsiFromVesselId(vessel.id);
    if (mmsi) {
      index.set(`mmsi:${mmsi}`, vessel);
      index.set(`id:mmsi_${mmsi}`, vessel);
      index.set(`id:${mmsi}`, vessel);
    }
  }

  return index;
}

function fallbackForPoint(point: KplerTrackPoint, index: Map<string, Vessel>): Vessel | undefined {
  if (point.imo) {
    const byImo = index.get(`imo:${point.imo}`);
    if (byImo) {
      return byImo;
    }
  }

  if (point.mmsi) {
    const byMmsi =
      index.get(`mmsi:${point.mmsi}`) ??
      index.get(`id:mmsi_${point.mmsi}`) ??
      index.get(`id:${point.mmsi}`);
    if (byMmsi) {
      return byMmsi;
    }
  }

  if (point.vesselUid) {
    const byUid = index.get(`id:${point.vesselUid}`);
    if (byUid) {
      return byUid;
    }
  }

  return index.get(`id:${point.vesselKey}`);
}

function vesselTypeFromContext(point: KplerTrackPoint, fallbackVessel?: Vessel): VesselType {
  const direct = classifyVesselType(point.vesselTypeRaw, point.dwt);
  if (direct !== "Other") {
    return direct;
  }

  if (fallbackVessel) {
    return fallbackVessel.type;
  }

  return "Other";
}

function vesselNameFromContext(point: KplerTrackPoint, fallbackVessel?: Vessel): string {
  if (point.vesselName) {
    return point.vesselName;
  }

  if (fallbackVessel?.name) {
    return fallbackVessel.name;
  }

  if (point.imo) {
    return `IMO ${point.imo}`;
  }

  if (point.mmsi) {
    return `MMSI ${point.mmsi}`;
  }

  return `Vessel ${point.vesselKey}`;
}

function vesselIdFromPoint(point: KplerTrackPoint): string {
  if (point.vesselUid) {
    return point.vesselUid;
  }
  if (point.mmsi) {
    return `mmsi_${point.mmsi}`;
  }
  if (point.imo) {
    return `imo_${point.imo}`;
  }
  return point.vesselKey;
}

function buildDateAxis(range: TrendRange): string[] {
  if (range === "24H") {
    const currentHourStart = utcHourStart(Date.now());
    return Array.from({ length: 24 }, (_, idx) => {
      const hourStart = currentHourStart - (23 - idx) * 3_600_000;
      return new Date(hourStart).toISOString().slice(0, 13) + ":00:00Z";
    });
  }

  const days = RANGE_TO_DAYS[range];
  const startUtc = utcDayStart(Date.now() - (days - 1) * DAY_MS);
  return Array.from({ length: days }, (_, idx) => {
    return new Date(startUtc + idx * DAY_MS).toISOString().slice(0, 10);
  });
}

function deriveTrendSeriesFromTrack(range: TrendRange, points: KplerTrackPoint[]): TrendPoint[] {
  const axis = buildDateAxis(range);
  const allowedDays = new Set(axis);
  const gulfBounds = toGulfBounds();

  const byDay = new Map<string, Map<string, KplerTrackPoint>>();

  for (const point of points) {
    const day =
      range === "24H"
        ? new Date(utcHourStart(point.timestampMs)).toISOString().slice(0, 13) + ":00:00Z"
        : point.timestamp.slice(0, 10);
    if (!allowedDays.has(day)) {
      continue;
    }

    if (!isInsideBounds(point, gulfBounds)) {
      continue;
    }

    const vesselMap = byDay.get(day) ?? new Map<string, KplerTrackPoint>();
    const existing = vesselMap.get(point.vesselKey);
    if (!existing || point.timestampMs < existing.timestampMs) {
      vesselMap.set(point.vesselKey, point);
    }

    byDay.set(day, vesselMap);
  }

  return axis.map((day) => {
    const dayPoints = byDay.get(day);
    let lngCount = 0;
    let crudeCount = 0;

    if (dayPoints) {
      for (const point of dayPoints.values()) {
        const type = vesselTypeFromContext(point);
        if (type === "LNG") {
          lngCount += 1;
        } else if (type === "Crude") {
          crudeCount += 1;
        }
      }
    }

    return {
      day,
      lngCount,
      crudeCount
    };
  });
}

function straitCrossing(prev: KplerTrackPoint, curr: KplerTrackPoint): boolean {
  if (!isInsideBounds(prev, STRAIT_QUERY_BOUNDS) && !isInsideBounds(curr, STRAIT_QUERY_BOUNDS)) {
    return false;
  }

  return true;
}

function deriveFlowRecordsFromTrack(
  kind: FlowKind,
  points: KplerTrackPoint[],
  fallbackVessels: Vessel[]
): FlowRecord[] {
  const gulfBounds = toGulfBounds();
  const fallbackIndex = fallbackVesselByIdentifier(fallbackVessels);

  const grouped = new Map<string, KplerTrackPoint[]>();

  for (const point of points) {
    const list = grouped.get(point.vesselKey) ?? [];
    list.push(point);
    grouped.set(point.vesselKey, list);
  }

  const entries: FlowRecord[] = [];
  const exits: FlowRecord[] = [];

  for (const [vesselKey, vesselTrack] of grouped) {
    vesselTrack.sort((a, b) => a.timestampMs - b.timestampMs);

    let latestEntryMs: number | null = null;

    for (let idx = 1; idx < vesselTrack.length; idx += 1) {
      const prev = vesselTrack[idx - 1];
      const curr = vesselTrack[idx];

      const prevInside = isInsideBounds(prev, gulfBounds);
      const currInside = isInsideBounds(curr, gulfBounds);
      if (prevInside === currInside) {
        continue;
      }

      if (!straitCrossing(prev, curr)) {
        continue;
      }

      const deltaLon = curr.lon - prev.lon;
      const fallback = fallbackForPoint(curr, fallbackIndex);

      if (!prevInside && currInside) {
        const inbound = deltaLon <= 0 || curr.lon <= STRAIT_GATE_LONGITUDE;
        if (!inbound) {
          continue;
        }

        latestEntryMs = curr.timestampMs;

        entries.push({
          id: `entry-${vesselKey}-${curr.timestampMs}`,
          timestamp: curr.timestamp,
          vesselName: vesselNameFromContext(curr, fallback),
          vesselId: vesselIdFromPoint(curr),
          imo: curr.imo ?? fallback?.imo ?? "",
          type: vesselTypeFromContext(curr, fallback),
          dwt: curr.dwt ?? fallback?.dwt ?? 0,
          flag: curr.flag ?? fallback?.flag ?? "--",
          lastPort: fallback?.lastPort ?? "--",
          destination: curr.destination ?? fallback?.destination ?? "--",
          speed: curr.speedKnots
        });
      }

      if (prevInside && !currInside) {
        const outbound = deltaLon >= 0 || curr.lon >= STRAIT_GATE_LONGITUDE;
        if (!outbound) {
          continue;
        }

        const daysInside =
          latestEntryMs != null
            ? Number(((curr.timestampMs - latestEntryMs) / DAY_MS).toFixed(1))
            : undefined;

        exits.push({
          id: `exit-${vesselKey}-${curr.timestampMs}`,
          timestamp: curr.timestamp,
          vesselName: vesselNameFromContext(curr, fallback),
          vesselId: vesselIdFromPoint(curr),
          imo: curr.imo ?? fallback?.imo ?? "",
          type: vesselTypeFromContext(curr, fallback),
          dwt: curr.dwt ?? fallback?.dwt ?? 0,
          flag: curr.flag ?? fallback?.flag ?? "--",
          lastPort: fallback?.lastPort ?? "--",
          destination: curr.destination ?? fallback?.destination ?? "--",
          speed: curr.speedKnots,
          daysInsideGulf: daysInside
        });
      }
    }
  }

  const byTimestampDesc = (a: FlowRecord, b: FlowRecord): number =>
    b.timestamp.localeCompare(a.timestamp);

  const selected = kind === "entry" ? entries : exits;
  return selected.sort(byTimestampDesc).slice(0, FLOW_MAX_ROWS);
}

async function fetchTrendTrackRange(range: TrendRange): Promise<KplerTrackPoint[]> {
  const bounds = toGulfBounds();
  const endMs = Date.now();
  const startMs =
    range === "24H"
      ? endMs - (24 * 3_600_000 - 1)
      : utcDayStart(endMs - (RANGE_TO_DAYS[range] - 1) * DAY_MS);
  const chunks = chunksForRange(startMs, endMs, TREND_MAX_DAYS_PER_REQUEST);

  const rows = await mapWithConcurrency(chunks, TREND_QUERY_CONCURRENCY, async (chunk) => {
    try {
      return await fetchHistoricalTrack(bounds, chunk.fromMs, chunk.toMs);
    } catch {
      return [] as KplerTrackPoint[];
    }
  });

  return dedupeTrackPoints(rows.flat());
}

async function fetchFlowTrackRange(): Promise<KplerTrackPoint[]> {
  const endMs = Date.now();
  const startMs = endMs - FLOW_LOOKBACK_DAYS * DAY_MS;

  const rows = await fetchHistoricalTrack(STRAIT_QUERY_BOUNDS, startMs, endMs);
  return dedupeTrackPoints(rows);
}

export function isKplerHistoricalConfigured(): boolean {
  return Boolean(KPLER_API_KEY && KPLER_BASE_URL);
}

export async function loadKplerTrendSeries(range: TrendRange): Promise<TrendPoint[]> {
  const cacheKey = `trend:${range}`;
  const cached = trendCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const points = await fetchTrendTrackRange(range);
  const series = deriveTrendSeriesFromTrack(range, points);

  trendCache.set(cacheKey, {
    expiresAt: Date.now() + TREND_CACHE_MS,
    data: series
  });

  return series;
}

async function getFlowSnapshot(fallbackVessels: Vessel[]): Promise<FlowSnapshot> {
  if (flowSnapshotCache && Date.now() - flowSnapshotCache.fetchedAt < FLOW_CACHE_MS) {
    return flowSnapshotCache;
  }

  if (inFlightFlowSnapshot) {
    return inFlightFlowSnapshot;
  }

  inFlightFlowSnapshot = (async () => {
    const points = await fetchFlowTrackRange();

    const snapshot: FlowSnapshot = {
      fetchedAt: Date.now(),
      entries: deriveFlowRecordsFromTrack("entry", points, fallbackVessels),
      exits: deriveFlowRecordsFromTrack("exit", points, fallbackVessels)
    };

    flowSnapshotCache = snapshot;
    return snapshot;
  })().finally(() => {
    inFlightFlowSnapshot = null;
  });

  return inFlightFlowSnapshot;
}

export async function loadKplerFlowRecords(
  kind: FlowKind,
  fallbackVessels: Vessel[]
): Promise<FlowRecord[]> {
  const snapshot = await getFlowSnapshot(fallbackVessels);
  return kind === "entry" ? snapshot.entries : snapshot.exits;
}
