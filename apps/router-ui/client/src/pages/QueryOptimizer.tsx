import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Minimize2, Database, Zap, TrendingDown, BarChart3 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const savingsData = Array.from({ length: 7 }, (_, i) => ({
  day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i],
  original: 1000 + Math.floor(Math.random() * 500),
  optimized: 500 + Math.floor(Math.random() * 300),
}));

const cacheEntries = [
  { query: "Explain microservices architecture", hits: 12, similarity: 0.96, saved: "$0.14" },
  { query: "How to configure Nginx reverse proxy", hits: 8, similarity: 0.94, saved: "$0.09" },
  { query: "Best practices for Docker security", hits: 6, similarity: 0.92, saved: "$0.07" },
  { query: "PostgreSQL query optimization tips", hits: 15, similarity: 0.97, saved: "$0.18" },
];

export default function QueryOptimizer() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Query Optimizer</h1>
        <p className="text-muted-foreground text-sm mt-1">AI-driven prompt compression, semantic caching, and token budget management</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Tokens Saved</p><p className="text-2xl font-bold mt-1 text-emerald-400">45.2<span className="text-sm">%</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><TrendingDown className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Cache Hit Rate</p><p className="text-2xl font-bold mt-1">34<span className="text-sm">%</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Database className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Compressions</p><p className="text-2xl font-bold mt-1">1,240</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><Minimize2 className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Cost Saved</p><p className="text-2xl font-bold mt-1 text-chart-2">$8.40</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Zap className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" />Token Savings</CardTitle></CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={savingsData}>
              <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
              <XAxis dataKey="day" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
              <YAxis tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
              <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} />
              <Bar dataKey="original" fill="oklch(0.45 0.1 260)" radius={[4, 4, 0, 0]} name="Original Tokens" />
              <Bar dataKey="optimized" fill="oklch(0.7 0.2 160)" radius={[4, 4, 0, 0]} name="After Optimization" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Database className="h-4 w-4 text-primary" />Semantic Cache</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border/50">
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Cached Query</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Hits</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Similarity</th>
                <th className="text-right py-2 px-3 text-muted-foreground font-medium text-xs">Saved</th>
              </tr></thead>
              <tbody>
                {cacheEntries.map((c, i) => (
                  <tr key={i} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3 font-medium max-w-[400px] truncate">{c.query}</td>
                    <td className="py-2.5 px-3 text-center">{c.hits}</td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs text-emerald-400">{c.similarity.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right text-emerald-400 font-medium">{c.saved}</td>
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
