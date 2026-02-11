import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Gavel, CheckCircle2, Clock, RotateCcw, XCircle,
  ShieldAlert, Power, RefreshCw, Zap, Bell, Ban, ArrowRightLeft, SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";

const TYPE_CONFIG: Record<string, { icon: typeof Gavel; color: string; label: string }> = {
  reroute: { icon: ArrowRightLeft, color: "text-blue-400", label: "Reroute" },
  disable: { icon: Power, color: "text-red-400", label: "Disable" },
  rehabilitate: { icon: RefreshCw, color: "text-green-400", label: "Rehabilitate" },
  adjust_priority: { icon: SlidersHorizontal, color: "text-yellow-400", label: "Adjust Priority" },
  adjust_threshold: { icon: Zap, color: "text-orange-400", label: "Adjust Threshold" },
  scale: { icon: Zap, color: "text-purple-400", label: "Scale" },
  alert: { icon: Bell, color: "text-yellow-400", label: "Alert" },
  quarantine: { icon: Ban, color: "text-red-600", label: "Quarantine" },
};

const OUTCOME_CONFIG: Record<string, { icon: typeof Clock; color: string }> = {
  pending: { icon: Clock, color: "text-yellow-400" },
  applied: { icon: CheckCircle2, color: "text-green-400" },
  rejected: { icon: XCircle, color: "text-gray-400" },
  reverted: { icon: RotateCcw, color: "text-orange-400" },
};

export default function Decisions() {
  const { data: decisions, refetch } = trpc.decisions.list.useQuery({});
  const { data: stats } = trpc.decisions.stats.useQuery();

  const applyMutation = trpc.decisions.applyDecision.useMutation({
    onSuccess: () => { toast.success("Decision applied"); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const revertMutation = trpc.decisions.revert.useMutation({
    onSuccess: () => { toast.success("Decision reverted"); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Decisions</h1>
          <p className="text-sm text-muted-foreground">Automated decisions based on analysis and health monitoring</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Gavel className="h-4 w-4 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="text-lg font-bold">{stats?.total ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-green-500/10 flex items-center justify-center">
              <CheckCircle2 className="h-4 w-4 text-green-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Applied</p>
              <p className="text-lg font-bold">{stats?.applied ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-yellow-500/10 flex items-center justify-center">
              <Clock className="h-4 w-4 text-yellow-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pending</p>
              <p className="text-lg font-bold">{stats?.pending ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-orange-500/10 flex items-center justify-center">
              <RotateCcw className="h-4 w-4 text-orange-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Reverted</p>
              <p className="text-lg font-bold">{stats?.reverted ?? 0}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Decisions list */}
      <Card className="bg-card/50 border-border/50">
        <CardHeader>
          <CardTitle className="text-base">Decision History</CardTitle>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[500px]">
            <div className="space-y-3">
              {(!decisions || decisions.length === 0) && (
                <div className="text-center py-12 text-muted-foreground">
                  <Gavel className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p>No decisions yet. Decisions are generated automatically by the AI Analyzer and Health Monitor.</p>
                </div>
              )}
              {decisions?.map((d: any) => {
                const typeConf = TYPE_CONFIG[d.type] || { icon: Gavel, color: "text-gray-400", label: d.type };
                const outcomeConf = OUTCOME_CONFIG[d.outcome] || OUTCOME_CONFIG.pending;
                const TypeIcon = typeConf.icon;
                const OutcomeIcon = outcomeConf.icon;

                return (
                  <Card key={d.id} className="bg-background/50 border-border/30">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex items-start gap-3">
                          <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${typeConf.color} bg-current/10`}>
                            <TypeIcon className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={`font-medium ${typeConf.color}`}>{typeConf.label}</span>
                              <Badge variant="outline" className={`text-[10px] ${
                                d.severity === "critical" ? "text-red-400 border-red-400/30" :
                                d.severity === "high" ? "text-orange-400 border-orange-400/30" :
                                d.severity === "medium" ? "text-yellow-400 border-yellow-400/30" :
                                "text-gray-400 border-gray-400/30"
                              }`}>
                                {d.severity}
                              </Badge>
                              {d.providerId && (
                                <Badge variant="outline" className="text-[10px] text-cyan-400 border-cyan-400/30">
                                  Provider #{d.providerId}
                                </Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">{d.reasoning}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {d.createdAt ? new Date(d.createdAt).toLocaleString() : ""}
                              {d.appliedAt ? ` · Applied: ${new Date(d.appliedAt).toLocaleString()}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={`${outcomeConf.color} border-current/30`}>
                            <OutcomeIcon className="h-3 w-3 mr-1" />
                            {d.outcome}
                          </Badge>
                          {d.outcome === "pending" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-green-400 border-green-400/30 hover:bg-green-400/10"
                              onClick={() => applyMutation.mutate({ id: d.id })}
                              disabled={applyMutation.isPending}
                            >
                              Apply
                            </Button>
                          )}
                          {d.outcome === "applied" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-orange-400 border-orange-400/30 hover:bg-orange-400/10"
                              onClick={() => revertMutation.mutate({ id: d.id })}
                              disabled={revertMutation.isPending}
                            >
                              Revert
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}
