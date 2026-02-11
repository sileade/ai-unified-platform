import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart3, TrendingUp, Clock, Zap, Activity,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";

const CHART_COLORS = [
  "oklch(0.7 0.18 250)",  // blue
  "oklch(0.7 0.2 160)",   // green
  "oklch(0.7 0.18 300)",  // purple
  "oklch(0.75 0.15 80)",  // yellow
  "oklch(0.65 0.22 25)",  // red
];

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 7 ? "text-emerald-400 bg-emerald-400/10" : score >= 5 ? "text-amber-400 bg-amber-400/10" : "text-red-400 bg-red-400/10";
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${color}`}>{score.toFixed(1)}/9</span>;
}

export default function Analytics() {
  const { data: stats, isLoading: statsLoading } = trpc.analytics.dashboard.useQuery();
  const { data: providers, isLoading: providersLoading } = trpc.analytics.providerPerformance.useQuery();
  const { data: requestsByDay, isLoading: dayLoading } = trpc.analytics.requestsByDay.useQuery({ days: 14 });

  // Prepare chart data
  const providerChartData = providers?.map(p => ({
    name: p.name,
    score: p.avgScore || 0,
    requests: p.totalRequests || 0,
    latency: p.avgLatency ? Math.round(p.avgLatency) : 0,
  })) || [];

  const pieData = providers?.filter(p => p.totalRequests > 0).map(p => ({
    name: p.name,
    value: p.totalRequests,
  })) || [];

  const dayChartData = (requestsByDay || []).map((d: any) => ({
    date: d.date,
    count: d.count,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
        <p className="text-muted-foreground text-sm mt-1">Quality metrics, response times, and usage statistics</p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="bg-card/50"><CardContent className="p-5"><Skeleton className="h-16 w-full" /></CardContent></Card>
          ))
        ) : (
          <>
            <Card className="bg-card/50 backdrop-blur border-border/50">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Requests</p>
                    <p className="text-2xl font-bold mt-1">{stats?.totalRequests ?? 0}</p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                    <Activity className="h-5 w-5 text-primary" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card/50 backdrop-blur border-border/50">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg Quality</p>
                    <p className="text-2xl font-bold mt-1">{(stats?.avgScore ?? 0).toFixed(1)}<span className="text-sm text-muted-foreground">/9</span></p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center">
                    <TrendingUp className="h-5 w-5 text-chart-2" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card/50 backdrop-blur border-border/50">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg Latency</p>
                    <p className="text-2xl font-bold mt-1">{stats?.avgLatency ? `${Math.round(stats.avgLatency)}` : "—"}<span className="text-sm text-muted-foreground">ms</span></p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center">
                    <Clock className="h-5 w-5 text-chart-4" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card/50 backdrop-blur border-border/50">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Success Rate</p>
                    <p className="text-2xl font-bold mt-1">
                      {stats?.totalRequests ? `${Math.round(((stats.completedRequests ?? 0) / stats.totalRequests) * 100)}` : "—"}
                      <span className="text-sm text-muted-foreground">%</span>
                    </p>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center">
                    <Zap className="h-5 w-5 text-emerald-400" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Requests by Day */}
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              Requests Over Time
            </CardTitle>
          </CardHeader>
          <CardContent>
            {dayLoading ? (
              <Skeleton className="h-[250px] w-full" />
            ) : dayChartData.length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-muted-foreground">No data yet</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={dayChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
                  <XAxis dataKey="date" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                  <YAxis tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }}
                  />
                  <Bar dataKey="count" fill="oklch(0.65 0.2 250)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Provider Distribution */}
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              Provider Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            {providersLoading ? (
              <Skeleton className="h-[250px] w-full" />
            ) : pieData.length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-muted-foreground">No data yet</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                    {pieData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Provider Score Comparison */}
      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            Provider Quality Comparison
          </CardTitle>
        </CardHeader>
        <CardContent>
          {providersLoading ? (
            <Skeleton className="h-[250px] w-full" />
          ) : providerChartData.length === 0 ? (
            <div className="h-[250px] flex items-center justify-center text-sm text-muted-foreground">No providers configured yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={providerChartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
                <XAxis type="number" domain={[0, 9]} tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }}
                />
                <Bar dataKey="score" fill="oklch(0.7 0.2 160)" radius={[0, 4, 4, 0]} name="Avg Score" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Provider Details Table */}
      {providers && providers.length > 0 && (
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Provider Performance Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50">
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Provider</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Model</th>
                    <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Status</th>
                    <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Requests</th>
                    <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Avg Score</th>
                    <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Avg Latency</th>
                    <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Tokens Used</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map(p => (
                    <tr key={p.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                      <td className="py-2.5 px-3 font-medium">{p.name}</td>
                      <td className="py-2.5 px-3 text-muted-foreground">{p.model}</td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge variant="outline" className={`text-[10px] ${
                          p.status === "active" ? "border-emerald-400/30 text-emerald-400" :
                          p.status === "error" ? "border-red-400/30 text-red-400" :
                          "border-amber-400/30 text-amber-400"
                        }`}>{p.status}</Badge>
                      </td>
                      <td className="py-2.5 px-3 text-center">{p.totalRequests}</td>
                      <td className="py-2.5 px-3 text-center"><ScoreBadge score={p.avgScore} /></td>
                      <td className="py-2.5 px-3 text-center">{p.avgLatency ? `${Math.round(p.avgLatency)}ms` : "—"}</td>
                      <td className="py-2.5 px-3 text-center">{p.totalTokens?.toLocaleString() ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
