import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Bot, Trash2, Pencil, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function Agents() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", description: "", systemPrompt: "", mode: "single" as "single" | "parallel" | "chain",
    minScore: 7, maxRetries: 3,
  });

  const utils = trpc.useUtils();
  const { data: agents, isLoading } = trpc.agents.list.useQuery();

  const createMutation = trpc.agents.create.useMutation({
    onSuccess: () => { utils.agents.list.invalidate(); setIsDialogOpen(false); resetForm(); toast.success("Agent created"); },
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.agents.update.useMutation({
    onSuccess: () => { utils.agents.list.invalidate(); setIsDialogOpen(false); resetForm(); toast.success("Agent updated"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.agents.remove.useMutation({
    onSuccess: () => { utils.agents.list.invalidate(); toast.success("Agent deleted"); },
    onError: (e) => toast.error(e.message),
  });

  function resetForm() {
    setForm({ name: "", description: "", systemPrompt: "", mode: "single", minScore: 7, maxRetries: 3 });
    setEditingId(null);
  }

  function openEdit(a: any) {
    setForm({
      name: a.name, description: a.description || "", systemPrompt: a.systemPrompt,
      mode: a.mode, minScore: a.minScore, maxRetries: a.maxRetries,
    });
    setEditingId(a.id);
    setIsDialogOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editingId) {
      updateMutation.mutate({ id: editingId, ...form, description: form.description || undefined });
    } else {
      createMutation.mutate({ ...form, description: form.description || undefined });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agents</h1>
          <p className="text-muted-foreground text-sm mt-1">Create AI agents with custom prompts and processing logic</p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={(o) => { setIsDialogOpen(o); if (!o) resetForm(); }}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-2" />Create Agent</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingId ? "Edit Agent" : "Create New Agent"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Code Reviewer" required />
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Reviews code for quality and security..." />
              </div>
              <div className="space-y-2">
                <Label>System Prompt</Label>
                <Textarea
                  value={form.systemPrompt}
                  onChange={e => setForm(f => ({ ...f, systemPrompt: e.target.value }))}
                  placeholder="You are an expert code reviewer. Analyze the provided code for..."
                  rows={5}
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Mode</Label>
                  <Select value={form.mode} onValueChange={(v: any) => setForm(f => ({ ...f, mode: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="single">Single</SelectItem>
                      <SelectItem value="parallel">Parallel</SelectItem>
                      <SelectItem value="chain">Chain</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Min Score</Label>
                  <Input type="number" min={0} max={9} value={form.minScore} onChange={e => setForm(f => ({ ...f, minScore: parseInt(e.target.value) || 7 }))} />
                </div>
                <div className="space-y-2">
                  <Label>Max Retries</Label>
                  <Input type="number" min={0} max={10} value={form.maxRetries} onChange={e => setForm(f => ({ ...f, maxRetries: parseInt(e.target.value) || 3 }))} />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={createMutation.isPending || updateMutation.isPending}>
                {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editingId ? "Update Agent" : "Create Agent"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : !agents?.length ? (
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Bot className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground">No agents created yet</p>
            <p className="text-xs text-muted-foreground mt-1">Create an agent with a custom system prompt to get started</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map(a => (
            <Card key={a.id} className="bg-card/50 backdrop-blur border-border/50">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${a.isActive ? "bg-primary/10" : "bg-muted"}`}>
                      <Bot className={`h-4 w-4 ${a.isActive ? "text-primary" : "text-muted-foreground"}`} />
                    </div>
                    <div>
                      <CardTitle className="text-base">{a.name}</CardTitle>
                      {a.description && <p className="text-xs text-muted-foreground mt-0.5">{a.description}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(a)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate({ id: a.id })}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground line-clamp-2 mb-3 bg-secondary/30 rounded-lg p-2 font-mono">
                  {a.systemPrompt}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="text-xs">{a.mode}</Badge>
                  <Badge variant="outline" className="text-xs">Min: {a.minScore}/9</Badge>
                  <Badge variant="outline" className="text-xs">Retries: {a.maxRetries}</Badge>
                  <Badge variant="outline" className="text-xs">{a.totalRuns} runs</Badge>
                  {a.avgScore > 0 && (
                    <Badge variant="outline" className={`text-xs ${a.avgScore >= 7 ? "border-emerald-400/30 text-emerald-400" : "border-amber-400/30 text-amber-400"}`}>
                      Avg: {a.avgScore.toFixed(1)}/9
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
