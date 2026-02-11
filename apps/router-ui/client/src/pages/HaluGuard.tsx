import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Shield, AlertTriangle, CheckCircle, XCircle, Eye, Activity } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

const COLORS = ["oklch(0.7 0.2 160)", "oklch(0.75 0.15 80)", "oklch(0.65 0.22 25)"];

const pieData = [
  { name: "Passed", value: 142 },
  { name: "Warning", value: 23 },
  { name: "Blocked", value: 8 },
];

const mockResults = [
  { id: 1, request: "What is the capital of France?", stage1: "pass", stage2: "pass", stage3: "pass", overall: "safe", confidence: 0.98, time: "1 min ago" },
  { id: 2, request: "Explain quantum computing", stage1: "pass", stage2: "warning", stage3: "pass", overall: "warning", confidence: 0.72, time: "5 min ago" },
  { id: 3, request: "List all Nobel Prize winners 2025", stage1: "fail", stage2: "fail", stage3: "fail", overall: "blocked", confidence: 0.95, time: "12 min ago" },
  { id: 4, request: "How does TCP/IP work?", stage1: "pass", stage2: "pass", stage3: "pass", overall: "safe", confidence: 0.96, time: "20 min ago" },
  { id: 5, request: "Recent Mars discoveries", stage1: "pass", stage2: "warning", stage3: "warning", overall: "warning", confidence: 0.61, time: "35 min ago" },
];

function StageIcon({ status }: { status: string }) {
  if (status === "pass") return <CheckCircle className="h-4 w-4 text-emerald-400" />;
  if (status === "warning") return <AlertTriangle className="h-4 w-4 text-amber-400" />;
  return <XCircle className="h-4 w-4 text-red-400" />;
}

export default function HaluGuard() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">HaluGuard</h1>
        <p className="text-muted-foreground text-sm mt-1">3-stage hallucination detection: Self-Consistency → Fact Verification → LLM Judge</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Checks</p><p className="text-2xl font-bold mt-1">173</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Shield className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Safe</p><p className="text-2xl font-bold mt-1 text-emerald-400">142</p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><CheckCircle className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Warnings</p><p className="text-2xl font-bold mt-1 text-amber-400">23</p></div>
          <div className="h-10 w-10 rounded-xl bg-amber-400/10 flex items-center justify-center"><AlertTriangle className="h-5 w-5 text-amber-400" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Blocked</p><p className="text-2xl font-bold mt-1 text-red-400">8</p></div>
          <div className="h-10 w-10 rounded-xl bg-red-400/10 flex items-center justify-center"><XCircle className="h-5 w-5 text-red-400" /></div></div>
        </CardContent></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Eye className="h-4 w-4 text-primary" />Detection Distribution</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                  {pieData.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50 lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />3-Stage Pipeline</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-secondary/30 text-center space-y-2">
                <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center mx-auto"><span className="text-sm font-bold text-primary">1</span></div>
                <p className="text-sm font-semibold">Self-Consistency</p>
                <p className="text-xs text-muted-foreground">Same prompt → 3 responses → compare variance</p>
                <p className="text-lg font-bold text-emerald-400">96%</p><p className="text-[10px] text-muted-foreground">pass rate</p>
              </div>
              <div className="p-4 rounded-lg bg-secondary/30 text-center space-y-2">
                <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center mx-auto"><span className="text-sm font-bold text-chart-4">2</span></div>
                <p className="text-sm font-semibold">Fact Verification</p>
                <p className="text-xs text-muted-foreground">Extract claims → verify against knowledge base</p>
                <p className="text-lg font-bold text-amber-400">87%</p><p className="text-[10px] text-muted-foreground">pass rate</p>
              </div>
              <div className="p-4 rounded-lg bg-secondary/30 text-center space-y-2">
                <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center mx-auto"><span className="text-sm font-bold text-chart-2">3</span></div>
                <p className="text-sm font-semibold">LLM Judge</p>
                <p className="text-xs text-muted-foreground">Independent AI evaluates factual accuracy</p>
                <p className="text-lg font-bold text-emerald-400">92%</p><p className="text-[10px] text-muted-foreground">pass rate</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Shield className="h-4 w-4 text-primary" />Recent Checks</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border/50">
                <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Request</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Stage 1</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Stage 2</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Stage 3</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Result</th>
                <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Confidence</th>
              </tr></thead>
              <tbody>
                {mockResults.map(r => (
                  <tr key={r.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3 font-medium max-w-[300px] truncate">{r.request}</td>
                    <td className="py-2.5 px-3 text-center"><StageIcon status={r.stage1} /></td>
                    <td className="py-2.5 px-3 text-center"><StageIcon status={r.stage2} /></td>
                    <td className="py-2.5 px-3 text-center"><StageIcon status={r.stage3} /></td>
                    <td className="py-2.5 px-3 text-center">
                      <Badge variant="outline" className={`text-[10px] ${r.overall === "safe" ? "border-emerald-400/30 text-emerald-400" : r.overall === "warning" ? "border-amber-400/30 text-amber-400" : "border-red-400/30 text-red-400"}`}>{r.overall}</Badge>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs">{(r.confidence * 100).toFixed(0)}%</td>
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
