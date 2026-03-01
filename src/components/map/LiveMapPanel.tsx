import { useEffect, useMemo, useRef } from "react";
import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
  type StyleSpecification
} from "maplibre-gl";
import {
  CORE_GULF_BOUNDS,
  GULF_WITH_OMAN_BOUNDS,
  VESSEL_COLORS
} from "../../config";
import type { MapFilters, Vessel } from "../../types";

const MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
      ],
      tileSize: 256,
      attribution: "Esri"
    },
    labels: {
      type: "raster",
      tiles: ["https://a.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "Carto"
    }
  },
  layers: [
    {
      id: "satellite",
      type: "raster",
      source: "satellite",
      paint: {
        "raster-brightness-min": 0.14,
        "raster-brightness-max": 0.48,
        "raster-contrast": 0.3,
        "raster-saturation": -0.75,
        "raster-opacity": 0.95
      }
    },
    {
      id: "labels",
      type: "raster",
      source: "labels",
      paint: {
        "raster-opacity": 0.88
      }
    }
  ]
};

function vesselToFeature(vessel: Vessel): GeoJSON.Feature<GeoJSON.Point> {
  return {
    type: "Feature",
    geometry: {
      type: "Point",
      coordinates: [vessel.lon, vessel.lat]
    },
    properties: {
      id: vessel.id,
      name: vessel.name,
      type: vessel.type,
      dwt: vessel.dwt,
      status: vessel.status,
      speed: vessel.speed,
      flag: vessel.flag,
      destination: vessel.destination,
      eta: vessel.eta,
      lastPort: vessel.lastPort,
      imo: vessel.imo
    }
  };
}

function toGeoJSON(vessels: Vessel[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: vessels.map(vesselToFeature)
  };
}

function inBounds(vessel: Vessel, includeGulfOfOman: boolean): boolean {
  const bounds = includeGulfOfOman ? GULF_WITH_OMAN_BOUNDS : CORE_GULF_BOUNDS;
  const [[minLon, minLat], [maxLon, maxLat]] = bounds;
  return (
    vessel.lon >= minLon &&
    vessel.lon <= maxLon &&
    vessel.lat >= minLat &&
    vessel.lat <= maxLat
  );
}

function applyFilters(vessels: Vessel[], filters: MapFilters): Vessel[] {
  const normalizedFlag = filters.flag.trim().toUpperCase();
  const normalizedDestination = filters.destination.trim().toLowerCase();

  return vessels.filter((vessel) => {
    if (!inBounds(vessel, filters.includeGulfOfOman)) {
      return false;
    }
    if (!filters.types.includes(vessel.type)) {
      return false;
    }
    if (filters.status !== "ALL" && vessel.status !== filters.status) {
      return false;
    }
    if (vessel.dwt < filters.minDwt) {
      return false;
    }
    if (normalizedFlag && !vessel.flag.includes(normalizedFlag)) {
      return false;
    }
    if (
      normalizedDestination &&
      !vessel.destination.toLowerCase().includes(normalizedDestination)
    ) {
      return false;
    }
    return true;
  });
}

function formatUtc(value: string): string {
  return new Date(value).toISOString().replace("T", " ").slice(0, 16);
}

interface LiveMapPanelProps {
  vessels: Vessel[];
  loading: boolean;
  lastUpdated: string;
  filters: MapFilters;
  onFiltersChange: (next: MapFilters) => void;
  onSelectVessel: (vessel: Vessel) => void;
}

