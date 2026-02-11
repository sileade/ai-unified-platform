import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, Send, Sparkles, User, Zap, Layers, Bot, ChevronDown, ChevronUp } from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  score?: number;
  providerName?: string;
  mode?: string;
  retries?: number;
  allResponses?: Array<{
    providerId: number;
    providerName: string;
    content: string;
    score: number;
    reason: string;
    latencyMs: number;
    status: string;
  }>;
};

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 7 ? "text-emerald-400 bg-emerald-400/10" : score >= 5 ? "text-amber-400 bg-amber-400/10" : "text-red-400 bg-red-400/10";
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${color}`}>{score.toFixed(1)}/9</span>;
}

export default function Chat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"single" | "parallel" | "agent">("single");
  const [selectedProvider, setSelectedProvider] = useState<string>("auto");
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [minScore, setMinScore] = useState(7);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  const { data: providersList } = trpc.providers.list.useQuery();
  const { data: agentsList } = trpc.agents.list.useQuery();

  const sendMutation = trpc.chat.send.useMutation({
    onSuccess: (result) => {
      const msg: ChatMessage = {
        role: "assistant",
        content: result.bestResponse?.content || "No response received. All providers may have failed.",
        score: result.bestResponse?.score,
        providerName: result.bestResponse?.providerName,
        mode: mode,
        retries: result.totalRetries,
        allResponses: result.allResponses,
      };
      setMessages(prev => [...prev, msg]);
    },
    onError: (error) => {
      toast.error("Request failed: " + error.message);
      setMessages(prev => [...prev, { role: "assistant", content: `Error: ${error.message}` }]);
    },
  });

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || sendMutation.isPending) return;

    setMessages(prev => [...prev, { role: "user", content: trimmed }]);
    setInput("");

    const params: any = { prompt: trimmed, mode, minScore };
    if (mode === "single" && selectedProvider !== "auto") {
      params.providerId = parseInt(selectedProvider);
    }
    if (mode === "parallel" && providersList) {
      params.providerIds = providersList.map(p => p.id);
    }
    if (mode === "agent" && selectedAgent) {
      params.agentId = parseInt(selectedAgent);
    }
    sendMutation.mutate(params);
  };

  const modeIcon = mode === "parallel" ? Layers : mode === "agent" ? Bot : Zap;
  const ModeIcon = modeIcon;

  return (
    <div className="flex flex-col h-[calc(100vh-5rem)]">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Chat</h1>
          <p className="text-muted-foreground text-sm mt-1">Test AI routing with different modes</p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap gap-3 mb-4">
        <Select value={mode} onValueChange={(v: any) => setMode(v)}>
          <SelectTrigger className="w-[160px] bg-secondary/50">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="single"><div className="flex items-center gap-2"><Zap className="h-3.5 w-3.5" />Single</div></SelectItem>
            <SelectItem value="parallel"><div className="flex items-center gap-2"><Layers className="h-3.5 w-3.5" />Parallel</div></SelectItem>
            <SelectItem value="agent"><div className="flex items-center gap-2"><Bot className="h-3.5 w-3.5" />Agent</div></SelectItem>
          </SelectContent>
        </Select>

        {mode === "single" && (
          <Select value={selectedProvider} onValueChange={setSelectedProvider}>
            <SelectTrigger className="w-[200px] bg-secondary/50">
              <SelectValue placeholder="Auto-select provider" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto-select (best)</SelectItem>
              {providersList?.map(p => (
                <SelectItem key={p.id} value={String(p.id)}>{p.name} — {p.model}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {mode === "agent" && (
          <Select value={selectedAgent} onValueChange={setSelectedAgent}>
            <SelectTrigger className="w-[200px] bg-secondary/50">
              <SelectValue placeholder="Select agent" />
            </SelectTrigger>
            <SelectContent>
              {agentsList?.map(a => (
                <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Select value={String(minScore)} onValueChange={(v) => setMinScore(parseInt(v))}>
          <SelectTrigger className="w-[140px] bg-secondary/50">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[5, 6, 7, 8, 9].map(s => (
              <SelectItem key={s} value={String(s)}>Min score: {s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Messages */}
      <Card className="flex-1 bg-card/50 backdrop-blur border-border/50 flex flex-col overflow-hidden">
        <ScrollArea className="flex-1 p-4">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-muted-foreground">
              <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
                <ModeIcon className="h-8 w-8 text-primary" />
              </div>
              <p className="text-sm font-medium">Send a message to test AI routing</p>
              <p className="text-xs mt-1">Mode: {mode} | Min quality score: {minScore}/9</p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg, idx) => (
                <div key={idx} className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  {msg.role === "assistant" && (
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                      <Sparkles className="h-4 w-4 text-primary" />
                    </div>
                  )}
                  <div className={`max-w-[80%] ${msg.role === "user" ? "" : ""}`}>
                    <div className={`rounded-lg px-4 py-2.5 ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-secondary/50 text-foreground"}`}>
                      {msg.role === "assistant" ? (
                        <div className="prose prose-sm prose-invert max-w-none">
                          <Streamdown>{msg.content}</Streamdown>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                      )}
                    </div>
                    {msg.role === "assistant" && (msg.score !== undefined || msg.providerName) && (
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 px-1">
                        {msg.score !== undefined && <ScoreBadge score={msg.score} />}
                        {msg.providerName && (
                          <Badge variant="outline" className="text-[10px]">{msg.providerName}</Badge>
                        )}
                        {msg.mode && (
                          <Badge variant="outline" className="text-[10px]">{msg.mode}</Badge>
                        )}
                        {msg.retries !== undefined && msg.retries > 0 && (
                          <Badge variant="outline" className="text-[10px] border-amber-400/30 text-amber-400">
                            {msg.retries} retries
                          </Badge>
                        )}
                        {msg.allResponses && msg.allResponses.length > 1 && (
                          <button
                            onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
                            className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                          >
                            {expandedIdx === idx ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            {msg.allResponses.length} responses
                          </button>
                        )}
                      </div>
                    )}
                    {/* Expanded parallel responses */}
                    {expandedIdx === idx && msg.allResponses && (
                      <div className="mt-2 space-y-2 pl-1">
                        {msg.allResponses.map((resp, ri) => (
                          <div key={ri} className="p-3 rounded-lg bg-secondary/30 border border-border/30 text-sm">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge variant="outline" className="text-[10px]">{resp.providerName}</Badge>
                              <ScoreBadge score={resp.score} />
                              <span className="text-[10px] text-muted-foreground">{resp.latencyMs}ms</span>
                              <Badge variant="outline" className={`text-[10px] ${
                                resp.status === "success" ? "border-emerald-400/30 text-emerald-400" :
                                resp.status === "rejected" ? "border-amber-400/30 text-amber-400" :
                                "border-red-400/30 text-red-400"
                              }`}>{resp.status}</Badge>
                            </div>
                            <p className="text-xs text-muted-foreground line-clamp-3">{resp.content || resp.reason}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {msg.role === "user" && (
                    <div className="h-8 w-8 rounded-full bg-secondary flex items-center justify-center shrink-0 mt-1">
                      <User className="h-4 w-4 text-secondary-foreground" />
                    </div>
                  )}
                </div>
              ))}
              {sendMutation.isPending && (
                <div className="flex items-start gap-3">
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <Sparkles className="h-4 w-4 text-primary" />
                  </div>
                  <div className="rounded-lg bg-secondary/50 px-4 py-2.5">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Processing via {mode} mode...</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </ScrollArea>

        {/* Input */}
        <div className="p-4 border-t border-border/50">
          <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="flex gap-2 items-end">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
              placeholder="Type your message..."
              className="flex-1 max-h-32 resize-none min-h-9 bg-secondary/30"
              rows={1}
            />
            <Button type="submit" size="icon" disabled={!input.trim() || sendMutation.isPending} className="shrink-0 h-[38px] w-[38px]">
              {sendMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
