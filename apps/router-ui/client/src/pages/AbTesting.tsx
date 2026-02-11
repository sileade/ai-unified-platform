import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, FlaskConical, Trophy, Loader2, Clock, CheckCircle, XCircle } from "lucide-react";
import { toast } from "sonner";

export default function AbTesting() {
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState({ name: "", prompt: "", systemPrompt: "", providerIds: [] as number[] });
  const utils = trpc.useUtils();
  const { data: tests, isLoading } = trpc.abTests.list.useQuery();
  const { data: providers } = trpc.providers.list.useQuery();
  const createMutation = trpc.abTests.create.useMutation({
    onSuccess: () => { utils.abTests.list.invalidate(); setIsOpen(false); setForm({ name: "", prompt: "", systemPrompt: "", providerIds: [] }); toast.success("A/B test started"); },
    onError: (e: any) => toast.error(e.message),
  });

  function toggleProvider(id: number) {
    setForm(f => ({
      ...f,
      providerIds: f.providerIds.includes(id) ? f.providerIds.filter(p => p !== id) : [...f.providerIds, id],
    }));
  }

  const statusIcon = (s: string) => {
    if (s === "completed") return <CheckCircle className="h-3.5 w-3.5 text-emerald-400" />;
    if (s === "running") return <Loader2 className="h-3.5 w-3.5 text-blue-400 animate-spin" />;
    if (s === "failed") return <XCircle className="h-3.5 w-3.5 text-red-400" />;
    return <Clock className="h-3.5 w-3.5 text-amber-400" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">A/B Testing</h1>
          <p className="text-muted-foreground text-sm mt-1">Compare multiple AI providers on the same prompt</p>
        </div>
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-2" />New Test</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Create A/B Test</DialogTitle></DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="space-y-4">
              <div className="space-y-2">
                <Label>Test Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Code generation comparison" required />
              </div>
              <div className="space-y-2">
                <Label>Prompt</Label>
                <Textarea value={form.prompt} onChange={e => setForm(f => ({ ...f, prompt: e.target.value }))} placeholder="Write a function that..." rows={4} required />
              </div>
              <div className="space-y-2">
                <Label>System Prompt <span className="text-xs text-muted-foreground">(optional)</span></Label>
                <Input value={form.systemPrompt} onChange={e => setForm(f => ({ ...f, systemPrompt: e.target.value }))} placeholder="You are an expert..." />
              </div>
              <div className="space-y-2">
                <Label>Select Providers (min 2)</Label>
                <div className="flex flex-wrap gap-2">
                  {providers?.map(p => (
                    <Badge key={p.id} variant={form.providerIds.includes(p.id) ? "default" : "outline"} className="cursor-pointer text-xs"
                      onClick={() => toggleProvider(p.id)}>
                      {p.name} ({p.model})
                    </Badge>
                  ))}
                </div>
                {providers && providers.length === 0 && <p className="text-xs text-muted-foreground">No providers available. Add providers first.</p>}
              </div>
              <Button type="submit" className="w-full" disabled={createMutation.isPending || form.providerIds.length < 2}>
                {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Start A/B Test
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : !tests?.length ? (
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <FlaskConical className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground">No A/B tests yet</p>
            <p className="text-xs text-muted-foreground mt-1">Create a test to compare providers side by side</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {tests.map(test => {
            const results = test.results ? (typeof test.results === "string" ? JSON.parse(test.results) : test.results) : null;
            const winner = results?.winner;
            return (
              <Card key={test.id} className="bg-card/50 backdrop-blur border-border/50">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {statusIcon(test.status)}
                      <CardTitle className="text-base">{test.name}</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">{test.status}</Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground bg-secondary/30 rounded-lg p-2 font-mono mb-3 line-clamp-2">{test.prompt}</p>
                  {results && results.comparisons && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">Results:</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(results.comparisons as any[]).map((c: any, i: number) => (
                          <div key={i} className={`rounded-lg border p-3 text-xs ${c.providerId === winner?.providerId ? "border-emerald-400/30 bg-emerald-500/5" : "border-border/50"}`}>
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-medium">{c.providerName || `Provider #${c.providerId}`}</span>
                              {c.providerId === winner?.providerId && <Trophy className="h-3.5 w-3.5 text-amber-400" />}
                            </div>
                            <div className="flex gap-3 text-muted-foreground">
                              <span>Score: <strong className="text-foreground">{c.score}/9</strong></span>
                              <span>Latency: <strong className="text-foreground">{c.latencyMs}ms</strong></span>
                            </div>
                            {c.response && <p className="mt-1 line-clamp-2 text-muted-foreground">{c.response.slice(0, 150)}...</p>}
                          </div>
                        ))}
                      </div>
                      {winner && (
                        <p className="text-xs text-emerald-400 mt-2">
                          Winner: {winner.providerName} (Score: {winner.score}/9, {winner.latencyMs}ms)
                        </p>
                      )}
                    </div>
                  )}
                  <p className="text-[10px] text-muted-foreground mt-2">
                    Created: {new Date(test.createdAt).toLocaleString()}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
