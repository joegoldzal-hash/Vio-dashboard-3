import React from "react";
import { Search, Bell, Filter, MapPinned, Database } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { KpiRow } from "./KpiMetricsHook.jsx";

const violationsOverTime = [
  { month: "Jan", count: 220 }, { month: "Feb", count: 480 }, { month: "Mar", count: 720 },
  { month: "Apr", count: 610 }, { month: "May", count: 700 }, { month: "Jun", count: 1220 },
  { month: "Jul", count: 680 }, { month: "Aug", count: 820 }, { month: "Sep", count: 760 },
  { month: "Oct", count: 590 }, { month: "Nov", count: 640 }, { month: "Dec", count: 700 },
];

const boroughs = ["All Boroughs", "Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];
const types = ["All Types", "Fire Safety", "Electrical", "Facade", "Plumbing", "Sanitation", "Elevator", "Boiler"];
const sources = [
  { key: "hpd_violations", label: "HPD – Housing Maintenance" },
  { key: "dob_violations", label: "DOB – Building Violations" },
  { key: "dob_safety_violations", label: "DOB – Safety (Devices)" },
];

function Filters({ onApply, source, setSource }) {
  const [borough, setBorough] = React.useState(boroughs[0]);
  const [type, setType] = React.useState(types[0]);
  const [openOnly, setOpenOnly] = React.useState(true);
  return (
    <div className="rounded-2xl border p-4">
      <div className="text-base font-semibold flex items-center gap-2 mb-3"><Filter className="w-4 h-4" /> Filters</div>
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="text-xs text-gray-600 flex items-center gap-2"><Database className="w-3.5 h-3.5"/> Source</div>
          <select className="w-full border rounded-xl px-3 py-2" value={source} onChange={(e) => setSource(e.target.value)}>
            {sources.map((s) => (<option key={s.key} value={s.key}>{s.label}</option>))}
          </select>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-gray-600">Borough</div>
          <select className="w-full border rounded-xl px-3 py-2" value={borough} onChange={(e) => setBorough(e.target.value)}>
            {boroughs.map((b) => (<option key={b}>{b}</option>))}
          </select>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-gray-600">Violation Type</div>
          <select className="w-full border rounded-xl px-3 py-2" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (<option key={t}>{t}</option>))}
          </select>
        </div>
        <div className="flex items-center justify-between">
          <div className="text-sm">Open violations only</div>
          <input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} />
        </div>
        <button className="w-full border rounded-xl px-3 py-2" onClick={() => onApply({ borough, type, openOnly })}>Apply</button>
      </div>
    </div>
  );
}

function FakeNYCMap() {
  return (
    <div className="h-80 w-full rounded-2xl bg-gradient-to-br from-emerald-50 via-amber-50 to-red-50 border flex items-center justify-center">
      <div className="text-sm text-gray-600 flex items-center gap-2">
        <MapPinned className="w-4 h-4" />
        Interactive NYC heatmap (placeholder)
      </div>
    </div>
  );
}

function ViolationsChart() {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={violationsOverTime} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="month" />
          <YAxis />
          <Tooltip />
          <Line type="monotone" dataKey="count" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ViolationsTable({ rows }) {
  return (
    <div className="overflow-hidden rounded-2xl border">
      <table className="w-full text-sm">
        <thead className="bg-gray-50">
          <tr className="text-left">
            <th className="px-4 py-3">ID</th>
            <th className="px-4 py-3">Issued</th>
            <th className="px-4 py-3">Address</th>
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Fine</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const id = r.violation_id || r.id || `${i}`;
            const date = r.issue_date || r.violation_date || r.inspection_date || r.issuedate || "";
            const address = `${r.house_number ?? ''} ${r.house_street ?? ''}`.trim();
            const status = r.status || r.violation_status || r.current_status || "";
            const type = r.violation_type || r.description || r.device_type || "";
            const fine = r.fine_amount ? `$${Number(r.fine_amount).toLocaleString()}` : "—";
            return (
              <tr key={id} className="border-t">
                <td className="px-4 py-3 font-mono">{id}</td>
                <td className="px-4 py-3">{date}</td>
                <td className="px-4 py-3">{address}</td>
                <td className="px-4 py-3">{type}</td>
                <td className="px-4 py-3">{status}</td>
                <td className="px-4 py-3">{fine}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function ViolationsDashboard() {
  const [query, setQuery] = React.useState("");
  const [filters, setFilters] = React.useState({ borough: boroughs[0], type: types[0], openOnly: true });
  const [source, setSource] = React.useState("hpd_violations");
  const [rows, setRows] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(null);

  const apiBase = (import.meta?.env?.VITE_API_BASE) || 'http://localhost:8000';

  const fetchRows = async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams();
      params.set('source', source);
      if (filters.borough !== 'All Boroughs') params.set('borough', filters.borough);
      if (filters.type !== 'All Types') params.set('violation_type', filters.type);
      if (filters.openOnly) params.set('status', 'OPEN');
      if (query) params.set('address_q', query);
      params.set('limit', '100');
      const res = await fetch(`${apiBase}/api/violations?${params.toString()}`);
      const json = await res.json();
      setRows(Array.isArray(json?.results) ? json.results : []);
    } catch (e) {
      setError(e?.message || 'Failed to load');
    } finally { setLoading(false); }
  };

  React.useEffect(() => { fetchRows(); }, []);
  React.useEffect(() => { fetchRows(); }, [filters, source]);

  const filteredRows = React.useMemo(() => {
    return rows.filter((r) => {
      const address = `${r.house_number ?? ''} ${r.house_street ?? ''}`.trim();
      const matchesQuery = !query || address.toLowerCase().includes(query.toLowerCase());
      return matchesQuery;
    });
  }, [rows, query]);

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="sticky top-0 z-10 bg-white border-b">
        <div className="max-w-7xl mx-auto flex items-center gap-3 p-4">
          <div className="text-2xl font-bold">NYC Property Violations</div>
          <div className="flex-1" />
          <div className="relative w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by address, owner, or BIN…" className="pl-9 rounded-2xl border w-full px-3 py-2" />
          </div>
          <button className="rounded-2xl border ml-2 p-2">
            <Bell className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* KPI Row */}
        <section className="lg:col-span-9">
          <KpiRow apiBase={apiBase} />
        </section>

        {/* Filters */}
        <aside className="lg:col-span-3 order-first lg:order-none">
          <Filters onApply={setFilters} source={source} setSource={setSource} />
        </aside>

        {/* Map & Chart & Table */}
        <section className="lg:col-span-9 space-y-4">
          <div className="rounded-2xl border">
            <div className="p-3 font-semibold">Citywide Heatmap</div>
            <div className="p-3"><FakeNYCMap /></div>
          </div>
          <div className="rounded-2xl border">
            <div className="p-3 font-semibold">Violations Over Time</div>
            <div className="p-3">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={violationsOverTime} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border">
            <div className="p-3 font-semibold">Feed: {sources.find(s=>s.key===source)?.label}</div>
            <div className="p-3">
              {error && <div className="text-sm text-red-600 mb-2">{error}</div>}
              {loading ? (
                <div className="p-6 text-sm text-gray-600">Loading…</div>
              ) : (
                <ViolationsTable rows={filteredRows} />
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
