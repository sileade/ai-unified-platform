import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Plus, Server, Trash2, TestTube, Pencil, Loader2, Wifi, WifiOff, Search, Globe, Monitor, Cpu } from "lucide-react";
import { toast } from "sonner";

const PROVIDER_TYPES = [
  { value: "openai", label: "OpenAI", mode: "remote", icon: "🟢" },
  { value: "anthropic", label: "Anthropic", mode: "remote", icon: "🟠" },
  { value: "google", label: "Google AI", mode: "remote", icon: "🔵" },
  { value: "mistral", label: "Mistral", mode: "remote", icon: "🟣" },
  { value: "groq", label: "Groq", mode: "remote", icon: "⚡" },
  { value: "openrouter", label: "OpenRouter", mode: "remote", icon: "🌐" },
  { value: "openai_compatible", label: "OpenAI Compatible", mode: "remote", icon: "🔗" },
  { value: "ollama", label: "Ollama", mode: "local", icon: "🦙" },
  { value: "lmstudio", label: "LM Studio", mode: "local", icon: "🖥️" },
  { value: "vllm", label: "vLLM", mode: "local", icon: "⚙️" },
  { value: "textgen", label: "Text Gen WebUI", mode: "local", icon: "📝" },
  { value: "custom", label: "Custom Endpoint", mode: "remote", icon: "🔧" },
];

const DEFAULT_URLS: Record<string, string> = {
  ollama: "http://localhost:11434",
  lmstudio: "http://localhost:1234",
  vllm: "http://localhost:8000",
  textgen: "http://localhost:5000",
};

