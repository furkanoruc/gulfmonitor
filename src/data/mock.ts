import {
  CORE_GULF_BOUNDS,
  GULF_WITH_OMAN_BOUNDS,
  RANGE_TO_DAYS
} from "../config";
import type { FlowKind, FlowRecord, TrendPoint, TrendRange, Vessel, VesselType } from "../types";

const FLAGS = ["PA", "LR", "MH", "MT", "SG", "NO", "GB", "AE", "QA", "KW", "BH", "OM"];
const LAST_PORTS = [
  "Ras Laffan",
  "Fujairah",
  "Mina Al Ahmadi",
  "Basrah Oil Terminal",
  "Kharg Island",
  "Jebel Ali",
  "Duqm",
  "Shuaiba",
  "Das Island"
];
const DESTINATIONS = [
  "Singapore",
  "Rotterdam",
  "Ningbo",
  "Daesan",
  "Sikka",
  "Yokohama",
  "Houston",
  "Augusta",
  "Sohar",
  "Qingdao"
];

const VESSEL_NAME_PARTS_A = [
  "Gulf",
  "Orion",
  "North",
  "Atlas",
  "Seaborn",
  "Horizon",
  "Phoenix",
  "Oceanic",
  "Eternal",
  "Mariner"
];
const VESSEL_NAME_PARTS_B = [
  "Spirit",
  "Voyager",
  "Crown",
  "Pioneer",
  "Wave",
  "Navigator",
  "Shield",
  "Arrow",
  "Falcon",
  "Aurora"
];

const STATUSES: Vessel["status"][] = ["Anchored", "Underway", "Moored"];

function random(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function generateImo(): string {
  const value = Math.floor(random(9_000_000, 9_999_999));
  return String(value);
}

function vesselTypeFromRoll(): VesselType {
  const roll = Math.random();
  if (roll < 0.22) {
    return "LNG";
  }
  if (roll < 0.58) {
    return "Crude";
  }
  if (roll < 0.86) {
    return "Product";
  }
  return "Other";
}

function dwtByType(type: VesselType): number {
  switch (type) {
    case "LNG":
      return Math.round(random(65_000, 175_000));
    case "Crude":
      return Math.round(random(85_000, 320_000));
    case "Product":
      return Math.round(random(25_000, 85_000));
    case "Other":
      return Math.round(random(15_000, 70_000));
    default:
      return 0;
  }
}

function createName(index: number): string {
  const a = pick(VESSEL_NAME_PARTS_A);
  const b = pick(VESSEL_NAME_PARTS_B);
  return `${a} ${b} ${index + 1}`;
}

function boundsByScope(includeGulfOfOman: boolean): [[number, number], [number, number]] {
  return includeGulfOfOman ? GULF_WITH_OMAN_BOUNDS : CORE_GULF_BOUNDS;
}

export function buildMockVessels(count: number, includeGulfOfOman: boolean): Vessel[] {
  const [[minLon, minLat], [maxLon, maxLat]] = boundsByScope(includeGulfOfOman);

  return Array.from({ length: count }, (_, index) => {
    const type = vesselTypeFromRoll();
    const now = new Date();

    return {
      id: `v-${index + 1}`,
      name: createName(index),
      imo: generateImo(),
      type,
      dwt: dwtByType(type),
      flag: pick(FLAGS),
      destination: pick(DESTINATIONS),
      eta: new Date(now.getTime() + random(8, 220) * 3_600_000).toISOString(),
      speed: Number(random(0, 16).toFixed(1)),
      status: pick(STATUSES),
      lastPort: pick(LAST_PORTS),
      lat: Number(random(minLat, maxLat).toFixed(6)),
      lon: Number(random(minLon, maxLon).toFixed(6)),
      updatedAt: now.toISOString()
    };
  });
}

export function nudgeMockVessels(
  vessels: Vessel[],
  includeGulfOfOman: boolean
): Vessel[] {
  const [[minLon, minLat], [maxLon, maxLat]] = boundsByScope(includeGulfOfOman);

  return vessels.map((vessel) => {
    const speedShift = Number(random(-0.8, 0.8).toFixed(1));
    const latDelta = random(-0.03, 0.03);
    const lonDelta = random(-0.03, 0.03);

    return {
      ...vessel,
      speed: Math.max(0, Number((vessel.speed + speedShift).toFixed(1))),
      lat: Number(Math.min(maxLat, Math.max(minLat, vessel.lat + latDelta)).toFixed(6)),
      lon: Number(Math.min(maxLon, Math.max(minLon, vessel.lon + lonDelta)).toFixed(6)),
      status: vessel.speed < 0.6 ? "Anchored" : vessel.status,
      updatedAt: new Date().toISOString()
    };
  });
}

export function buildTrendSeries(range: TrendRange): TrendPoint[] {
  const nowMs = Date.now();

  if (range === "24H") {
    const currentHourStart = nowMs - (nowMs % 3_600_000);
    return Array.from({ length: 24 }, (_, index) => {
      const offset = 23 - index;
      const date = new Date(currentHourStart - offset * 3_600_000);

      const lngBase = 52 + Math.sin(index / 4) * 4;
      const crudeBase = 118 + Math.cos(index / 6) * 6;

      return {
        day: new Date(date).toISOString().slice(0, 13) + ":00:00Z",
        lngCount: Math.max(12, Math.round(lngBase + random(-2.2, 2.2))),
        crudeCount: Math.max(40, Math.round(crudeBase + random(-3.2, 3.2)))
      };
    });
  }

  const days = RANGE_TO_DAYS[range];
  const currentDayStart = Date.UTC(
    new Date(nowMs).getUTCFullYear(),
    new Date(nowMs).getUTCMonth(),
    new Date(nowMs).getUTCDate()
  );

  return Array.from({ length: days }, (_, index) => {
    const dayOffset = days - index - 1;
    const date = new Date(currentDayStart - dayOffset * 86_400_000);
    const lngBase = 52 + Math.sin(index / 7) * 9;
    const crudeBase = 118 + Math.cos(index / 11) * 16;

    return {
      day: date.toISOString().slice(0, 10),
      lngCount: Math.max(12, Math.round(lngBase + random(-3.8, 3.8))),
      crudeCount: Math.max(40, Math.round(crudeBase + random(-5.2, 5.2)))
    };
  });
}

function timestampForIndex(index: number): string {
  const now = Date.now();
  const minutesAgo = index * 7 + Math.floor(random(0, 6));
  return new Date(now - minutesAgo * 60_000).toISOString();
}

export function buildFlowRecords(kind: FlowKind, count: number, vessels: Vessel[]): FlowRecord[] {
  return Array.from({ length: count }, (_, index) => {
    const vessel = vessels[Math.floor(Math.random() * vessels.length)];

    return {
      id: `${kind}-${index}-${vessel.id}`,
      timestamp: timestampForIndex(index),
      vesselName: vessel.name,
      vesselId: vessel.id,
      imo: vessel.imo,
      type: vessel.type,
      dwt: vessel.dwt,
      flag: vessel.flag,
      lastPort: vessel.lastPort,
      destination: vessel.destination,
      speed: vessel.speed,
      daysInsideGulf:
        kind === "exit" ? Number(random(1.4, 26.7).toFixed(1)) : undefined
    };
  }).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}
