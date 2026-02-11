import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Signal, Zap, Clock, DollarSign, Star, Globe, User } from "lucide-react";
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip } from "recharts";

const signalTypes = [
  { type: "semantic", icon: Globe, label: "Semantic", description: "Domain, complexity, intent classification", weight: 0.25, score: 8.2, color: "text-primary" },
  { type: "performance", icon: Zap, label: "Performance", description: "Latency, throughput, error rates", weight: 0.20, score: 7.5, color: "text-chart-2" },
  { type: "cost", icon: DollarSign, label: "Cost", description: "Token pricing, budget remaining", weight: 0.15, score: 6.8, color: "text-chart-4" },
  { type: "quality", icon: Star, label: "Quality", description: "Historical quality scores per provider", weight: 0.20, score: 8.7, color: "text-amber-400" },
  { type: "temporal", icon: Clock, label: "Temporal", description: "Time of day, load patterns", weight: 0.10, score: 7.1, color: "text-chart-3" },
  { type: "preference", icon: User, label: "Preference", description: "User preferences, model affinity", weight: 0.10, score: 9.0, color: "text-emerald-400" },
];

const radarData = signalTypes.map(s => ({ signal: s.label, score: s.score, fullMark: 10 }));

export default function Signals() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Signal-Decision Architecture</h1>
        <p className="text-muted-foreground text-sm mt-1">6-signal routing intelligence for optimal provider selection</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="bg-card/50 backdrop-blur border-border/50 lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Signal className="h-4 w-4 text-primary" />Signal Radar</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="oklch(0.28 0.025 260)" />
                <PolarAngleAxis dataKey="signal" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 12 }} />
                <PolarRadiusAxis angle={30} domain={[0, 10]} tick={{ fill: "oklch(0.5 0.02 260)", fontSize: 10 }} />
                <Radar name="Score" dataKey="score" stroke="oklch(0.65 0.2 250)" fill="oklch(0.65 0.2 250 / 0.3)" strokeWidth={2} />
                <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} />
              </RadarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3"><CardTitle className="text-base font-semibold">Signal Weights</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {signalTypes.map(s => (
              <div key={s.type} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2"><s.icon className={`h-3.5 w-3.5 ${s.color}`} /><span className="font-medium">{s.label}</span></div>
                  <span className="text-muted-foreground">{(s.weight * 100).toFixed(0)}%</span>
                </div>
                <div className="h-1.5 bg-secondary rounded-full overflow-hidden"><div className="h-full bg-primary rounded-full transition-all" style={{ width: `${s.weight * 100 * 4}%` }} /></div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Zap className="h-4 w-4 text-primary" />Signal Details</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {signalTypes.map(s => (
              <div key={s.type} className="p-4 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors space-y-2">
                <div className="flex items-center gap-2"><s.icon className={`h-5 w-5 ${s.color}`} /><span className="font-semibold text-sm">{s.label}</span></div>
                <p className="text-xs text-muted-foreground">{s.description}</p>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px]">Weight: {(s.weight * 100).toFixed(0)}%</Badge>
                  <span className={`text-lg font-bold ${s.score >= 8 ? "text-emerald-400" : s.score >= 6 ? "text-amber-400" : "text-red-400"}`}>{s.score.toFixed(1)}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
