import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, Wifi, Server, CheckCircle, XCircle, Clock, Radar, Globe, Cpu } from "lucide-react";
import { useState } from "react";

const mockDiscovered = [
  { id: 1, name: "Ollama Local", type: "ollama", host: "localhost:11434", models: 3, status: "connected", latency: 12, gpu: "RTX 4090", vram: "24GB" },
  { id: 2, name: "LM Studio", type: "lmstudio", host: "192.168.1.50:1234", models: 2, status: "connected", latency: 8, gpu: "RTX 3080", vram: "10GB" },
  { id: 3, name: "vLLM Server", type: "vllm", host: "10.0.0.5:8000", models: 1, status: "pending", latency: 45, gpu: "A100", vram: "40GB" },
  { id: 4, name: "Remote Ollama", type: "ollama", host: "192.168.1.100:11434", models: 5, status: "error", latency: null, gpu: "Unknown", vram: "Unknown" },
];

export default function Discovery() {
  const [scanning, setScanning] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Provider Discovery</h1>
          <p className="text-muted-foreground text-sm mt-1">Auto-discover and connect AI providers in your network</p>
        </div>
        <Button onClick={() => { setScanning(true); setTimeout(() => setScanning(false), 3000); }} disabled={scanning}>
          {scanning ? <><Radar className="h-4 w-4 mr-2 animate-spin" />Scanning...</> : <><Search className="h-4 w-4 mr-2" />Scan Network</>}
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Discovered</p>
                <p className="text-2xl font-bold mt-1">4</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><Radar className="h-5 w-5 text-primary" /></div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Connected</p>
                <p className="text-2xl font-bold mt-1 text-emerald-400">2</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><Wifi className="h-5 w-5 text-emerald-400" /></div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Models</p>
                <p className="text-2xl font-bold mt-1">11</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-chart-4/10 flex items-center justify-center"><Globe className="h-5 w-5 text-chart-4" /></div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total GPU</p>
                <p className="text-2xl font-bold mt-1">74<span className="text-sm text-muted-foreground">GB</span></p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><Cpu className="h-5 w-5 text-chart-2" /></div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card/50 backdrop-blur border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-base font-semibold flex items-center gap-2"><Server className="h-4 w-4 text-primary" />Discovered Providers</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50">
                  <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Provider</th>
                  <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Type</th>
                  <th className="text-left py-2 px-3 text-muted-foreground font-medium text-xs">Host</th>
                  <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Models</th>
                  <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">GPU</th>
                  <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Latency</th>
                  <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Status</th>
                  <th className="text-center py-2 px-3 text-muted-foreground font-medium text-xs">Action</th>
                </tr>
              </thead>
              <tbody>
                {mockDiscovered.map(p => (
                  <tr key={p.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-3 font-medium">{p.name}</td>
                    <td className="py-2.5 px-3"><Badge variant="outline" className="text-[10px]">{p.type}</Badge></td>
                    <td className="py-2.5 px-3 text-muted-foreground font-mono text-xs">{p.host}</td>
                    <td className="py-2.5 px-3 text-center">{p.models}</td>
                    <td className="py-2.5 px-3 text-center text-xs">{p.gpu} ({p.vram})</td>
                    <td className="py-2.5 px-3 text-center">{p.latency ? `${p.latency}ms` : "—"}</td>
                    <td className="py-2.5 px-3 text-center">
                      <Badge variant="outline" className={`text-[10px] ${p.status === "connected" ? "border-emerald-400/30 text-emerald-400" : p.status === "error" ? "border-red-400/30 text-red-400" : "border-amber-400/30 text-amber-400"}`}>
                        {p.status === "connected" ? <CheckCircle className="h-3 w-3 mr-1" /> : p.status === "error" ? <XCircle className="h-3 w-3 mr-1" /> : <Clock className="h-3 w-3 mr-1" />}
                        {p.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <Button size="sm" variant={p.status === "connected" ? "outline" : "default"} className="text-xs h-7">
                        {p.status === "connected" ? "Disconnect" : "Connect"}
                      </Button>
                    </td>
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
