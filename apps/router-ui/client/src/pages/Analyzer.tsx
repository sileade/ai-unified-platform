import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Brain, Play, Globe, GitBranch, AlertTriangle, TrendingUp,
  Lightbulb, AlertCircle, Clock, CheckCircle2, XCircle, Loader2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const FINDING_ICONS: Record<string, typeof AlertTriangle> = {
  anomaly: AlertCircle,
  trend: TrendingUp,
  insight: Lightbulb,
  warning: AlertTriangle,
};

const SEVERITY_COLORS: Record<string, string> = {
  low: "text-gray-400 bg-gray-500/10 border-gray-500/30",
  medium: "text-yellow-400 bg-yellow-500/10 border-yellow-500/30",
  high: "text-orange-400 bg-orange-500/10 border-orange-500/30",
  critical: "text-red-400 bg-red-500/10 border-red-500/30",
};

export default function Analyzer() {
  const [selectedProvider, setSelectedProvider] = useState<string>("");
  const [activeTab, setActiveTab] = useState("sessions");

  const { data: providers } = trpc.providers.list.useQuery();
  const { data: sessions, refetch: refetchSessions } = trpc.analyzer.sessions.useQuery({});

  const analyzeBranch = trpc.analyzer.analyzeBranch.useMutation({
    onSuccess: (data) => {
      if (data) {
        toast.success(`Branch analysis completed: ${data.findings.length} findings`);
      }
      refetchSessions();
    },
    onError: (err) => toast.error(`Analysis failed: ${err.message}`),
  });

  const analyzeGlobal = trpc.analyzer.analyzeGlobal.useMutation({
    onSuccess: (data) => {
      if (data) {
        toast.success(`Global analysis completed: ${data.findings.length} findings`);
      }
      refetchSessions();
    },
    onError: (err) => toast.error(`Analysis failed: ${err.message}`),
  });

  const isRunning = analyzeBranch.isPending || analyzeGlobal.isPending;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Analyzer</h1>
          <p className="text-sm text-muted-foreground">Self-learning analysis — branch and global insights</p>
        </div>
      </div>

      {/* Action cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border-blue-500/20">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <GitBranch className="h-5 w-5 text-blue-400" />
              Branch Analysis
            </CardTitle>
            <CardDescription>Analyze a single provider's performance, patterns, and anomalies</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-3">
              <Select value={selectedProvider} onValueChange={setSelectedProvider}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Select provider..." />
                </SelectTrigger>
                <SelectContent>
                  {providers?.map((p: any) => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                onClick={() => selectedProvider && analyzeBranch.mutate({ providerId: Number(selectedProvider) })}
                disabled={!selectedProvider || isRunning}
              >
                {analyzeBranch.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Play className="h-4 w-4 mr-2" />}
                Analyze
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border-purple-500/20">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe className="h-5 w-5 text-purple-400" />
              Global Analysis
            </CardTitle>
            <CardDescription>Analyze the entire system — cross-provider trends and optimization</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => analyzeGlobal.mutate()}
              disabled={isRunning}
              className="w-full"
            >
              {analyzeGlobal.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Brain className="h-4 w-4 mr-2" />}
              Run Global Analysis
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Analysis results */}
      <Card className="bg-card/50 border-border/50">
        <CardHeader>
          <CardTitle className="text-base">Analysis Sessions</CardTitle>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[500px]">
            <div className="space-y-3">
              {(!sessions || sessions.length === 0) && (
                <div className="text-center py-12 text-muted-foreground">
                  <Brain className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p>No analysis sessions yet. Run a branch or global analysis to get started.</p>
                </div>
              )}
              {sessions?.map((session: any) => (
                <SessionCard key={session.id} session={session} />
              ))}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}

function SessionCard({ session }: { session: any }) {
  const [expanded, setExpanded] = useState(false);
  const findings = (session.findings || []) as any[];
  const recommendations = (session.recommendations || []) as any[];
  const learnings = (session.learnings || []) as any[];

  const StatusIcon = session.status === "completed" ? CheckCircle2 : session.status === "failed" ? XCircle : Loader2;
  const statusColor = session.status === "completed" ? "text-green-400" : session.status === "failed" ? "text-red-400" : "text-yellow-400";

  return (
    <Card className="bg-background/50 border-border/30 cursor-pointer" onClick={() => setExpanded(!expanded)}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <StatusIcon className={`h-5 w-5 ${statusColor} ${session.status === "running" ? "animate-spin" : ""}`} />
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={session.scope === "global" ? "text-purple-400 border-purple-400/30" : "text-blue-400 border-blue-400/30"}>
                  {session.scope === "global" ? <Globe className="h-3 w-3 mr-1" /> : <GitBranch className="h-3 w-3 mr-1" />}
                  {session.scope}
                </Badge>
                {session.providerId && (
                  <span className="text-xs text-muted-foreground">Provider #{session.providerId}</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {session.createdAt ? new Date(session.createdAt).toLocaleString() : ""} 
                {session.durationMs ? ` · ${(session.durationMs / 1000).toFixed(1)}s` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{findings.length} findings</span>
            <span>·</span>
            <span>{recommendations.length} recommendations</span>
            <span>·</span>
            <span>{learnings.length} learnings</span>
          </div>
        </div>

        {session.summary && (
          <p className="text-sm text-muted-foreground mt-3 border-l-2 border-primary/30 pl-3">{session.summary}</p>
        )}

        {expanded && (
          <div className="mt-4 space-y-4">
            {/* Findings */}
            {findings.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Findings</h4>
                <div className="space-y-2">
                  {findings.map((f: any, i: number) => {
                    const Icon = FINDING_ICONS[f.type] || AlertCircle;
                    const colors = SEVERITY_COLORS[f.severity] || SEVERITY_COLORS.low;
                    return (
                      <div key={i} className={`p-3 rounded-lg border ${colors}`}>
                        <div className="flex items-center gap-2 mb-1">
                          <Icon className="h-4 w-4" />
                          <span className="text-sm font-medium">{f.title}</span>
                          <Badge variant="outline" className="text-[10px] ml-auto">{f.severity}</Badge>
                        </div>
                        <p className="text-xs opacity-80">{f.description}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recommendations */}
            {recommendations.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Recommendations</h4>
                <div className="space-y-2">
                  {recommendations.map((r: any, i: number) => (
                    <div key={i} className="p-3 rounded-lg bg-green-500/5 border border-green-500/20">
                      <div className="flex items-center gap-2 mb-1">
                        <Lightbulb className="h-4 w-4 text-green-400" />
                        <span className="text-sm font-medium text-green-400">{r.action}</span>
                        <Badge variant="outline" className="text-[10px] ml-auto text-green-400 border-green-400/30">{r.priority}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">Target: {r.target} — {r.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Learnings */}
            {learnings.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Learnings</h4>
                <div className="space-y-2">
                  {learnings.map((l: any, i: number) => (
                    <div key={i} className="p-3 rounded-lg bg-cyan-500/5 border border-cyan-500/20">
                      <div className="flex items-center gap-2 mb-1">
                        <Brain className="h-4 w-4 text-cyan-400" />
                        <span className="text-sm font-medium text-cyan-400">{l.pattern}</span>
                        <Badge variant="outline" className="text-[10px] ml-auto text-cyan-400 border-cyan-400/30">
                          {(l.confidence * 100).toFixed(0)}% confidence
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{l.context}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
