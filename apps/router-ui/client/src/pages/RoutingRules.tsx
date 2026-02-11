import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Route, Trash2, Pencil, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function RoutingRules() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", pattern: "", category: "", preferredProviderId: undefined as number | undefined,
    fallbackProviderId: undefined as number | undefined, minScore: 7, priority: 5,
  });

  const utils = trpc.useUtils();
  const { data: rules, isLoading } = trpc.routing.list.useQuery();
  const { data: providers } = trpc.providers.list.useQuery();

  const createMutation = trpc.routing.create.useMutation({
    onSuccess: () => { utils.routing.list.invalidate(); setIsDialogOpen(false); resetForm(); toast.success("Rule created"); },
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.routing.update.useMutation({
    onSuccess: () => { utils.routing.list.invalidate(); setIsDialogOpen(false); resetForm(); toast.success("Rule updated"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.routing.remove.useMutation({
    onSuccess: () => { utils.routing.list.invalidate(); toast.success("Rule deleted"); },
    onError: (e) => toast.error(e.message),
  });

  function resetForm() {
    setForm({ name: "", pattern: "", category: "", preferredProviderId: undefined, fallbackProviderId: undefined, minScore: 7, priority: 5 });
    setEditingId(null);
  }

  function openEdit(r: any) {
    setForm({
      name: r.name, pattern: r.pattern || "", category: r.category || "",
      preferredProviderId: r.preferredProviderId || undefined,
      fallbackProviderId: r.fallbackProviderId || undefined,
      minScore: r.minScore, priority: r.priority,
    });
    setEditingId(r.id);
    setIsDialogOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data = {
      ...form,
      pattern: form.pattern || undefined,
      category: form.category || undefined,
    };
    if (editingId) {
      updateMutation.mutate({ id: editingId, ...data });
    } else {
      createMutation.mutate(data);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Routing Rules</h1>
          <p className="text-muted-foreground text-sm mt-1">Configure automatic provider selection based on request patterns</p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={(o) => { setIsDialogOpen(o); if (!o) resetForm(); }}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-2" />Add Rule</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingId ? "Edit Rule" : "Create Routing Rule"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>Rule Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Code questions" required />
              </div>
              <div className="space-y-2">
                <Label>Pattern <span className="text-muted-foreground text-xs">(regex to match prompts)</span></Label>
                <Input value={form.pattern} onChange={e => setForm(f => ({ ...f, pattern: e.target.value }))} placeholder="(code|programming|function|bug)" />
              </div>
              <div className="space-y-2">
                <Label>Category</Label>
                <Input value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} placeholder="coding, writing, analysis..." />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Preferred Provider</Label>
                  <Select value={form.preferredProviderId ? String(form.preferredProviderId) : "none"} onValueChange={(v) => setForm(f => ({ ...f, preferredProviderId: v === "none" ? undefined : parseInt(v) }))}>
                    <SelectTrigger><SelectValue placeholder="Select..." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {providers?.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Fallback Provider</Label>
                  <Select value={form.fallbackProviderId ? String(form.fallbackProviderId) : "none"} onValueChange={(v) => setForm(f => ({ ...f, fallbackProviderId: v === "none" ? undefined : parseInt(v) }))}>
                    <SelectTrigger><SelectValue placeholder="Select..." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {providers?.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Min Score</Label>
                  <Input type="number" min={0} max={9} value={form.minScore} onChange={e => setForm(f => ({ ...f, minScore: parseInt(e.target.value) || 7 }))} />
                </div>
                <div className="space-y-2">
                  <Label>Priority (1-10)</Label>
                  <Input type="number" min={1} max={10} value={form.priority} onChange={e => setForm(f => ({ ...f, priority: parseInt(e.target.value) || 5 }))} />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={createMutation.isPending || updateMutation.isPending}>
                {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editingId ? "Update Rule" : "Create Rule"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : !rules?.length ? (
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Route className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground">No routing rules configured</p>
            <p className="text-xs text-muted-foreground mt-1">The router will use performance-based auto-selection</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rules.map(r => (
            <Card key={r.id} className="bg-card/50 backdrop-blur border-border/50">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${r.isActive ? "bg-primary/10" : "bg-muted"}`}>
                      <Route className={`h-4 w-4 ${r.isActive ? "text-primary" : "text-muted-foreground"}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{r.name}</p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {r.pattern && <Badge variant="outline" className="text-[10px] font-mono">{r.pattern}</Badge>}
                        {r.category && <Badge variant="outline" className="text-[10px]">{r.category}</Badge>}
                        <Badge variant="outline" className="text-[10px]">Priority: {r.priority}</Badge>
                        <Badge variant="outline" className="text-[10px]">Min: {r.minScore}/9</Badge>
                        <Badge variant="outline" className={`text-[10px] ${r.isActive ? "border-emerald-400/30 text-emerald-400" : "border-red-400/30 text-red-400"}`}>
                          {r.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate({ id: r.id })}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
