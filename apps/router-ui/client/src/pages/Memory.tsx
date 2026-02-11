import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Brain, MessageSquare, GitBranch, Search, Clock, Layers } from "lucide-react";

const mockThreads = [
  { id: "t-1", topic: "Kubernetes deployment optimization", messages: 12, lastActive: "2 min ago", similarity: 0.94, status: "active" },
  { id: "t-2", topic: "Database migration strategy", messages: 8, lastActive: "15 min ago", similarity: 0.87, status: "active" },
  { id: "t-3", topic: "CI/CD pipeline debugging", messages: 23, lastActive: "1 hour ago", similarity: 0.72, status: "idle" },
  { id: "t-4", topic: "API rate limiting implementation", messages: 6, lastActive: "3 hours ago", similarity: 0.65, status: "idle" },
  { id: "t-5", topic: "Load testing results analysis", messages: 15, lastActive: "1 day ago", similarity: 0.41, status: "archived" },
];

const mockSummaries = [
  { request: "How to scale pods in Kubernetes?", summary: "User asks about HPA configuration for auto-scaling pods based on CPU/memory metrics", context: "Continues K8s deployment thread", similarity: 0.94 },
  { request: "What about resource limits?", summary: "Follow-up on K8s — requesting info about resource requests and limits for containers", context: "Same thread, related to pod scaling", similarity: 0.91 },
  { request: "Migrate PostgreSQL to MySQL", summary: "New topic: database migration strategy from PostgreSQL to MySQL with data preservation", context: "Context switch detected → new thread", similarity: 0.12 },
];

export default function Memory() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Conversational Memory</h1>
        <p className="text-muted-foreground text-sm mt-1">AI-powered request summarization, context tracking, and thread detection</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Threads</p><p className="text-2xl font-bold mt-1">5</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><GitBranch className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Summaries</p><p className="text-2xl font-bold mt-1">64</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Layers className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Context Switches</p><p className="text-2xl font-bold mt-1">7</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><Search className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg Similarity</p><p className="text-2xl font-bold mt-1 text-emerald-400">0.82</p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><Brain className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><GitBranch className="h-4 w-4 text-primary" />Conversation Threads</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2">
            {mockThreads.map(t => (
              <div key={t.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors cursor-pointer">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center"><MessageSquare className="h-4 w-4 text-primary" /></div>
                  <div><p className="text-sm font-medium">{t.topic}</p><p className="text-xs text-muted-foreground">{t.messages} messages</p></div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground"><Clock className="h-3 w-3 inline mr-1" />{t.lastActive}</span>
                  <Badge variant="outline" className={`text-[10px] ${t.status === "active" ? "border-emerald-400/30 text-emerald-400" : t.status === "idle" ? "border-amber-400/30 text-amber-400" : "border-muted-foreground/30 text-muted-foreground"}`}>{t.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Brain className="h-4 w-4 text-primary" />Recent Summaries & Context Detection</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-4">
            {mockSummaries.map((s, i) => (
              <div key={i} className="p-4 rounded-lg bg-secondary/30 space-y-2">
                <div className="flex items-center gap-2"><Badge variant="outline" className="text-[10px]">Request</Badge><span className="text-sm font-medium">{s.request}</span></div>
                <div className="flex items-center gap-2"><Badge variant="outline" className="text-[10px] border-chart-2/30 text-chart-2">Summary</Badge><span className="text-sm text-muted-foreground">{s.summary}</span></div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2"><Badge variant="outline" className="text-[10px] border-chart-4/30 text-chart-4">Context</Badge><span className="text-xs text-muted-foreground">{s.context}</span></div>
                  <span className={`text-xs font-mono ${s.similarity > 0.8 ? "text-emerald-400" : s.similarity > 0.5 ? "text-amber-400" : "text-red-400"}`}>sim: {s.similarity.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
