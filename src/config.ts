import type { MapFilters, TrendRange, VesselType } from "./types";

export const VESSEL_COLORS: Record<VesselType, string> = {
  LNG: "#00e6ff",
  Crude: "#ff9d00",
  Product: "#ffe866",
  Other: "#7d8794"
};

export const CORE_GULF_BOUNDS: [[number, number], [number, number]] = [
  [47.2, 22.9],
  [57.8, 30.8]
];

export const GULF_WITH_OMAN_BOUNDS: [[number, number], [number, number]] = [
  [47.2, 20.0],
  [61.5, 30.8]
];

export const DEFAULT_MAP_FILTERS: MapFilters = {
  types: ["LNG", "Crude", "Product", "Other"],
  status: "ALL",
  minDwt: 0,
  flag: "",
  destination: "",
  includeGulfOfOman: false
};

export const TREND_RANGES: TrendRange[] = ["24H", "7D", "30D", "90D"];

export const RANGE_TO_DAYS: Record<TrendRange, number> = {
  "24H": 1,
  "7D": 7,
  "30D": 30,
  "90D": 90
};
