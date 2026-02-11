import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Link2, ArrowRight, CheckCircle, XCircle, RotateCcw, Shield, Zap } from "lucide-react";

const chains = [
  { id: "default", name: "Default Chain", steps: "OpenAI → Anthropic → Google → Groq → Local", successRate: 99.2, executions: 340 },
  { id: "cheap", name: "Cost-Optimized", steps: "Local → Groq → Google Flash → OpenAI Mini", successRate: 97.8, executions: 120 },
  { id: "quality", name: "Quality-First", steps: "Claude Opus → GPT-4o → Gemini Pro → Sonnet", successRate: 98.5, executions: 85 },
  { id: "speed", name: "Speed-First", steps: "Groq → Local → Google Flash → OpenAI Mini", successRate: 99.6, executions: 210 },
];

const recentExecutions = [
  { id: 1, chain: "Default", trigger: "timeout", attempts: 2, finalProvider: "Anthropic", latency: 1200, status: "success" },
  { id: 2, chain: "Speed-First", trigger: "slow_response", attempts: 1, finalProvider: "Groq", latency: 340, status: "success" },
  { id: 3, chain: "Cost-Optimized", trigger: "budget_exceeded", attempts: 3, finalProvider: "Google Flash", latency: 2100, status: "success" },
  { id: 4, chain: "Default", trigger: "server_error", attempts: 5, finalProvider: null, latency: 15000, status: "exhausted" },
  { id: 5, chain: "Quality-First", trigger: "quality_low", attempts: 2, finalProvider: "GPT-4o", latency: 1800, status: "success" },
];

const circuitBreakers = [
  { provider: "OpenAI", state: "closed", failures: 0 },
  { provider: "Anthropic", state: "closed", failures: 0 },
  { provider: "Google", state: "half-open", failures: 3 },
  { provider: "Groq", state: "closed", failures: 1 },
  { provider: "Ollama", state: "closed", failures: 0 },
];

export default function FallbackChains() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Fallback Chains & Retry Engine</h1>
        <p className="text-muted-foreground text-sm mt-1">Intelligent retry with exponential backoff, circuit breakers, and automatic provider failover</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Chains</p><p className="text-2xl font-bold mt-1">4</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Link2 className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Success Rate</p><p className="text-2xl font-bold mt-1 text-emerald-400">98.7<span className="text-sm">%</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><CheckCircle className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Retries</p><p className="text-2xl font-bold mt-1">755</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><RotateCcw className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg Retries</p><p className="text-2xl font-bold mt-1">1.8</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Zap className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Link2 className="h-4 w-4 text-primary" />Configured Chains</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {chains.map(c => (
              <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors">
                <div><p className="text-sm font-semibold">{c.name}</p><p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">{c.steps.split(" → ").map((s, i, arr) => (<span key={i} className="flex items-center gap-1">{s}{i < arr.length - 1 && <ArrowRight className="h-3 w-3" />}</span>))}</p></div>
                <div className="flex items-center gap-4 text-xs">
                  <span className="text-muted-foreground">{c.executions} runs</span>
                  <Badge variant="outline" className="text-[10px] border-emerald-400/30 text-emerald-400">{c.successRate}%</Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Shield className="h-4 w-4 text-primary" />Circuit Breakers</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {circuitBreakers.map(cb => (
                <div key={cb.provider} className="flex items-center justify-between p-2.5 rounded-lg bg-secondary/30">
                  <span className="text-sm font-medium">{cb.provider}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground">{cb.failures} failures</span>
                    <Badge variant="outline" className={`text-[10px] ${cb.state === "closed" ? "border-emerald-400/30 text-emerald-400" : cb.state === "half-open" ? "border-amber-400/30 text-amber-400" : "border-red-400/30 text-red-400"}`}>{cb.state}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><RotateCcw className="h-4 w-4 text-primary" />Recent Executions</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {recentExecutions.map(e => (
                <div key={e.id} className="flex items-center justify-between p-2.5 rounded-lg bg-secondary/30">
                  <div className="flex items-center gap-2">
                    {e.status === "success" ? <CheckCircle className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-red-400" />}
                    <div><p className="text-xs font-medium">{e.chain}</p><p className="text-[10px] text-muted-foreground">{e.trigger} → {e.attempts} attempts</p></div>
                  </div>
                  <div className="text-right"><p className="text-xs font-medium">{e.finalProvider || "—"}</p><p className="text-[10px] text-muted-foreground">{e.latency}ms</p></div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
