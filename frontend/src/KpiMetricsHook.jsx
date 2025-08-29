import React from "react";
import { AlertTriangle, Bell, MapPinned, Clock3 } from "lucide-react";

export function useKpiMetrics(apiBase) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [data, setData] = React.useState(null);

  const fetchMetrics = async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${apiBase}/api/metrics`);
      const json = await res.json();
      setData(json);
    } catch (e) {
      setError(e?.message || 'Failed to load metrics');
    } finally { setLoading(false); }
  };

  React.useEffect(() => { fetchMetrics(); }, []);
  return { loading, error, data, reload: fetchMetrics };
}

export function KpiRow({ apiBase }) {
  const { loading, error, data } = useKpiMetrics(apiBase);
  const items = [
    { label: "Total Violations", value: data?.overall?.total ?? '—', icon: AlertTriangle },
    { label: "New Today", value: data?.overall?.new_today ?? '—', icon: Bell },
    { label: "High-Risk Props", value: '—', icon: MapPinned },
    { label: "Avg Resolution", value: '—', icon: Clock3 },
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {items.map((k) => (
        <div key={k.label} className="rounded-2xl shadow-sm border p-5 flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-gray-100"><k.icon className="w-5 h-5" /></div>
          <div>
            <div className="text-sm text-gray-600">{k.label}</div>
            <div className="text-2xl font-semibold mt-1">{loading ? '…' : k.value}</div>
          </div>
        </div>
      ))}
      {error && <div className="col-span-full text-sm text-red-600">{error}</div>}
    </div>
  );
}
