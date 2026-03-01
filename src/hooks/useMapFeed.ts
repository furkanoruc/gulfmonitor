import { useEffect, useMemo, useState } from "react";
import { nudgeMockVessels } from "../data/mock";
import { isExternalDataConfigured, loadVessels } from "../services/dataBridge";
import type { Vessel } from "../types";

interface MapFeedState {
  vessels: Vessel[];
  loading: boolean;
  lastUpdated: string;
}

export function useMapFeed(includeGulfOfOman: boolean): MapFeedState {
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>(new Date().toISOString());

  useEffect(() => {
    let cancelled = false;

    const pull = async (): Promise<void> => {
      const next = await loadVessels(includeGulfOfOman);
      if (cancelled) {
        return;
      }

      setVessels(next);
      setLastUpdated(new Date().toISOString());
      setLoading(false);
    };

    void pull();
    const id = window.setInterval(() => {
      void pull();
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [includeGulfOfOman]);

  useEffect(() => {
    if (isExternalDataConfigured()) {
      return undefined;
    }

    const id = window.setInterval(() => {
      setVessels((prev) => nudgeMockVessels(prev, includeGulfOfOman));
      setLastUpdated(new Date().toISOString());
    }, 5_000);

    return () => {
      window.clearInterval(id);
    };
  }, [includeGulfOfOman]);

  return useMemo(
    () => ({
      vessels,
      loading,
      lastUpdated
    }),
    [lastUpdated, loading, vessels]
  );
}
