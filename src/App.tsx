import { useEffect, useMemo, useRef, useState } from "react";
import { MarineTrafficEmbedPanel } from "./components/map/MarineTrafficEmbedPanel";
import { Panel } from "./components/panel/Panel";
import { FlowTablePanel } from "./components/tables/FlowTablePanel";
import { TrendPanel } from "./components/trends/TrendPanel";
import { VesselDrawer } from "./components/vessel/VesselDrawer";
import { useMapFeed } from "./hooks/useMapFeed";
import {
  getDataMode,
  getDataModeLabel,
  loadEntries,
  loadExits,
  loadTrendSeries
} from "./services/dataBridge";
import type { FlowRecord, TrendPoint, TrendRange, Vessel } from "./types";

function formatUtc(value: string): string {
  return new Date(value).toISOString().replace("T", " ").slice(0, 19);
}

function fallbackFromRecord(record: FlowRecord): Vessel {
  return {
    id: record.vesselId,
    name: record.vesselName,
    imo: record.imo,
    type: record.type,
    dwt: record.dwt,
    flag: record.flag,
    destination: record.destination,
    eta: record.timestamp,
    speed: record.speed,
    status: "Underway",
    lastPort: record.lastPort,
    lat: 0,
    lon: 0,
    updatedAt: record.timestamp
  };
}

export function App() {
  const mapFeedMode = import.meta.env.VITE_GMI_API_BASE?.trim() ? "MAP FEED API" : "MAP FEED MOCK";
  const [selectedVessel, setSelectedVessel] = useState<Vessel | null>(null);
  const [trendRange, setTrendRange] = useState<TrendRange>("90D");

  const [trendData, setTrendData] = useState<TrendPoint[]>([]);
  const [entries, setEntries] = useState<FlowRecord[]>([]);
  const [exits, setExits] = useState<FlowRecord[]>([]);

  const [trendLoading, setTrendLoading] = useState(true);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [exitsLoading, setExitsLoading] = useState(true);

  const dataMode = getDataMode();
  const { vessels, lastUpdated } = useMapFeed(false);

  const vesselIndex = useMemo(() => {
    return new Map(vessels.map((vessel) => [vessel.id, vessel]));
  }, [vessels]);

  const vesselsRef = useRef(vessels);
  useEffect(() => {
    vesselsRef.current = vessels;
  }, [vessels]);

  useEffect(() => {
    let cancelled = false;

    const pullTrend = async (): Promise<void> => {
      setTrendLoading(true);
      const result = await loadTrendSeries(trendRange);
      if (cancelled) {
        return;
      }
      setTrendData(result);
      setTrendLoading(false);
    };

    void pullTrend();
    const id = window.setInterval(() => {
      void pullTrend();
    }, 3_600_000);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [trendRange]);

  useEffect(() => {
    let cancelled = false;

    const pullFlows = async (): Promise<void> => {
      const source = vesselsRef.current;
      if (!source.length && dataMode === "mock") {
        return;
      }

      setEntriesLoading(true);
      setExitsLoading(true);

      const [nextEntries, nextExits] = await Promise.all([
        loadEntries(source),
        loadExits(source)
      ]);

      if (cancelled) {
        return;
      }

      setEntries(nextEntries);
      setExits(nextExits);
      setEntriesLoading(false);
      setExitsLoading(false);
    };

    void pullFlows();
    const id = window.setInterval(() => {
      void pullFlows();
    }, dataMode === "kpler_historical" ? 2 * 60_000 : 20_000);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [dataMode, vessels.length]);

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        return;
      }

      const map: Record<string, string> = {
        "1": "map-panel",
        "2": "trend-panel",
        "3": "entry-panel",
        "4": "exit-panel"
      };
      const panelId = map[event.key];
      if (!panelId) {
        return;
      }

      const panel = document.querySelector<HTMLElement>(`[data-panel-id='${panelId}']`);
      panel?.focus();
      panel?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="app-shell">
      <header className="platform-header">
        <div>
          <h1>Gulf Maritime Intelligence</h1>
          <p>Real-time institutional monitoring | Persian Gulf + Strait of Hormuz</p>
        </div>
        <div className="header-stats">
          <span>{getDataModeLabel()}</span>
          <span>{mapFeedMode}</span>
          <span>{vessels.length.toLocaleString()} active tracks</span>
          <span>UTC {formatUtc(lastUpdated)}</span>
          <span>Shortcuts 1/2/3/4 jump panels</span>
        </div>
      </header>

      <main className="quad-grid">
        <Panel
          title="Live Maritime View"
          subtitle="MarineTraffic embed | Strait of Hormuz focus"
          panelId="map-panel"
          rightSlot={<span className="panel-badge">Panel 1</span>}
        >
          <MarineTrafficEmbedPanel />
        </Panel>

        <Panel
          title="LNG & Crude Carrier Count"
          subtitle="24H hourly | 7D/30D/90D daily | UTC"
          panelId="trend-panel"
          rightSlot={<span className="panel-badge">Panel 2</span>}
        >
          <TrendPanel
            data={trendData}
            range={trendRange}
            loading={trendLoading}
            awaitingExternalData={dataMode === "mock"}
            sourceLabel={
              dataMode === "kpler_historical" ? "Kpler AIS Historical (Derived)" : "App Feed"
            }
            onRangeChange={setTrendRange}
          />
        </Panel>

        <Panel
          title="Latest Commercial Entries"
          subtitle="Inbound Strait of Hormuz crossings"
          panelId="entry-panel"
          rightSlot={<span className="panel-badge">Panel 3</span>}
        >
          <FlowTablePanel
            kind="entry"
            records={entries}
            loading={entriesLoading}
            awaitingExternalData={dataMode === "mock"}
            sourceLabel={
              dataMode === "kpler_historical" ? "Kpler AIS Historical (Derived)" : "App Feed"
            }
            onSelectVessel={(record) =>
              setSelectedVessel(vesselIndex.get(record.vesselId) ?? fallbackFromRecord(record))
            }
          />
        </Panel>

        <Panel
          title="Latest Commercial Exits"
          subtitle="Outbound Strait of Hormuz crossings"
          panelId="exit-panel"
          rightSlot={<span className="panel-badge">Panel 4</span>}
        >
          <FlowTablePanel
            kind="exit"
            records={exits}
            loading={exitsLoading}
            awaitingExternalData={dataMode === "mock"}
            sourceLabel={
              dataMode === "kpler_historical" ? "Kpler AIS Historical (Derived)" : "App Feed"
            }
            onSelectVessel={(record) =>
              setSelectedVessel(vesselIndex.get(record.vesselId) ?? fallbackFromRecord(record))
            }
          />
        </Panel>
      </main>

      <VesselDrawer vessel={selectedVessel} onClose={() => setSelectedVessel(null)} />
    </div>
  );
}