export default function Providers() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "local" | "remote">("all");
  const [form, setForm] = useState({
    name: "", type: "openai" as string, connectionMode: "remote" as "local" | "remote",
    apiKey: "", baseUrl: "", model: "",
    maxRetries: 3, timeoutMs: 30000, priority: 5,
    rateLimit: 0, costPerInputToken: 0, costPerOutputToken: 0,
  });

  const utils = trpc.useUtils();
  const { data: providers, isLoading } = trpc.providers.list.useQuery();

  const createMutation = trpc.providers.create.useMutation({
    onSuccess: () => { utils.providers.list.invalidate(); setIsDialogOpen(false); resetForm(); toast.success("Provider created"); },
    onError: (e: any) => toast.error(e.message),
  });
  const updateMutation = trpc.providers.update.useMutation({
    onSuccess: () => { utils.providers.list.invalidate(); setIsDialogOpen(false); resetForm(); toast.success("Provider updated"); },
    onError: (e: any) => toast.error(e.message),
  });
  const deleteMutation = trpc.providers.remove.useMutation({
    onSuccess: () => { utils.providers.list.invalidate(); toast.success("Provider deleted"); },
    onError: (e: any) => toast.error(e.message),
  });
  const testMutation = trpc.providers.test.useMutation({
    onSuccess: (r) => {
      if (r.success) toast.success(`Connection OK (${r.latencyMs}ms)`);
      else toast.error(`Connection failed: ${r.error}`);
    },
    onError: (e: any) => toast.error(e.message),
  });
  const discoverMutation = trpc.providers.discoverModels.useMutation({
    onSuccess: (r) => {
      if (r.models && r.models.length > 0) {
        toast.success(`Discovered ${r.models.length} models`);
        utils.providers.list.invalidate();
      } else {
        toast.info(r.error || "No models found");
      }
    },
    onError: (e: any) => toast.error(e.message),
  });

  function resetForm() {
    setForm({ name: "", type: "openai", connectionMode: "remote", apiKey: "", baseUrl: "", model: "", maxRetries: 3, timeoutMs: 30000, priority: 5, rateLimit: 0, costPerInputToken: 0, costPerOutputToken: 0 });
    setEditingId(null);
  }

  function onTypeChange(type: string) {
    const pt = PROVIDER_TYPES.find(p => p.value === type);
    const mode = pt?.mode === "local" ? "local" : "remote";
    const baseUrl = DEFAULT_URLS[type] || "";
    setForm(f => ({ ...f, type, connectionMode: mode as any, baseUrl }));
  }

  function openEdit(p: any) {
    setForm({
      name: p.name, type: p.type, connectionMode: p.connectionMode || "remote",
      apiKey: "", baseUrl: p.baseUrl || "", model: p.model,
      maxRetries: p.maxRetries, timeoutMs: p.timeoutMs, priority: p.priority,
      rateLimit: p.rateLimit || 0, costPerInputToken: p.costPerInputToken || 0, costPerOutputToken: p.costPerOutputToken || 0,
    });
    setEditingId(p.id);
    setIsDialogOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data = {
      ...form,
      apiKey: form.apiKey || undefined,
      baseUrl: form.baseUrl || undefined,
      rateLimit: form.rateLimit || undefined,
      costPerInputToken: form.costPerInputToken || undefined,
      costPerOutputToken: form.costPerOutputToken || undefined,
    };
    if (editingId) {
      updateMutation.mutate({ id: editingId, ...data } as any);
    } else {
      createMutation.mutate(data as any);
    }
  }

  const filtered = useMemo(() => {
    if (!providers) return [];
    if (filterMode === "all") return providers;
    return providers.filter(p => (p as any).connectionMode === filterMode);
  }, [providers, filterMode]);

  const localCount = providers?.filter(p => (p as any).connectionMode === "local").length || 0;
  const remoteCount = providers?.filter(p => (p as any).connectionMode === "remote").length || 0;

  const statusColor = (s: string) => s === "active" ? "border-emerald-400/30 text-emerald-400" : s === "error" ? "border-red-400/30 text-red-400" : s === "discovering" ? "border-blue-400/30 text-blue-400" : "border-amber-400/30 text-amber-400";
  const modeIcon = (mode: string) => mode === "local" ? <Monitor className="h-3 w-3" /> : <Globe className="h-3 w-3" />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Providers</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage local and remote AI models — {localCount} local, {remoteCount} remote
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={(o) => { setIsDialogOpen(o); if (!o) resetForm(); }}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-2" />Add Provider</Button>
          </DialogTrigger>
          <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Edit Provider" : "Add New Provider"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Tabs defaultValue={form.connectionMode} onValueChange={(v) => setForm(f => ({ ...f, connectionMode: v as any }))}>
                <TabsList className="w-full">
                  <TabsTrigger value="remote" className="flex-1"><Globe className="h-3.5 w-3.5 mr-1.5" />Remote API</TabsTrigger>
                  <TabsTrigger value="local" className="flex-1"><Monitor className="h-3.5 w-3.5 mr-1.5" />Local Model</TabsTrigger>
                </TabsList>
              </Tabs>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="My GPT-4" required />
                </div>
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={form.type} onValueChange={onTypeChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {form.connectionMode === "local" ? (
                        <>
                          <SelectItem value="ollama">🦙 Ollama</SelectItem>
                          <SelectItem value="lmstudio">🖥️ LM Studio</SelectItem>
                          <SelectItem value="vllm">⚙️ vLLM</SelectItem>
                          <SelectItem value="textgen">📝 Text Gen WebUI</SelectItem>
                          <SelectItem value="custom">🔧 Custom</SelectItem>
                        </>
                      ) : (
                        <>
                          <SelectItem value="openai">🟢 OpenAI</SelectItem>
                          <SelectItem value="anthropic">🟠 Anthropic</SelectItem>
                          <SelectItem value="google">🔵 Google AI</SelectItem>
                          <SelectItem value="mistral">🟣 Mistral</SelectItem>
                          <SelectItem value="groq">⚡ Groq</SelectItem>
                          <SelectItem value="openrouter">🌐 OpenRouter</SelectItem>
                          <SelectItem value="openai_compatible">🔗 OpenAI Compatible</SelectItem>
                          <SelectItem value="custom">🔧 Custom</SelectItem>
                        </>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>
                  {form.connectionMode === "local" ? "Endpoint URL" : "Base URL"}
                  {form.connectionMode === "local" && <span className="text-muted-foreground text-xs ml-2">(e.g. http://192.168.1.100:11434)</span>}
                </Label>
                <Input value={form.baseUrl} onChange={e => setForm(f => ({ ...f, baseUrl: e.target.value }))} placeholder={DEFAULT_URLS[form.type] || "https://api.openai.com"} />
              </div>

              <div className="space-y-2">
                <Label>Model</Label>
                <Input value={form.model} onChange={e => setForm(f => ({ ...f, model: e.target.value }))} placeholder={form.connectionMode === "local" ? "llama3, mistral, codellama..." : "gpt-4o, claude-3.5-sonnet..."} required />
              </div>

              {form.connectionMode === "remote" && (
                <div className="space-y-2">
                  <Label>API Key <span className="text-muted-foreground text-xs">(optional — uses built-in if empty)</span></Label>
                  <Input type="password" value={form.apiKey} onChange={e => setForm(f => ({ ...f, apiKey: e.target.value }))} placeholder="sk-..." />
                </div>
              )}

              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Priority (1-10)</Label>
                  <Input type="number" min={1} max={10} value={form.priority} onChange={e => setForm(f => ({ ...f, priority: parseInt(e.target.value) || 5 }))} />
                </div>
                <div className="space-y-2">
                  <Label>Max Retries</Label>
                  <Input type="number" min={0} max={10} value={form.maxRetries} onChange={e => setForm(f => ({ ...f, maxRetries: parseInt(e.target.value) || 3 }))} />
                </div>
                <div className="space-y-2">
                  <Label>Timeout (ms)</Label>
                  <Input type="number" min={1000} max={120000} value={form.timeoutMs} onChange={e => setForm(f => ({ ...f, timeoutMs: parseInt(e.target.value) || 30000 }))} />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Rate Limit <span className="text-xs text-muted-foreground">/min</span></Label>
                  <Input type="number" min={0} value={form.rateLimit} onChange={e => setForm(f => ({ ...f, rateLimit: parseInt(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-2">
                  <Label>Cost In <span className="text-xs text-muted-foreground">$/1K tok</span></Label>
                  <Input type="number" min={0} step={0.001} value={form.costPerInputToken} onChange={e => setForm(f => ({ ...f, costPerInputToken: parseFloat(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-2">
                  <Label>Cost Out <span className="text-xs text-muted-foreground">$/1K tok</span></Label>
                  <Input type="number" min={0} step={0.001} value={form.costPerOutputToken} onChange={e => setForm(f => ({ ...f, costPerOutputToken: parseFloat(e.target.value) || 0 }))} />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={createMutation.isPending || updateMutation.isPending}>
                {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editingId ? "Update Provider" : "Create Provider"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2">
        {(["all", "local", "remote"] as const).map(m => (
          <Button key={m} variant={filterMode === m ? "default" : "outline"} size="sm" onClick={() => setFilterMode(m)} className="capitalize">
            {m === "local" && <Monitor className="h-3.5 w-3.5 mr-1.5" />}
            {m === "remote" && <Globe className="h-3.5 w-3.5 mr-1.5" />}
            {m === "all" && <Cpu className="h-3.5 w-3.5 mr-1.5" />}
            {m} ({m === "all" ? providers?.length || 0 : m === "local" ? localCount : remoteCount})
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-44" />)}</div>
      ) : !filtered?.length ? (
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Server className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground">No {filterMode !== "all" ? filterMode : ""} providers configured yet</p>
            <p className="text-xs text-muted-foreground mt-1">Add a provider to start routing AI requests</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(p => {
            const pt = PROVIDER_TYPES.find(t => t.value === p.type);
            return (
              <Card key={p.id} className="bg-card/50 backdrop-blur border-border/50 hover:border-primary/20 transition-colors">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`h-10 w-10 rounded-lg flex items-center justify-center text-lg ${p.status === "active" ? "bg-emerald-500/10" : p.status === "error" ? "bg-red-500/10" : "bg-amber-500/10"}`}>
                        {pt?.icon || "🤖"}
                      </div>
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          {p.name}
                          <div className={`h-2 w-2 rounded-full ${p.status === "active" ? "bg-emerald-400" : p.status === "error" ? "bg-red-400" : "bg-amber-400"}`} />
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">{p.model}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {["ollama", "lmstudio", "vllm", "textgen"].includes(p.type) && (
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => discoverMutation.mutate({ id: p.id })} disabled={discoverMutation.isPending} title="Discover models">
                          {discoverMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => testMutation.mutate({ id: p.id })} disabled={testMutation.isPending} title="Test connection">
                        {testMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TestTube className="h-3.5 w-3.5" />}
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(p)} title="Edit">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate({ id: p.id })} title="Delete">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    <Badge variant="outline" className="text-xs gap-1">
                      {modeIcon((p as any).connectionMode || "remote")}
                      {(p as any).connectionMode || "remote"}
                    </Badge>
                    <Badge variant="outline" className="text-xs">{pt?.label || p.type}</Badge>
                    <Badge variant="outline" className={`text-xs ${statusColor(p.status)}`}>{p.status}</Badge>
                    {(p as any).rateLimit > 0 && <Badge variant="outline" className="text-xs">{(p as any).rateLimit}/min</Badge>}
                  </div>
                  {p.baseUrl && (
                    <p className="text-[10px] text-muted-foreground font-mono mb-2 truncate">{p.baseUrl}</p>
                  )}
                  <div className="grid grid-cols-5 gap-2 text-center">
                    <div>
                      <p className="text-sm font-bold">{p.totalRequests}</p>
                      <p className="text-[10px] text-muted-foreground">Requests</p>
                    </div>
                    <div>
                      <p className="text-sm font-bold">{p.avgScore?.toFixed(1) || "—"}</p>
                      <p className="text-[10px] text-muted-foreground">Score</p>
                    </div>
                    <div>
                      <p className="text-sm font-bold">{p.avgLatency ? `${Math.round(p.avgLatency)}` : "—"}</p>
                      <p className="text-[10px] text-muted-foreground">ms</p>
                    </div>
                    <div>
                      <p className="text-sm font-bold">P{p.priority}</p>
                      <p className="text-[10px] text-muted-foreground">Priority</p>
                    </div>
                    <div>
                      <p className="text-sm font-bold">${((p as any).totalCost || 0).toFixed(2)}</p>
                      <p className="text-[10px] text-muted-foreground">Cost</p>
                    </div>
                  </div>
                  {(p as any).availableModels && Array.isArray((p as any).availableModels) && (p as any).availableModels.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-border/30">
                      <p className="text-[10px] text-muted-foreground mb-1">Available models ({(p as any).availableModels.length}):</p>
                      <div className="flex flex-wrap gap-1">
                        {((p as any).availableModels as string[]).slice(0, 6).map((m: string) => (
                          <Badge key={m} variant="secondary" className="text-[10px] py-0">{m}</Badge>
                        ))}
                        {(p as any).availableModels.length > 6 && <Badge variant="secondary" className="text-[10px] py-0">+{(p as any).availableModels.length - 6}</Badge>}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
