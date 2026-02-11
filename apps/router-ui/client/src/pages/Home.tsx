import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Activity, Server, Bot, BarChart3, Clock, Zap, TrendingUp,
} from "lucide-react";

function StatCard({ title, value, icon: Icon, subtitle }: {
  title: string; value: string | number; icon: any; subtitle?: string;
}) {
  return (
    <Card className="bg-card/50 backdrop-blur border-border/50">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
          </div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <Icon className="h-5 w-5 text-primary" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 7 ? "text-emerald-400" : score >= 5 ? "text-amber-400" : "text-red-400";
  const bg = score >= 7 ? "bg-emerald-400/10" : score >= 5 ? "bg-amber-400/10" : "bg-red-400/10";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${color} ${bg}`}>
      {score.toFixed(1)}/9
    </span>
  );
}

export default function Home() {
  const { data: stats, isLoading: statsLoading } = trpc.analytics.dashboard.useQuery();
  const { data: providers, isLoading: providersLoading } = trpc.analytics.providerPerformance.useQuery();
  const { data: recentRequests, isLoading: reqLoading } = trpc.analytics.recentRequests.useQuery({ limit: 10 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Overview of your AI routing system</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="bg-card/50"><CardContent className="p-5"><Skeleton className="h-16 w-full" /></CardContent></Card>
          ))
        ) : (
          <>
            <StatCard title="Total Requests" value={stats?.totalRequests ?? 0} icon={Activity} />
            <StatCard title="Providers" value={stats?.totalProviders ?? 0} icon={Server} />
            <StatCard title="Avg Quality" value={`${(stats?.avgScore ?? 0).toFixed(1)}/9`} icon={TrendingUp} />
            <StatCard title="Agents" value={stats?.totalAgents ?? 0} icon={Bot} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Provider Performance */}
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              Provider Performance
            </CardTitle>
          </CardHeader>
          <CardContent>
            {providersLoading ? (
              <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : !providers?.length ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No providers configured yet. Add one to get started.</p>
            ) : (
              <div className="space-y-3">
                {providers.map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 border border-border/30">
                    <div className="flex items-center gap-3">
                      <div className={`h-2 w-2 rounded-full ${p.status === "active" ? "bg-emerald-400" : p.status === "error" ? "bg-red-400" : "bg-amber-400"}`} />
                      <div>
                        <p className="text-sm font-medium">{p.name}</p>
                        <p className="text-xs text-muted-foreground">{p.model}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <div className="text-right">
                        <p className="text-muted-foreground">Requests</p>
                        <p className="font-medium">{p.totalRequests}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-muted-foreground">Avg Score</p>
                        <ScoreBadge score={p.avgScore} />
                      </div>
                      <div className="text-right">
                        <p className="text-muted-foreground">Latency</p>
                        <p className="font-medium">{p.avgLatency ? `${Math.round(p.avgLatency)}ms` : "—"}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Requests */}
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Recent Requests
            </CardTitle>
          </CardHeader>
          <CardContent>
            {reqLoading ? (
              <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : !recentRequests?.length ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No requests yet. Try sending one from the Chat page.</p>
            ) : (
              <div className="space-y-2">
                {recentRequests.map((r) => (
                  <div key={r.id} className="flex items-center justify-between p-2.5 rounded-lg bg-secondary/30 border border-border/30">
                    <div className="min-w-0 flex-1 mr-3">
                      <p className="text-sm truncate">{r.prompt}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {r.mode}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(r.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {r.finalScore !== null && <ScoreBadge score={r.finalScore} />}
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          r.status === "completed" ? "border-emerald-400/30 text-emerald-400" :
                          r.status === "failed" ? "border-red-400/30 text-red-400" :
                          "border-amber-400/30 text-amber-400"
                        }`}
                      >
                        {r.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
