import type { Vessel } from "../../types";

interface VesselDrawerProps {
  vessel: Vessel | null;
  onClose: () => void;
}

function formatUtc(value: string): string {
  return new Date(value).toISOString().replace("T", " ").slice(0, 19);
}

export function VesselDrawer({ vessel, onClose }: VesselDrawerProps) {
  if (!vessel) {
    return null;
  }

  return (
    <aside className="vessel-drawer" aria-label="Vessel profile drawer">
      <div className="vessel-drawer-header">
        <h3>{vessel.name}</h3>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="vessel-grid">
        <span>IMO</span>
        <span>{vessel.imo}</span>
        <span>Type</span>
        <span>{vessel.type}</span>
        <span>DWT</span>
        <span>{vessel.dwt.toLocaleString()}</span>
        <span>Flag</span>
        <span>{vessel.flag}</span>
        <span>Status</span>
        <span>{vessel.status}</span>
        <span>Speed</span>
        <span>{vessel.speed.toFixed(1)} kn</span>
        <span>Destination</span>
        <span>{vessel.destination}</span>
        <span>ETA UTC</span>
        <span>{formatUtc(vessel.eta)}</span>
        <span>Last Port</span>
        <span>{vessel.lastPort}</span>
        <span>Position</span>
        <span>
          {vessel.lat.toFixed(4)}, {vessel.lon.toFixed(4)}
        </span>
        <span>Last AIS Update</span>
        <span>{formatUtc(vessel.updatedAt)}</span>
      </div>
    </aside>
  );
}
