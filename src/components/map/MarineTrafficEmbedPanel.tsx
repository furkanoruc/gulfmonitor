import { useEffect, useMemo, useState } from "react";

const DEFAULT_SOH_EMBED_URL =
  "https://www.marinetraffic.com/en/ais/embed/zoom:8/centery:26.29/centerx:56.34/maptype:1/shownames:false/showmenu:false";

function parseTokenNumber(path: string, token: string): number | undefined {
  const match = path.match(new RegExp(`${token}:(-?\\d+(?:\\.\\d+)?)`, "i"));
  if (!match?.[1]) {
    return undefined;
  }
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toEmbedPath(url: URL): string {
  const path = `${url.pathname}${url.hash}${url.search}`;
  const centerX = parseTokenNumber(path, "centerx");
  const centerY = parseTokenNumber(path, "centery");
  const zoom = parseTokenNumber(path, "zoom");

  if (centerX == null || centerY == null) {
    return DEFAULT_SOH_EMBED_URL;
  }

  const safeZoom = clamp(Math.round(zoom ?? 8), 2, 17);
  return `https://www.marinetraffic.com/en/ais/embed/zoom:${safeZoom}/centery:${centerY}/centerx:${centerX}/maptype:1/shownames:false/showmenu:false`;
}

function normalizeMarineTrafficUrl(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) {
    return DEFAULT_SOH_EMBED_URL;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      if (parsed.pathname.includes("/en/ais/embed/")) {
        return parsed.toString();
      }

      if (parsed.pathname.includes("/en/ais/home/")) {
        return toEmbedPath(parsed);
      }

      return DEFAULT_SOH_EMBED_URL;
    }
  } catch {
    return DEFAULT_SOH_EMBED_URL;
  }

  return DEFAULT_SOH_EMBED_URL;
}

export function MarineTrafficEmbedPanel() {
  const [loaded, setLoaded] = useState(false);
  const [showFallback, setShowFallback] = useState(false);

  const embedUrl = useMemo(() => {
    return normalizeMarineTrafficUrl(import.meta.env.VITE_GMI_MARINETRAFFIC_EMBED_URL);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setShowFallback(true);
    }, 5_000);

    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="marine-traffic-layout">
      <div className="marine-traffic-toolbar">
        <span>Source MarineTraffic.com</span>
        <span>Focus Strait of Hormuz</span>
        <a href={embedUrl} target="_blank" rel="noreferrer">
          Open native view
        </a>
      </div>
      <div className="marine-traffic-frame-wrap">
        <iframe
          className="marine-traffic-frame"
          src={embedUrl}
          title="MarineTraffic Strait of Hormuz"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setLoaded(true)}
        />
        {showFallback && !loaded ? (
          <div className="marine-traffic-fallback">
            <p>
              Embed may be blocked by MarineTraffic frame policy in this browser. Use{" "}
              <a href={embedUrl} target="_blank" rel="noreferrer">
                Open native view
              </a>
              .
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
