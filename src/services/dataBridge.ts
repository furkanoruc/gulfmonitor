import { buildFlowRecords, buildMockVessels, buildTrendSeries } from "../data/mock";
import type { FlowRecord, TrendPoint, TrendRange, Vessel } from "../types";
import {
  isKplerHistoricalConfigured,
  loadKplerFlowRecords,
  loadKplerTrendSeries
} from "./kplerHistorical";

const API_BASE = import.meta.env.VITE_GMI_API_BASE?.trim();
const TREND_ENDPOINT = import.meta.env.VITE_GMI_TREND_ENDPOINT ?? "/trend";
const ENTRIES_ENDPOINT = import.meta.env.VITE_GMI_ENTRIES_ENDPOINT ?? "/entries";
const EXITS_ENDPOINT = import.meta.env.VITE_GMI_EXITS_ENDPOINT ?? "/exits";
const VESSELS_ENDPOINT = import.meta.env.VITE_GMI_VESSELS_ENDPOINT ?? "/vessels";

export type DataMode = "mock" | "api" | "kpler_historical";

async function fetchJSON<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Request failed ${response.status}`);
    }

    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function isExternalDataConfigured(): boolean {
  return Boolean(API_BASE);
}

export function getDataMode(): DataMode {
  if (isKplerHistoricalConfigured()) {
    return "kpler_historical";
  }

  if (API_BASE) {
    return "api";
  }

  return "mock";
}

export function getDataModeLabel(): string {
  const mode = getDataMode();
  if (mode === "kpler_historical") {
    return "DATA MODE KPLER HISTORICAL";
  }
  if (mode === "api") {
    return "DATA MODE API";
  }
  return "DATA MODE MOCK";
}

export async function loadVessels(includeGulfOfOman: boolean): Promise<Vessel[]> {
  if (!API_BASE) {
    return buildMockVessels(5_200, includeGulfOfOman);
  }

  try {
    const url = `${API_BASE}${VESSELS_ENDPOINT}?includeGulfOfOman=${includeGulfOfOman}`;
    return await fetchJSON<Vessel[]>(url);
  } catch {
    return buildMockVessels(5_200, includeGulfOfOman);
  }
}

export async function loadTrendSeries(range: TrendRange): Promise<TrendPoint[]> {
  if (isKplerHistoricalConfigured()) {
    try {
      return await loadKplerTrendSeries(range);
    } catch {
      return buildTrendSeries(range);
    }
  }

  if (!API_BASE) {
    return buildTrendSeries(range);
  }

  try {
    const url = `${API_BASE}${TREND_ENDPOINT}?range=${range}`;
    return await fetchJSON<TrendPoint[]>(url);
  } catch {
    return buildTrendSeries(range);
  }
}

export async function loadEntries(vessels: Vessel[]): Promise<FlowRecord[]> {
  if (isKplerHistoricalConfigured()) {
    try {
      return await loadKplerFlowRecords("entry", vessels);
    } catch {
      return buildFlowRecords("entry", 80, vessels);
    }
  }

  if (!API_BASE) {
    return buildFlowRecords("entry", 80, vessels);
  }

  try {
    const url = `${API_BASE}${ENTRIES_ENDPOINT}`;
    return await fetchJSON<FlowRecord[]>(url);
  } catch {
    return buildFlowRecords("entry", 80, vessels);
  }
}

export async function loadExits(vessels: Vessel[]): Promise<FlowRecord[]> {
  if (isKplerHistoricalConfigured()) {
    try {
      return await loadKplerFlowRecords("exit", vessels);
    } catch {
      return buildFlowRecords("exit", 80, vessels);
    }
  }

  if (!API_BASE) {
    return buildFlowRecords("exit", 80, vessels);
  }

  try {
    const url = `${API_BASE}${EXITS_ENDPOINT}`;
    return await fetchJSON<FlowRecord[]>(url);
  } catch {
    return buildFlowRecords("exit", 80, vessels);
  }
}