export function LiveMapPanel({
  vessels,
  loading,
  lastUpdated,
  filters,
  onFiltersChange,
  onSelectVessel
}: LiveMapPanelProps) {
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const vesselIndexRef = useRef<Map<string, Vessel>>(new Map());
  const onSelectVesselRef = useRef(onSelectVessel);

  const vesselIndex = useMemo(() => {
    return new Map(vessels.map((vessel) => [vessel.id, vessel]));
  }, [vessels]);

  const filteredVessels = useMemo(() => {
    return applyFilters(vessels, filters);
  }, [filters, vessels]);

  useEffect(() => {
    vesselIndexRef.current = vesselIndex;
  }, [vesselIndex]);

  useEffect(() => {
    onSelectVesselRef.current = onSelectVessel;
  }, [onSelectVessel]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return;
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: MAP_STYLE,
      center: [53.8, 26.2],
      zoom: 5,
      minZoom: 3.5,
      maxZoom: 11,
      attributionControl: false
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");

    map.on("load", () => {
      map.addSource("vessels", {
        type: "geojson",
        data: toGeoJSON(filteredVessels)
      });

      map.addLayer({
        id: "vessel-points",
        type: "circle",
        source: "vessels",
        paint: {
          "circle-color": [
            "match",
            ["get", "type"],
            "LNG",
            VESSEL_COLORS.LNG,
            "Crude",
            VESSEL_COLORS.Crude,
            "Product",
            VESSEL_COLORS.Product,
            VESSEL_COLORS.Other
          ],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.6, 7, 5.4, 10, 8.2],
          "circle-opacity": 0.9,
          "circle-stroke-color": "#020b0d",
          "circle-stroke-width": 0.9
        }
      });

      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: "vessel-tooltip"
      });
      popupRef.current = popup;

      map.on("mousemove", "vessel-points", (event) => {
        const feature = event.features?.[0];
        if (!feature || !feature.properties) {
          return;
        }

        map.getCanvas().style.cursor = "pointer";
        popup
          .setLngLat((feature.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<div class="tooltip-grid">` +
              `<span>${feature.properties.name}</span><span>${feature.properties.type}</span>` +
              `<span>IMO ${feature.properties.imo}</span><span>DWT ${Number(feature.properties.dwt).toLocaleString()}</span>` +
              `<span>FLAG ${feature.properties.flag}</span><span>${feature.properties.status}</span>` +
              `<span>DST ${feature.properties.destination}</span><span>SPD ${feature.properties.speed} kn</span>` +
              `<span>ETA ${formatUtc(feature.properties.eta)}</span><span>PORT ${feature.properties.lastPort}</span>` +
              `</div>`
          )
          .addTo(map);
      });

      map.on("mouseleave", "vessel-points", () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });

      map.on("click", "vessel-points", (event) => {
        const feature = event.features?.[0];
        const id = feature?.properties?.id;
        if (!id) {
          return;
        }

        const vessel = vesselIndexRef.current.get(id);
        if (vessel) {
          onSelectVesselRef.current(vessel);
        }
      });
    });

    mapRef.current = map;

    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const bounds = filters.includeGulfOfOman ? GULF_WITH_OMAN_BOUNDS : CORE_GULF_BOUNDS;
    map.fitBounds(bounds, { padding: 30, duration: 450 });
  }, [filters.includeGulfOfOman]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const source = map.getSource("vessels") as GeoJSONSource | undefined;
    source?.setData(toGeoJSON(filteredVessels));
  }, [filteredVessels]);

  const toggleType = (type: Vessel["type"]): void => {
    const hasType = filters.types.includes(type);
    const nextTypes = hasType
      ? filters.types.filter((value) => value !== type)
      : [...filters.types, type];

    onFiltersChange({
      ...filters,
      types: nextTypes.length ? nextTypes : [type]
    });
  };

  return (
    <div className="map-panel-layout">
      <div className="map-toolbar">
        <div className="filter-row">
          {(["LNG", "Crude", "Product", "Other"] as Vessel["type"][]).map((type) => (
            <label className="chip" key={type}>
              <input
                checked={filters.types.includes(type)}
                onChange={() => toggleType(type)}
                type="checkbox"
              />
              <span>{type}</span>
            </label>
          ))}
        </div>

        <div className="filter-row compact">
          <label>
            <span>Status</span>
            <select
              value={filters.status}
              onChange={(event) =>
                onFiltersChange({
                  ...filters,
                  status: event.target.value as MapFilters["status"]
                })
              }
            >
              <option value="ALL">ALL</option>
              <option value="Underway">Underway</option>
              <option value="Anchored">Anchored</option>
              <option value="Moored">Moored</option>
            </select>
          </label>

          <label>
            <span>Min DWT</span>
            <input
              type="number"
              value={filters.minDwt}
              onChange={(event) =>
                onFiltersChange({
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
                onFiltersChange({ ...filters, flag: event.target.value })
              }
              placeholder="e.g. PA"
            />
          </label>

          <label>
            <span>Destination</span>
            <input
              value={filters.destination}
              onChange={(event) =>
                onFiltersChange({ ...filters, destination: event.target.value })
              }
              placeholder="country or port"
            />
          </label>

          <label className="toggle">
            <span>Gulf of Oman</span>
            <input
              checked={filters.includeGulfOfOman}
              type="checkbox"
              onChange={(event) =>
                onFiltersChange({
                  ...filters,
                  includeGulfOfOman: event.target.checked
                })
              }
            />
          </label>
        </div>

        <div className="stats-row">
          <span>{loading ? "SYNCING AIS" : "AIS LIVE"}</span>
          <span>{filteredVessels.length.toLocaleString()} vessels in view</span>
          <span>Updated {formatUtc(lastUpdated)} UTC</span>
        </div>
      </div>

      <div className="map-canvas" ref={mapContainerRef} />
    </div>
  );
}
