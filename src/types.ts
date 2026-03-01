export type VesselType = "LNG" | "Crude" | "Product" | "Other";
export type VesselStatus = "Anchored" | "Underway" | "Moored";

export interface Vessel {
  id: string;
  name: string;
  imo: string;
  type: VesselType;
  dwt: number;
  flag: string;
  destination: string;
  eta: string;
  speed: number;
  status: VesselStatus;
  lastPort: string;
  lat: number;
  lon: number;
  updatedAt: string;
}

export interface TrendPoint {
  day: string;
  lngCount: number;
  crudeCount: number;
}

export type TrendRange = "24H" | "7D" | "30D" | "90D";

export interface FlowRecord {
  id: string;
  timestamp: string;
  vesselName: string;
  vesselId: string;
  imo: string;
  type: VesselType;
  dwt: number;
  flag: string;
  lastPort: string;
  destination: string;
  speed: number;
  daysInsideGulf?: number;
}

export type FlowKind = "entry" | "exit";

export interface MapFilters {
  types: VesselType[];
  status: VesselStatus | "ALL";
  minDwt: number;
  flag: string;
  destination: string;
  includeGulfOfOman: boolean;
}
