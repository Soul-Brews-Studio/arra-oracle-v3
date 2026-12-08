import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClusterMeta, MapDocument, NebulaMeta } from 'knowledge-map-3d';
import {
  getMap,
  getMap3d,
  getOracles,
  getStats,
} from '../api/oracle';
import type { MapDocument as ApiMapDocument, Stats } from '../api/oracle';
import { buildPlanetsGraph } from '../lib/planets';

export interface UsePlanetsData {
  documents: MapDocument[];
  clusters: ClusterMeta[];
  nebulae: NebulaMeta[];
  stats: Stats | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  model: string | undefined;
  setModel: (m: string | undefined) => void;
}

const EMPTY_ORACLES = {
  projects: [],
  identities: [],
  total_projects: 0,
  total_identities: 0,
};

type Built = { documents: MapDocument[]; clusters: ClusterMeta[]; nebulae: NebulaMeta[]; stats: Stats | null };

// The last built scene per model, kept for the life of the tab. Coming back to Planets (another tab, Back) used to
// read 52 MB of map JSON again and rebuild 413 clusters over 50,000 documents before drawing anything: seconds of
// black canvas (Nat, 2026-12-07). Now it draws the kept scene at once; reload() still fetches fresh.
const built = new Map<string, Built>();
const keyOf = (model?: string) => model ?? 'default';

export function usePlanetsData(initialModel?: string): UsePlanetsData {
  const kept = built.get(keyOf(initialModel));
  const [documents, setDocuments] = useState<MapDocument[]>(kept?.documents ?? []);
  const [clusters, setClusters] = useState<ClusterMeta[]>(kept?.clusters ?? []);
  const [nebulae, setNebulae] = useState<NebulaMeta[]>(kept?.nebulae ?? []);
  const [stats, setStats] = useState<Stats | null>(kept?.stats ?? null);
  const [loading, setLoading] = useState(!kept);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<string | undefined>(initialModel);
  const [tick, setTick] = useState(0);
  const reqId = useRef(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const id = ++reqId.current;
    const have = built.get(keyOf(model));
    if (have && tick === 0) {
      setDocuments(have.documents);
      setClusters(have.clusters);
      setNebulae(have.nebulae);
      setStats(have.stats);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    (async () => {
      try {
        let apiDocs: ApiMapDocument[];
        try {
          const map = await getMap3d(model);
          apiDocs = map.documents ?? [];
        } catch {
          const map2d = await getMap();
          apiDocs = (map2d.documents ?? []).map((d) => ({ ...d, z: 0 }));
        }

        const [oracles, statsResp] = await Promise.all([
          getOracles().catch(() => EMPTY_ORACLES),
          getStats().catch<Stats | null>(() => null),
        ]);

        if (id !== reqId.current) return;

        const graph = buildPlanetsGraph(
          apiDocs,
          oracles.projects,
          statsResp ?? undefined,
        );
        built.set(keyOf(model), { documents: graph.documents, clusters: graph.clusters, nebulae: graph.nebulae, stats: statsResp });
        setDocuments(graph.documents);
        setClusters(graph.clusters);
        setNebulae(graph.nebulae);
        setStats(statsResp);
        setLoading(false);
      } catch (e) {
        if (id !== reqId.current) return;
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      }
    })();
  }, [model, tick]);

  return {
    documents,
    clusters,
    nebulae,
    stats,
    loading,
    error,
    reload,
    model,
    setModel,
  };
}
