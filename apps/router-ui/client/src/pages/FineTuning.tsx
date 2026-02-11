import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Cog, Database, Filter, CheckCircle, Upload, Play, BarChart3, Rocket, Clock } from "lucide-react";

const pipelineStages = [
  { icon: Database, label: "Collect", description: "Gather training pairs", count: 2450, status: "done" },
  { icon: Filter, label: "Filter", description: "Quality threshold ≥7", count: 1820, status: "done" },
  { icon: CheckCircle, label: "Validate", description: "Format & dedup", count: 1654, status: "done" },
  { icon: Cog, label: "Prepare", description: "JSONL conversion", count: 1654, status: "running" },
  { icon: Upload, label: "Upload", description: "Send to provider", count: 0, status: "pending" },
  { icon: Play, label: "Train", description: "Fine-tune model", count: 0, status: "pending" },
  { icon: BarChart3, label: "Evaluate", description: "Benchmark results", count: 0, status: "pending" },
  { icon: Rocket, label: "Deploy", description: "Promote to production", count: 0, status: "pending" },
];

const mockJobs = [
  { id: "ft-001", model: "gpt-4o-mini", samples: 1200, stage: "Training", progress: 67, started: "2 hours ago", status: "running" },
  { id: "ft-002", model: "mistral-7b", samples: 800, stage: "Completed", progress: 100, started: "1 day ago", status: "success" },
  { id: "ft-003", model: "llama-3.1-8b", samples: 450, stage: "Evaluation", progress: 85, started: "5 hours ago", status: "running" },
];

export default function FineTuning() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Fine-Tuning Pipeline</h1>
        <p className="text-muted-foreground text-sm mt-1">8-stage CI/CD pipeline: Collect → Filter → Validate → Prepare → Upload → Train → Evaluate → Deploy</p>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Cog className="h-4 w-4 text-primary" />Pipeline Stages</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {pipelineStages.map((s, i) => (
              <div key={i} className={`p-3 rounded-lg text-center space-y-2 ${s.status === "done" ? "bg-emerald-400/5 border border-emerald-400/20" : s.status === "running" ? "bg-primary/5 border border-primary/20" : "bg-secondary/30 border border-border/20"}`}>
                <div className={`h-8 w-8 rounded-lg flex items-center justify-center mx-auto ${s.status === "done" ? "bg-emerald-400/10" : s.status === "running" ? "bg-primary/10" : "bg-secondary/50"}`}>
                  <s.icon className={`h-4 w-4 ${s.status === "done" ? "text-emerald-400" : s.status === "running" ? "text-primary animate-pulse" : "text-muted-foreground"}`} />
                </div>
                <p className="text-xs font-semibold">{s.label}</p>
                <p className="text-[10px] text-muted-foreground">{s.description}</p>
                {s.count > 0 && <p className="text-xs font-mono">{s.count.toLocaleString()}</p>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Play className="h-4 w-4 text-primary" />Training Jobs</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border/50">
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Job ID</th>
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Model</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Samples</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Stage</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Progress</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Status</th>
                <th className="text-right py-2 px-3 text-muted-foreground font-medium text-xs">Started</th>
              </tr></thead>
              <tbody>
                {mockJobs.map(j => (
                  <tr key={j.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3 font-mono text-xs">{j.id}</td>
                    <td className="py-2.5 px-3 font-medium">{j.model}</td>
                    <td className="py-2.5 px-3 text-center">{j.samples.toLocaleString()}</td>
                    <td className="py-2.5 px-3 text-center">{j.stage}</td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center gap-2"><div className="h-1.5 flex-1 bg-secondary rounded-full overflow-hidden"><div className={`h-full rounded-full ${j.status === "success" ? "bg-emerald-400" : "bg-primary"}`} style={{ width: `${j.progress}%` }} /></div><span className="text-xs">{j.progress}%</span></div>
                    </td>
                    <td className="py-2.5 px-3 text-center"><Badge variant="outline" className={`text-[10px] ${j.status === "success" ? "border-emerald-400/30 text-emerald-400" : "border-primary/30 text-primary"}`}>{j.status}</Badge></td>
                    <td className="py-2.5 px-3 text-right text-muted-foreground text-xs"><Clock className="h-3 w-3 inline mr-1" />{j.started}</td>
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
