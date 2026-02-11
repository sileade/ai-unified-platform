import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  HeartPulse, RefreshCw, ShieldCheck, ShieldAlert, ShieldX,
  Activity, Loader2, Wrench, RotateCcw, Clock,
} from "lucide-react";
import { toast } from "sonner";

const STATUS_CONFIG: Record<string, { color: string; bg: string; icon: typeof HeartPulse; label: string }> = {
  healthy: { color: "text-green-400", bg: "bg-green-500/10", icon: ShieldCheck, label: "Healthy" },
  degraded: { color: "text-yellow-400", bg: "bg-yellow-500/10", icon: ShieldAlert, label: "Degraded" },
  failing: { color: "text-orange-400", bg: "bg-orange-500/10", icon: ShieldAlert, label: "Failing" },
  down: { color: "text-red-400", bg: "bg-red-500/10", icon: ShieldX, label: "Down" },
  recovering: { color: "text-blue-400", bg: "bg-blue-500/10", icon: RefreshCw, label: "Recovering" },
  quarantined: { color: "text-red-600", bg: "bg-red-600/10", icon: ShieldX, label: "Quarantined" },
};

export default function HealthMonitor() {
  const { data: providers } = trpc.providers.list.useQuery();
  const { data: healthSnapshots, refetch: refetchHealth } = trpc.health.latest.useQuery(undefined, { refetchInterval: 10000 });

  const runChecks = trpc.health.runChecks.useMutation({
    onSuccess: () => { toast.success("Health checks completed"); refetchHealth(); },
    onError: (err) => toast.error(`Health check failed: ${err.message}`),
  });

  const attemptRecovery = trpc.health.attemptRecovery.useMutation({
    onSuccess: (data) => {
      if (data.recovered.length > 0) {
        toast.success(`Recovered ${data.recovered.length} provider(s)`);
      } else {
        toast.info(`No providers recovered. ${data.stillDown.length} still down.`);
      }
      refetchHealth();
    },
    onError: (err) => toast.error(`Recovery failed: ${err.message}`),
  });

  const resetRecovery = trpc.health.resetRecovery.useMutation({
    onSuccess: () => { toast.success("Recovery attempts reset"); refetchHealth(); },
  });

  // Build health map by provider
  const healthMap = new Map<number, any>();
  healthSnapshots?.forEach((s: any) => healthMap.set(s.providerId, s));

  const healthyCount = Array.from(healthMap.values()).filter((h: any) => h.status === "healthy").length;
  const degradedCount = Array.from(healthMap.values()).filter((h: any) => h.status === "degraded" || h.status === "failing").length;
  const downCount = Array.from(healthMap.values()).filter((h: any) => h.status === "down" || h.status === "quarantined").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Health Monitor</h1>
          <p className="text-sm text-muted-foreground">Provider health status, failure detection, and rehabilitation</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => attemptRecovery.mutate()} disabled={attemptRecovery.isPending}>
            {attemptRecovery.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Wrench className="h-4 w-4 mr-2" />}
            Attempt Recovery
          </Button>
          <Button variant="outline" size="sm" onClick={() => runChecks.mutate()} disabled={runChecks.isPending}>
            {runChecks.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <HeartPulse className="h-4 w-4 mr-2" />}
            Run Health Checks
          </Button>
        </div>
      </div>

      {/* Overview */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="bg-green-500/5 border-green-500/20">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-green-500/10 flex items-center justify-center">
              <ShieldCheck className="h-6 w-6 text-green-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Healthy</p>
              <p className="text-3xl font-bold text-green-400">{healthyCount}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-yellow-500/5 border-yellow-500/20">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-yellow-500/10 flex items-center justify-center">
              <ShieldAlert className="h-6 w-6 text-yellow-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Degraded</p>
              <p className="text-3xl font-bold text-yellow-400">{degradedCount}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-red-500/5 border-red-500/20">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-red-500/10 flex items-center justify-center">
              <ShieldX className="h-6 w-6 text-red-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Down</p>
              <p className="text-3xl font-bold text-red-400">{downCount}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Provider health cards */}
      <ScrollArea className="h-[500px]">
        <div className="space-y-3">
          {(!providers || providers.length === 0) && (
            <Card className="bg-card/50 border-border/50">
              <CardContent className="p-12 text-center text-muted-foreground">
                <HeartPulse className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No providers configured. Add providers to start monitoring their health.</p>
              </CardContent>
            </Card>
          )}
          {providers?.map((provider: any) => {
            const health = healthMap.get(provider.id);
            const statusConf = health ? (STATUS_CONFIG[health.status] || STATUS_CONFIG.healthy) : STATUS_CONFIG.healthy;
            const StatusIcon = statusConf.icon;

            return (
              <Card key={provider.id} className={`border-border/30 ${statusConf.bg}`}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${statusConf.bg}`}>
                        <StatusIcon className={`h-5 w-5 ${statusConf.color}`} />
                      </div>
                      <div>
                        <h3 className="font-medium">{provider.name}</h3>
                        <p className="text-xs text-muted-foreground">{provider.type} · {provider.model}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={`${statusConf.color} border-current/30`}>
                        {statusConf.label}
                      </Badge>
                      {(health?.status === "down" || health?.status === "quarantined") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-blue-400 border-blue-400/30 hover:bg-blue-400/10"
                          onClick={() => resetRecovery.mutate({ providerId: provider.id })}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" /> Reset
                        </Button>
                      )}
                    </div>
                  </div>

                  {health && (
                    <div className="grid grid-cols-4 gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Success Rate</p>
                        <div className="flex items-center gap-2">
                          <Progress value={(health.successRate || 0) * 100} className="h-2 flex-1" />
                          <span className="text-xs font-mono">{((health.successRate || 0) * 100).toFixed(0)}%</span>
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Avg Score</p>
                        <p className="text-sm font-mono">{(health.avgScore || 0).toFixed(1)}/9</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Response Time</p>
                        <p className="text-sm font-mono">{health.responseTimeMs ? `${health.responseTimeMs}ms` : "N/A"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Consecutive Failures</p>
                        <p className={`text-sm font-mono ${health.consecutiveFailures > 0 ? "text-red-400" : "text-green-400"}`}>
                          {health.consecutiveFailures || 0}
                        </p>
                      </div>
                    </div>
                  )}

                  {!health && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" /> No health data yet. Run a health check to collect data.
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
