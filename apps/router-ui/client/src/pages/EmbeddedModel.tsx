import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Cpu, Download, CheckCircle, XCircle, Activity, Layers, ArrowDown } from "lucide-react";

const models = [
  { name: "phi-3-mini", size: "2.3 GB", status: "loaded", requests: 1240, avgLatency: 45, quality: 6.8 },
  { name: "tinyllama-1.1b", size: "637 MB", status: "available", requests: 0, avgLatency: 0, quality: 5.2 },
  { name: "qwen2-0.5b", size: "394 MB", status: "available", requests: 0, avgLatency: 0, quality: 5.8 },
];

const smartAILevels = [
  { level: 1, name: "External LLM", description: "Best quality — GPT-4o, Claude, Gemini", status: "available", usage: "72%", color: "text-primary" },
  { level: 2, name: "Embedded Model", description: "Good quality, zero cost — Phi-3-mini via Ollama", status: "active", usage: "24%", color: "text-chart-2" },
  { level: 3, name: "Fallback Rules", description: "Deterministic, instant, always works", status: "standby", usage: "4%", color: "text-chart-4" },
];

const recentDecisions = [
  { task: "Route classification", level: "Embedded", model: "phi-3-mini", latency: 42, reason: "Internal task, no API key needed" },
  { task: "Quality evaluation", level: "External", model: "GPT-4o-mini", latency: 340, reason: "Complex evaluation requires high quality" },
  { task: "Signal analysis", level: "Embedded", model: "phi-3-mini", latency: 38, reason: "Routine analysis, embedded sufficient" },
  { task: "Provider scoring", level: "Rules", model: "—", latency: 1, reason: "LLM unavailable, using weighted scoring rules" },
  { task: "Hallucination check", level: "External", model: "Claude Sonnet", latency: 520, reason: "Critical safety check requires best model" },
];

export default function EmbeddedModel() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Embedded Model & Smart AI</h1>
        <p className="text-muted-foreground text-sm mt-1">3-level intelligence: External LLM → Embedded Model → Fallback Rules = 99.9% availability</p>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Layers className="h-4 w-4 text-primary" />Smart AI — 3-Level Cascade</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {smartAILevels.map((l, i) => (
              <div key={l.level}>
                <div className={`flex items-center justify-between p-4 rounded-lg ${l.status === "active" ? "bg-primary/5 border border-primary/20" : "bg-secondary/30 border border-border/20"}`}>
                  <div className="flex items-center gap-3">
                    <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${l.status === "active" ? "bg-primary/10" : "bg-secondary/50"}`}>
                      <span className={`text-lg font-bold ${l.color}`}>{l.level}</span>
                    </div>
                    <div><p className="text-sm font-semibold">{l.name}</p><p className="text-xs text-muted-foreground">{l.description}</p></div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold">{l.usage}</span>
                    <Badge variant="outline" className={`text-[10px] ${l.status === "active" ? "border-primary/30 text-primary" : l.status === "available" ? "border-emerald-400/30 text-emerald-400" : "border-muted-foreground/30 text-muted-foreground"}`}>{l.status}</Badge>
                  </div>
                </div>
                {i < smartAILevels.length - 1 && <div className="flex justify-center py-1"><ArrowDown className="h-4 w-4 text-muted-foreground" /></div>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Cpu className="h-4 w-4 text-primary" />Embedded Models</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {models.map(m => (
                <div key={m.name} className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors">
                  <div className="flex items-center gap-3">
                    {m.status === "loaded" ? <CheckCircle className="h-4 w-4 text-emerald-400" /> : <Download className="h-4 w-4 text-muted-foreground" />}
                    <div><p className="text-sm font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.size}</p></div>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {m.requests > 0 && <span className="text-muted-foreground">{m.requests} reqs | {m.avgLatency}ms</span>}
                    <Badge variant="outline" className={`text-[10px] ${m.status === "loaded" ? "border-emerald-400/30 text-emerald-400" : "border-muted-foreground/30 text-muted-foreground"}`}>{m.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />Recent AI Decisions</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {recentDecisions.map((d, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-secondary/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">{d.task}</span>
                    <Badge variant="outline" className={`text-[10px] ${d.level === "External" ? "border-primary/30 text-primary" : d.level === "Embedded" ? "border-chart-2/30 text-chart-2" : "border-chart-4/30 text-chart-4"}`}>{d.level} {d.model !== "—" && `• ${d.model}`}</Badge>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1">{d.reason} • {d.latency}ms</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
