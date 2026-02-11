import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Scale, Server, TrendingUp, Zap, Activity } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const providerWeights = [
  { name: "OpenAI GPT-4o", weight: 0.28, requests: 340, avgLatency: 450, quality: 8.4, strategy: "best_match" },
  { name: "Claude 3.5 Sonnet", weight: 0.24, requests: 290, avgLatency: 520, quality: 8.7, strategy: "best_match" },
  { name: "Gemini Flash", weight: 0.18, requests: 220, avgLatency: 180, quality: 7.2, strategy: "fastest" },
  { name: "Groq Llama 70b", weight: 0.15, requests: 180, avgLatency: 120, quality: 7.0, strategy: "fastest" },
  { name: "Ollama phi-3", weight: 0.10, requests: 120, avgLatency: 90, quality: 6.5, strategy: "local_first" },
  { name: "Mistral Large", weight: 0.05, requests: 60, avgLatency: 380, quality: 7.8, strategy: "cheapest" },
];

const chartData = providerWeights.map(p => ({ name: p.name.split(" ").slice(-1)[0], weight: Math.round(p.weight * 100), requests: p.requests }));

export default function LoadBalancer() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">AI Load Distributor</h1>
        <p className="text-muted-foreground text-sm mt-1">Intelligent load distribution with 9 strategies and AI-driven weight rebalancing</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Providers</p><p className="text-2xl font-bold mt-1">6</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Server className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Strategy</p><p className="text-2xl font-bold mt-1 text-chart-2">best_match</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Scale className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Rebalances</p><p className="text-2xl font-bold mt-1">23</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><TrendingUp className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg Quality</p><p className="text-2xl font-bold mt-1 text-emerald-400">7.9<span className="text-sm text-muted-foreground">/9</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><Zap className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />Weight Distribution</CardTitle></CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={chartData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
              <XAxis type="number" domain={[0, 40]} tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} tickFormatter={v => `${v}%`} />
              <YAxis type="category" dataKey="name" width={80} tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
              <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} formatter={(v: number) => [`${v}%`, "Weight"]} />
              <Bar dataKey="weight" fill="oklch(0.65 0.2 250)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Scale className="h-4 w-4 text-primary" />Provider Weights</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border/50">
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Provider</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Weight</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Requests</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Avg Latency</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Quality</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Strategy</th>
              </tr></thead>
              <tbody>
                {providerWeights.map(p => (
                  <tr key={p.name} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3 font-medium">{p.name}</td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center gap-2 justify-center"><div className="h-1.5 w-16 bg-secondary rounded-full overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${p.weight * 100}%` }} /></div><span className="text-xs">{(p.weight * 100).toFixed(0)}%</span></div>
                    </td>
                    <td className="py-2.5 px-3 text-center">{p.requests}</td>
                    <td className="py-2.5 px-3 text-center">{p.avgLatency}ms</td>
                    <td className="py-2.5 px-3 text-center"><span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${p.quality >= 8 ? "text-emerald-400 bg-emerald-400/10" : "text-amber-400 bg-amber-400/10"}`}>{p.quality}/9</span></td>
                    <td className="py-2.5 px-3 text-center"><Badge variant="outline" className="text-[10px]">{p.strategy}</Badge></td>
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
