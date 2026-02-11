import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Settings2, Bell, Webhook, FolderOpen, Play, Square, Plus, Trash2, Pencil, Loader2, Timer } from "lucide-react";
import { toast } from "sonner";

function WebhooksTab() {
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "custom" as string, url: "", events: ["*"] });
  const utils = trpc.useUtils();
  const { data: webhooks, isLoading } = trpc.webhookRoutes.list.useQuery();
  const { data: eventTypes } = trpc.webhookRoutes.eventTypes.useQuery();
  const createMutation = trpc.webhookRoutes.create.useMutation({
    onSuccess: () => { utils.webhookRoutes.list.invalidate(); setIsOpen(false); toast.success("Webhook created"); },
    onError: (e: any) => toast.error(e.message),
  });
  const deleteMutation = trpc.webhookRoutes.remove.useMutation({
    onSuccess: () => { utils.webhookRoutes.list.invalidate(); toast.success("Webhook deleted"); },
    onError: (e: any) => toast.error(e.message),
  });
  const toggleMutation = trpc.webhookRoutes.update.useMutation({
    onSuccess: () => { utils.webhookRoutes.list.invalidate(); },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Webhooks</h3>
          <p className="text-sm text-muted-foreground">Send notifications to Telegram, Slack, Discord or custom endpoints</p>
        </div>
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-3.5 w-3.5 mr-1.5" />Add Webhook</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Add Webhook</DialogTitle></DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form as any); }} className="space-y-4">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="My Telegram Bot" required />
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={form.type} onValueChange={v => setForm(f => ({ ...f, type: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="telegram">Telegram</SelectItem>
                    <SelectItem value="slack">Slack</SelectItem>
                    <SelectItem value="discord">Discord</SelectItem>
                    <SelectItem value="custom">Custom URL</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>URL</Label>
                <Input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder={form.type === "telegram" ? "https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>" : "https://hooks.slack.com/..."} required />
              </div>
              <div className="space-y-2">
                <Label>Events</Label>
                <div className="flex flex-wrap gap-2">
                  {eventTypes?.map(et => (
                    <Badge key={et.value} variant={form.events.includes(et.value) ? "default" : "outline"} className="cursor-pointer text-xs"
                      onClick={() => setForm(f => ({
                        ...f, events: f.events.includes(et.value) ? f.events.filter(e => e !== et.value) : [...f.events, et.value]
                      }))}>
                      {et.label}
                    </Badge>
                  ))}
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Create Webhook
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {isLoading ? <Skeleton className="h-20" /> : !webhooks?.length ? (
        <Card className="bg-card/50"><CardContent className="py-8 text-center text-sm text-muted-foreground">No webhooks configured</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {webhooks.map(wh => (
            <Card key={wh.id} className="bg-card/50">
              <CardContent className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Webhook className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{wh.name}</p>
                    <p className="text-xs text-muted-foreground">{wh.type} · {wh.url?.slice(0, 40)}...</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={wh.isActive ?? true} onCheckedChange={(v) => toggleMutation.mutate({ id: wh.id, isActive: v })} />
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteMutation.mutate({ id: wh.id })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function HealthSchedulerTab() {
  const { data: status } = trpc.health.scheduler.status.useQuery(undefined, { refetchInterval: 5000 });
  const [interval, setInterval] = useState(5);
  const startMutation = trpc.health.scheduler.start.useMutation({
    onSuccess: () => toast.success("Health scheduler started"),
    onError: (e: any) => toast.error(e.message),
  });
  const stopMutation = trpc.health.scheduler.stop.useMutation({
    onSuccess: () => toast.success("Health scheduler stopped"),
    onError: (e: any) => toast.error(e.message),
  });
  const runNowMutation = trpc.health.runChecks.useMutation({
    onSuccess: () => toast.success("Health checks completed"),
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Health Check Scheduler</h3>
        <p className="text-sm text-muted-foreground">Automatically check provider health at regular intervals</p>
      </div>
      <Card className="bg-card/50">
        <CardContent className="py-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`h-3 w-3 rounded-full ${status?.running ? "bg-emerald-400 animate-pulse" : "bg-muted-foreground/30"}`} />
              <span className="text-sm font-medium">{status?.running ? "Running" : "Stopped"}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => runNowMutation.mutate()} disabled={runNowMutation.isPending}>
                {runNowMutation.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1.5" />}
                Run Now
              </Button>
            </div>
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1 space-y-2">
              <Label>Check Interval (minutes)</Label>
              <Input type="number" min={1} max={60} value={interval} onChange={e => setInterval(parseInt(e.target.value) || 5)} />
            </div>
            {status?.running ? (
              <Button variant="destructive" size="sm" onClick={() => stopMutation.mutate()} disabled={stopMutation.isPending}>
                <Square className="h-3.5 w-3.5 mr-1.5" />Stop
              </Button>
            ) : (
              <Button size="sm" onClick={() => startMutation.mutate({ intervalMinutes: interval })} disabled={startMutation.isPending}>
                <Play className="h-3.5 w-3.5 mr-1.5" />Start
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ProviderGroupsTab() {
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", strategy: "priority" as string });
  const utils = trpc.useUtils();
  const { data: groups, isLoading } = trpc.providerGroups.list.useQuery();
  const createMutation = trpc.providerGroups.create.useMutation({
    onSuccess: () => { utils.providerGroups.list.invalidate(); setIsOpen(false); toast.success("Group created"); },
    onError: (e: any) => toast.error(e.message),
  });
  const deleteMutation = trpc.providerGroups.remove.useMutation({
    onSuccess: () => { utils.providerGroups.list.invalidate(); toast.success("Group deleted"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Provider Groups</h3>
          <p className="text-sm text-muted-foreground">Group providers by task type with different routing strategies</p>
        </div>
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-3.5 w-3.5 mr-1.5" />Add Group</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Provider Group</DialogTitle></DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form as any); }} className="space-y-4">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Code Generation Pool" required />
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Best models for code tasks" />
              </div>
              <div className="space-y-2">
                <Label>Strategy</Label>
                <Select value={form.strategy} onValueChange={v => setForm(f => ({ ...f, strategy: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="priority">Priority-based</SelectItem>
                    <SelectItem value="round_robin">Round Robin</SelectItem>
                    <SelectItem value="random">Random</SelectItem>
                    <SelectItem value="least_loaded">Least Loaded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full" disabled={createMutation.isPending}>Create Group</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {isLoading ? <Skeleton className="h-20" /> : !groups?.length ? (
        <Card className="bg-card/50"><CardContent className="py-8 text-center text-sm text-muted-foreground">No groups created</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {groups.map(g => (
            <Card key={g.id} className="bg-card/50">
              <CardContent className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <FolderOpen className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{g.name}</p>
                    <p className="text-xs text-muted-foreground">{g.strategy} · {g.description || "No description"}</p>
                  </div>
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteMutation.mutate({ id: g.id })}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function GeneralSettingsTab() {
  const { data: settings, isLoading } = trpc.settings.list.useQuery();
  const upsertMutation = trpc.settings.upsert.useMutation({
    onSuccess: () => toast.success("Setting saved"),
    onError: (e: any) => toast.error(e.message),
  });
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");

  const defaults = [
    { key: "default_min_score", label: "Default Min Score", desc: "Minimum quality score threshold (0-9)", placeholder: "7" },
    { key: "default_max_retries", label: "Default Max Retries", desc: "Maximum retry attempts for low-quality responses", placeholder: "3" },
    { key: "parallel_timeout_ms", label: "Parallel Timeout (ms)", desc: "Timeout for parallel mode requests", placeholder: "60000" },
    { key: "quality_evaluator_model", label: "Quality Evaluator Model", desc: "Model used for judging response quality", placeholder: "built-in" },
    { key: "auto_recovery_enabled", label: "Auto Recovery", desc: "Automatically attempt to recover failed providers", placeholder: "true" },
    { key: "training_box_retention_days", label: "Training Box Retention (days)", desc: "How long to keep training data", placeholder: "90" },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">General Settings</h3>
        <p className="text-sm text-muted-foreground">Configure default behavior for the AI Router</p>
      </div>
      <div className="space-y-3">
        {defaults.map(d => {
          const current = settings?.find(s => s.key === d.key);
          return (
            <Card key={d.key} className="bg-card/50">
              <CardContent className="py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <p className="text-sm font-medium">{d.label}</p>
                    <p className="text-xs text-muted-foreground">{d.desc}</p>
                  </div>
                  <div className="flex items-center gap-2 w-40">
                    <Input
                      className="h-8 text-sm"
                      defaultValue={current?.value || ""}
                      placeholder={d.placeholder}
                      onBlur={(e) => {
                        if (e.target.value && e.target.value !== (current?.value || "")) {
                          upsertMutation.mutate({ key: d.key, value: e.target.value, description: d.desc });
                        }
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Configure system behavior, webhooks, health checks and provider groups</p>
      </div>
      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general"><Settings2 className="h-3.5 w-3.5 mr-1.5" />General</TabsTrigger>
          <TabsTrigger value="webhooks"><Bell className="h-3.5 w-3.5 mr-1.5" />Webhooks</TabsTrigger>
          <TabsTrigger value="health"><Timer className="h-3.5 w-3.5 mr-1.5" />Health Scheduler</TabsTrigger>
          <TabsTrigger value="groups"><FolderOpen className="h-3.5 w-3.5 mr-1.5" />Provider Groups</TabsTrigger>
        </TabsList>
        <TabsContent value="general"><GeneralSettingsTab /></TabsContent>
        <TabsContent value="webhooks"><WebhooksTab /></TabsContent>
        <TabsContent value="health"><HealthSchedulerTab /></TabsContent>
        <TabsContent value="groups"><ProviderGroupsTab /></TabsContent>
      </Tabs>
    </div>
  );
}
