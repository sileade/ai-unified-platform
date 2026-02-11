import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Radio, Layers, Zap, Activity, ArrowRightLeft, Clock, CheckCircle } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const mockChannels = [
  { name: "provider.openai", subscribers: 4, events: 1240, status: "active" },
  { name: "provider.anthropic", subscribers: 3, events: 890, status: "active" },
  { name: "provider.ollama", subscribers: 2, events: 560, status: "active" },
  { name: "system.health", subscribers: 6, events: 2100, status: "active" },
  { name: "system.optimization", subscribers: 3, events: 340, status: "active" },
  { name: "orchestrator.fanout", subscribers: 5, events: 780, status: "active" },
];

const mockOrchestrations = [
  { id: 1, mode: "fan_out", providers: 4, bestProvider: "Claude 3.5 Sonnet", latency: 1200, quality: 8.4, time: "30s ago" },
  { id: 2, mode: "race", providers: 3, bestProvider: "Gemini Flash", latency: 340, quality: 7.1, time: "2 min ago" },
  { id: 3, mode: "consensus", providers: 3, bestProvider: "GPT-4o (merged)", latency: 2100, quality: 8.9, time: "5 min ago" },
  { id: 4, mode: "cascade", providers: 2, bestProvider: "Ollama phi-3", latency: 180, quality: 6.8, time: "8 min ago" },
];

const throughputData = Array.from({ length: 12 }, (_, i) => ({
  time: `${i * 2}:00`,
  events: 200 + Math.floor(Math.random() * 300),
  processed: 180 + Math.floor(Math.random() * 280),
}));

export default function EventBus() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Event Bus & Orchestrator</h1>
        <p className="text-muted-foreground text-sm mt-1">Multi-channel data bus for parallel AI operations and response aggregation</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Channels</p><p className="text-2xl font-bold mt-1">6</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Radio className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Events/min</p><p className="text-2xl font-bold mt-1 text-chart-2">342</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Zap className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Orchestrations</p><p className="text-2xl font-bold mt-1">47</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><Layers className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg Quality</p><p className="text-2xl font-bold mt-1 text-emerald-400">8.1<span className="text-sm text-muted-foreground">/9</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><CheckCircle className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />Event Throughput</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={throughputData}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
                <XAxis dataKey="time" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                <YAxis tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} />
                <Bar dataKey="events" fill="oklch(0.65 0.2 250)" radius={[4, 4, 0, 0]} name="Published" />
                <Bar dataKey="processed" fill="oklch(0.7 0.2 160)" radius={[4, 4, 0, 0]} name="Processed" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Radio className="h-4 w-4 text-primary" />Active Channels</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {mockChannels.map(ch => (
                <div key={ch.name} className="flex items-center justify-between p-2.5 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors">
                  <div className="flex items-center gap-2"><span className="font-mono text-xs font-medium">{ch.name}</span></div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{ch.subscribers} subs</span><span>{ch.events.toLocaleString()} events</span>
                    <Badge variant="outline" className="text-[10px] border-emerald-400/30 text-emerald-400">{ch.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><ArrowRightLeft className="h-4 w-4 text-primary" />Recent Orchestrations</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border/50">
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Mode</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Providers</th>
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Best Result</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Latency</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Quality</th>
                <th className="text-right py-2 px-3 text-muted-foreground font-medium text-xs">Time</th>
              </tr></thead>
              <tbody>
                {mockOrchestrations.map(o => (
                  <tr key={o.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3"><Badge variant="outline" className={`text-[10px] ${o.mode === "consensus" ? "border-chart-2/30 text-chart-2" : o.mode === "race" ? "border-chart-4/30 text-chart-4" : "border-primary/30 text-primary"}`}>{o.mode}</Badge></td>
                    <td className="py-2.5 px-3 text-center">{o.providers}</td>
                    <td className="py-2.5 px-3 font-medium">{o.bestProvider}</td>
                    <td className="py-2.5 px-3 text-center">{o.latency}ms</td>
                    <td className="py-2.5 px-3 text-center"><span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${o.quality >= 8 ? "text-emerald-400 bg-emerald-400/10" : "text-amber-400 bg-amber-400/10"}`}>{o.quality}/9</span></td>
                    <td className="py-2.5 px-3 text-right text-muted-foreground text-xs"><Clock className="h-3 w-3 inline mr-1" />{o.time}</td>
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
