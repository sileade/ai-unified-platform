import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Cpu, HardDrive, MemoryStick, Gauge, Thermometer, Wifi, Activity, Zap } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const mockTimeline = Array.from({ length: 20 }, (_, i) => ({
  time: `${i}:00`,
  cpu: 25 + Math.random() * 40,
  ram: 45 + Math.random() * 20,
  gpu: 30 + Math.random() * 50,
}));

const mockOptimizations = [
  { id: 1, action: "Unloaded idle model llama-3.1-70b", savings: "12GB VRAM", time: "2 min ago", status: "applied" },
  { id: 2, action: "Switched to quantized model (Q4_K_M)", savings: "6GB VRAM", time: "15 min ago", status: "applied" },
  { id: 3, action: "Reduced batch size 32→16 (high memory)", savings: "2GB RAM", time: "1 hour ago", status: "applied" },
  { id: 4, action: "Redirected heavy queries to cloud API", savings: "45% GPU", time: "2 hours ago", status: "applied" },
];

function UsageBar({ label, value, max, unit, color }: { label: string; value: number; max: number; unit: string; color: string }) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs"><span className="text-muted-foreground">{label}</span><span className="font-medium">{value.toFixed(1)}{unit} / {max}{unit}</span></div>
      <div className="h-2 bg-secondary rounded-full overflow-hidden"><div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export default function Resources() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Resource Intelligence</h1>
        <p className="text-muted-foreground text-sm mt-1">AI-powered resource monitoring, analysis, and auto-optimization</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">CPU Usage</p><p className="text-2xl font-bold mt-1">42<span className="text-sm text-muted-foreground">%</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Cpu className="h-5 w-5 text-primary" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">RAM Usage</p><p className="text-2xl font-bold mt-1">12.4<span className="text-sm text-muted-foreground">GB</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><MemoryStick className="h-5 w-5 text-chart-2" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">GPU VRAM</p><p className="text-2xl font-bold mt-1">18.2<span className="text-sm text-muted-foreground">GB</span></p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><Gauge className="h-5 w-5 text-chart-4" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Optimizations</p><p className="text-2xl font-bold mt-1 text-emerald-400">4</p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><Zap className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50 lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />Resource Timeline</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={mockTimeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
                <XAxis dataKey="time" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                <YAxis tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} domain={[0, 100]} />
                <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} />
                <Area type="monotone" dataKey="cpu" stroke="oklch(0.65 0.2 250)" fill="oklch(0.65 0.2 250 / 0.2)" name="CPU %" />
                <Area type="monotone" dataKey="ram" stroke="oklch(0.7 0.2 160)" fill="oklch(0.7 0.2 160 / 0.2)" name="RAM %" />
                <Area type="monotone" dataKey="gpu" stroke="oklch(0.75 0.15 80)" fill="oklch(0.75 0.15 80 / 0.2)" name="GPU %" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><HardDrive className="h-4 w-4 text-primary" />System Resources</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <UsageBar label="CPU" value={42} max={100} unit="%" color="bg-primary" />
            <UsageBar label="RAM" value={12.4} max={32} unit="GB" color="bg-chart-2" />
            <UsageBar label="GPU VRAM" value={18.2} max={24} unit="GB" color="bg-chart-4" />
            <UsageBar label="Disk" value={45} max={500} unit="GB" color="bg-chart-3" />
            <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground"><Thermometer className="h-3 w-3" />GPU Temp: 67°C<Wifi className="h-3 w-3 ml-2" />Network: 1.2Gbps</div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Zap className="h-4 w-4 text-emerald-400" />AI Auto-Optimizations</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {mockOptimizations.map(opt => (
              <div key={opt.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-emerald-400/10 flex items-center justify-center"><Zap className="h-4 w-4 text-emerald-400" /></div>
                  <div><p className="text-sm font-medium">{opt.action}</p><p className="text-xs text-muted-foreground">{opt.time}</p></div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px] border-emerald-400/30 text-emerald-400">Saved {opt.savings}</Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
