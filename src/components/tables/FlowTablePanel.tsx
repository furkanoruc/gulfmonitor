import { useEffect, useMemo, useRef, useState } from "react";
import type { FlowKind, FlowRecord, VesselType } from "../../types";

interface FlowTablePanelProps {
  kind: FlowKind;
  records: FlowRecord[];
  loading: boolean;
  awaitingExternalData: boolean;
  sourceLabel: string;
  onSelectVessel: (record: FlowRecord) => void;
}

interface TableFilters {
  type: VesselType | "ALL";
  minDwt: number;
  flag: string;
  destination: string;
}

const INITIAL_FILTERS: TableFilters = {
  type: "ALL",
  minDwt: 0,
  flag: "",
  destination: ""
};

function formatUtc(value: string): string {
  return new Date(value).toISOString().replace("T", " ").slice(0, 19);
}

function toCsv(records: FlowRecord[], kind: FlowKind): string {
  const headers = [
    "timestamp_utc",
    "vessel_name",
    "imo",
    "type",
    "dwt",
    "flag",
    "last_port",
    "destination",
    "speed_kn",
    ...(kind === "exit" ? ["days_inside_gulf"] : [])
  ];

  const lines = records.map((record) =>
    [
      record.timestamp,
      record.vesselName,
      record.imo,
      record.type,
      record.dwt,
      record.flag,
      record.lastPort,
      record.destination,
      record.speed,
      ...(kind === "exit" ? [record.daysInsideGulf ?? ""] : [])
    ]
      .map((value) => `"${String(value).replaceAll("\"", "\"\"")}"`)
      .join(",")
  );

  return [headers.join(","), ...lines].join("\n");
}

export function FlowTablePanel({
  kind,
  records,
  loading,
  awaitingExternalData,
  sourceLabel,
  onSelectVessel
}: FlowTablePanelProps) {
  const [filters, setFilters] = useState<TableFilters>(INITIAL_FILTERS);
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());
  const previousFirstRecordId = useRef<string | null>(null);

  useEffect(() => {
    if (!records.length) {
      return;
    }

    const nextFirstId = records[0].id;
    if (!previousFirstRecordId.current) {
      previousFirstRecordId.current = nextFirstId;
      return;
    }

    if (previousFirstRecordId.current !== nextFirstId) {
      const recent = records.slice(0, 4).map((record) => record.id);
      setHighlighted(new Set(recent));
      const id = window.setTimeout(() => setHighlighted(new Set()), 2_000);
      previousFirstRecordId.current = nextFirstId;
      return () => window.clearTimeout(id);
    }

    return undefined;
  }, [records]);

  const filtered = useMemo(() => {
    const flag = filters.flag.trim().toUpperCase();
    const destination = filters.destination.trim().toLowerCase();

    return records.filter((record) => {
      if (filters.type !== "ALL" && record.type !== filters.type) {
        return false;
      }
      if (record.dwt < filters.minDwt) {
        return false;
      }
      if (flag && !record.flag.includes(flag)) {
        return false;
      }
      if (destination && !record.destination.toLowerCase().includes(destination)) {
        return false;
      }
      return true;
    });
  }, [filters, records]);

  const destinationOptions = useMemo(() => {
    const values = new Set<string>();
    for (const record of records) {
      const value = record.destination.trim();
      if (value) {
        values.add(value);
      }
    }
    return Array.from(values).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const destinationListId = `destination-ais-${kind}`;

  const exportCsv = (): void => {
    const blob = new Blob([toCsv(filtered, kind)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${kind}-gulf-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="table-layout">
      <div className="table-toolbar">
        <div className="filter-row compact">
          <label>
            <span>Type</span>
            <select
              value={filters.type}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  type: event.target.value as TableFilters["type"]
                })
              }
            >
              <option value="ALL">ALL</option>
              <option value="LNG">LNG</option>
              <option value="Crude">Crude</option>
              <option value="Product">Product</option>
              <option value="Other">Other</option>
            </select>
          </label>

          <label>
            <span>Min DWT</span>
            <input
              type="number"
              value={filters.minDwt}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  minDwt: Number(event.target.value || 0)
                })
              }
            />
          </label>

          <label>
            <span>Flag</span>
            <input
              value={filters.flag}
              onChange={(event) =>
                setFilters({ ...filters, flag: event.target.value })
              }
              placeholder="e.g. LR"
            />
          </label>

          <label>
            <span>AIS Destination</span>
            <input
              list={destinationListId}
              value={filters.destination}
              onChange={(event) =>
                setFilters({ ...filters, destination: event.target.value })
              }
              placeholder="e.g. HOUSTON"
            />
            <datalist id={destinationListId}>
              {destinationOptions.map((destination) => (
                <option key={destination} value={destination} />
              ))}
            </datalist>
          </label>
        </div>

        <div className="table-toolbar-right">
          <button type="button" onClick={exportCsv}>
            Export CSV
          </button>
          <span>{loading ? "SYNC" : "LIVE"}</span>
          <span>{filtered.length} rows</span>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp UTC</th>
              <th>Vessel</th>
              <th>Type</th>
              <th>DWT</th>
              <th>Flag</th>
              <th>Last Port</th>
              <th>Destination</th>
              <th>Speed</th>
              {kind === "exit" ? <th>Days in Gulf</th> : null}
            </tr>
          </thead>
          <tbody>
            {filtered.map((record) => (
              <tr
                key={record.id}
                className={highlighted.has(record.id) ? "flash" : ""}
                onClick={() => onSelectVessel(record)}
              >
                <td>{formatUtc(record.timestamp)}</td>
                <td>{record.vesselName}</td>
                <td>{record.type}</td>
                <td>{record.dwt.toLocaleString()}</td>
                <td>{record.flag}</td>
                <td>{record.lastPort}</td>
                <td>{record.destination}</td>
                <td>{record.speed.toFixed(1)}</td>
                {kind === "exit" ? <td>{record.daysInsideGulf?.toFixed(1)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="table-meta">
        <span>
          {kind === "entry"
            ? "Geo-fence rule: Strait of Hormuz inbound crossing"
            : "Geo-fence rule: Strait of Hormuz outbound crossing"}
        </span>
        <span>{sourceLabel}</span>
        {awaitingExternalData ? (
          <span className="pending-data">External {kind} feed pending (mock mode active)</span>
        ) : (
          <span>External {kind} feed active</span>
        )}
      </div>
    </div>
  );
}
