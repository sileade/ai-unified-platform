import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Database, FileText, TrendingUp, CheckCircle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

function ExportButtons({ providerId }: { providerId: number }) {
  const jsonlMutation = trpc.trainingBox.exportJsonl.useMutation({
    onSuccess: (result) => {
      const blob = new Blob([result.data], { type: "application/jsonl" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = result.filename; a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${result.filename}`);
    },
    onError: (e: any) => toast.error(e.message),
  });
  const csvMutation = trpc.trainingBox.exportCsv.useMutation({
    onSuccess: (result) => {
      const blob = new Blob([result.data], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = result.filename; a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${result.filename}`);
    },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <div className="flex gap-1">
      <Button variant="outline" size="sm" onClick={() => jsonlMutation.mutate({ providerId, onlyUseful: true })} disabled={jsonlMutation.isPending}>
        {jsonlMutation.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1" />}
        JSONL
      </Button>
      <Button variant="outline" size="sm" onClick={() => csvMutation.mutate({ providerId })} disabled={csvMutation.isPending}>
        {csvMutation.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1" />}
        CSV
      </Button>
    </div>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 7 ? "text-emerald-400 bg-emerald-400/10" : score >= 5 ? "text-amber-400 bg-amber-400/10" : "text-red-400 bg-red-400/10";
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${color}`}>{score.toFixed(1)}</span>;
}

export default function TrainingBox() {
  const [selectedProvider, setSelectedProvider] = useState<string>("");
  const { data: providers } = trpc.providers.list.useQuery();

  const providerId = selectedProvider ? parseInt(selectedProvider) : undefined;

  const { data: entries, isLoading: entriesLoading } = trpc.trainingBox.entries.useQuery(
    { providerId: providerId! },
    { enabled: !!providerId }
  );
  const { data: stats, isLoading: statsLoading } = trpc.trainingBox.stats.useQuery(
    { providerId: providerId! },
    { enabled: !!providerId }
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Training Box</h1>
          <p className="text-muted-foreground text-sm mt-1">Per-provider request history, responses, and quality scores for training</p>
        </div>
        <div className="flex items-center gap-2">
        <Select value={selectedProvider} onValueChange={setSelectedProvider}>
          <SelectTrigger className="w-[250px] bg-secondary/50">
            <SelectValue placeholder="Select a provider..." />
          </SelectTrigger>
          <SelectContent>
            {providers?.map(p => (
              <SelectItem key={p.id} value={String(p.id)}>{p.name} — {p.model}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {providerId && <ExportButtons providerId={providerId} />}
        </div>
      </div>

      {!providerId ? (
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Database className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground">Select a provider to view its training data</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {statsLoading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20" />)
            ) : (
              <>
                <Card className="bg-card/50 backdrop-blur border-border/50">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                      <FileText className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{stats?.total ?? 0}</p>
                      <p className="text-xs text-muted-foreground">Total Entries</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-card/50 backdrop-blur border-border/50">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center">
                      <TrendingUp className="h-5 w-5 text-chart-2" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{(stats?.avgScore ?? 0).toFixed(1)}/9</p>
                      <p className="text-xs text-muted-foreground">Avg Score</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-card/50 backdrop-blur border-border/50">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center">
                      <CheckCircle className="h-5 w-5 text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{stats?.useful ?? 0}</p>
                      <p className="text-xs text-muted-foreground">Useful Responses</p>
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
          </div>

          {/* Entries List */}
          <Card className="bg-card/50 backdrop-blur border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Database className="h-4 w-4 text-primary" />
                Training Data Entries
              </CardTitle>
            </CardHeader>
            <CardContent>
              {entriesLoading ? (
                <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
              ) : !entries?.length ? (
                <p className="text-sm text-muted-foreground py-8 text-center">No training data for this provider yet</p>
              ) : (
                <ScrollArea className="h-[500px]">
                  <div className="space-y-3">
                    {entries.map(entry => (
                      <div key={entry.id} className="p-3 rounded-lg bg-secondary/30 border border-border/30">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            {entry.score !== null && <ScoreBadge score={entry.score} />}
                            {entry.category && <Badge variant="outline" className="text-[10px]">{entry.category}</Badge>}
                            <Badge variant="outline" className={`text-[10px] ${entry.isUseful ? "border-emerald-400/30 text-emerald-400" : "border-red-400/30 text-red-400"}`}>
                              {entry.isUseful ? "Useful" : "Not useful"}
                            </Badge>
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {new Date(entry.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-0.5">Prompt</p>
                            <p className="text-xs line-clamp-2">{entry.prompt}</p>
                          </div>
                          {entry.response && (
                            <div>
                              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-0.5">Response</p>
                              <p className="text-xs text-muted-foreground line-clamp-3">{entry.response}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
