import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, Eye, Gauge, Clock, BarChart3, Layers } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const latencyTimeline = Array.from({ length: 20 }, (_, i) => ({
  time: `${i}:00`,
  p50: 200 + Math.random() * 100,
  p95: 500 + Math.random() * 300,
  p99: 800 + Math.random() * 500,
}));

const recentTraces = [
  { id: "trace-a1b2", operation: "route.request", duration: 342, spans: 5, status: "ok", provider: "OpenAI" },
  { id: "trace-c3d4", operation: "orchestrate.fanout", duration: 1240, spans: 12, status: "ok", provider: "Multi" },
  { id: "trace-e5f6", operation: "route.request", duration: 890, spans: 4, status: "error", provider: "Anthropic" },
  { id: "trace-g7h8", operation: "haluguard.check", duration: 2100, spans: 8, status: "ok", provider: "Internal" },
  { id: "trace-i9j0", operation: "route.request", duration: 156, spans: 3, status: "ok", provider: "Ollama" },
];

export default function Telemetry() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Telemetry & Observability</h1>
        <p className="text-muted-foreground text-sm mt-1">OpenTelemetry distributed tracing, metrics, and Prometheus export</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Traces</p><p className="text-2xl font-bold mt-1">1,247</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Eye className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">P50 Latency</p><p className="text-2xl font-bold mt-1">245<span className="text-sm text-muted-foreground">ms</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Clock className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">P99 Latency</p><p className="text-2xl font-bold mt-1">1,120<span className="text-sm text-muted-foreground">ms</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><Gauge className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Metrics</p><p className="text-2xl font-bold mt-1 text-emerald-400">34</p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><BarChart3 className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />Latency Percentiles</CardTitle></CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={latencyTimeline}>
              <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
              <XAxis dataKey="time" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
              <YAxis tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} tickFormatter={v => `${v}ms`} />
              <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} />
              <Line type="monotone" dataKey="p50" stroke="oklch(0.7 0.2 160)" strokeWidth={2} dot={false} name="P50" />
              <Line type="monotone" dataKey="p95" stroke="oklch(0.75 0.15 80)" strokeWidth={2} dot={false} name="P95" />
              <Line type="monotone" dataKey="p99" stroke="oklch(0.65 0.22 25)" strokeWidth={2} dot={false} name="P99" />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Layers className="h-4 w-4 text-primary" />Recent Traces</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border/50">
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Trace ID</th>
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Operation</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Provider</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Spans</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Duration</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Status</th>
              </tr></thead>
              <tbody>
                {recentTraces.map(t => (
                  <tr key={t.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3 font-mono text-xs">{t.id}</td>
                    <td className="py-2.5 px-3 font-medium">{t.operation}</td>
                    <td className="py-2.5 px-3 text-center">{t.provider}</td>
                    <td className="py-2.5 px-3 text-center">{t.spans}</td>
                    <td className="py-2.5 px-3 text-center">{t.duration}ms</td>
                    <td className="py-2.5 px-3 text-center"><Badge variant="outline" className={`text-[10px] ${t.status === "ok" ? "border-emerald-400/30 text-emerald-400" : "border-red-400/30 text-red-400"}`}>{t.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
