import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RefreshCw, Search, AlertTriangle, AlertCircle, Info, Bug, Flame, Filter } from "lucide-react";
import { useState, useMemo, useEffect, useRef } from "react";

const LEVEL_CONFIG: Record<string, { color: string; icon: typeof Info; bg: string }> = {
  debug: { color: "text-gray-400", icon: Bug, bg: "bg-gray-500/10" },
  info: { color: "text-blue-400", icon: Info, bg: "bg-blue-500/10" },
  warn: { color: "text-yellow-400", icon: AlertTriangle, bg: "bg-yellow-500/10" },
  error: { color: "text-red-400", icon: AlertCircle, bg: "bg-red-500/10" },
  critical: { color: "text-red-600", icon: Flame, bg: "bg-red-600/10" },
};

export default function Logs() {
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: logs, isLoading, refetch } = trpc.logs.list.useQuery(
    { level: levelFilter !== "all" ? levelFilter as any : undefined, limit: 300 },
    { refetchInterval: 3000 }
  );
  const { data: stats } = trpc.logs.stats.useQuery(undefined, { refetchInterval: 5000 });

  const filteredLogs = useMemo(() => {
    if (!logs) return [];
    let filtered = [...logs];
    if (sourceFilter) {
      filtered = filtered.filter((l: any) => l.source?.toLowerCase().includes(sourceFilter.toLowerCase()));
    }
    if (searchQuery) {
      filtered = filtered.filter((l: any) =>
        l.message?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        l.event?.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    return filtered.reverse(); // oldest first for log view
  }, [logs, sourceFilter, searchQuery]);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filteredLogs, autoScroll]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">System Logs</h1>
          <p className="text-sm text-muted-foreground">Real-time event stream — Dozzle-style log viewer</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4 mr-2" /> Refresh
        </Button>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-4 gap-3">
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <Info className="h-4 w-4 text-blue-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="text-lg font-bold">{stats?.total ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-yellow-500/10 flex items-center justify-center">
              <AlertTriangle className="h-4 w-4 text-yellow-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Warnings</p>
              <p className="text-lg font-bold">{stats?.warnings ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-red-500/10 flex items-center justify-center">
              <AlertCircle className="h-4 w-4 text-red-400" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Errors</p>
              <p className="text-lg font-bold">{stats?.errors ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/50 border-border/50">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-red-600/10 flex items-center justify-center">
              <Flame className="h-4 w-4 text-red-600" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Critical</p>
              <p className="text-lg font-bold">{stats?.critical ?? 0}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="bg-card/50 border-border/50">
        <CardContent className="p-3">
          <div className="flex items-center gap-3">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Select value={levelFilter} onValueChange={setLevelFilter}>
              <SelectTrigger className="w-[140px] h-8 text-xs">
                <SelectValue placeholder="Level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Levels</SelectItem>
                <SelectItem value="debug">Debug</SelectItem>
                <SelectItem value="info">Info</SelectItem>
                <SelectItem value="warn">Warning</SelectItem>
                <SelectItem value="error">Error</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
              </SelectContent>
            </Select>
            <Input
              placeholder="Filter by source..."
              value={sourceFilter}
              onChange={e => setSourceFilter(e.target.value)}
              className="h-8 text-xs max-w-[200px]"
            />
            <div className="relative flex-1">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search messages..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="h-8 text-xs pl-7"
              />
            </div>
            <Button
              variant={autoScroll ? "default" : "outline"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setAutoScroll(!autoScroll)}
            >
              Auto-scroll {autoScroll ? "ON" : "OFF"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Log stream */}
      <Card className="bg-[#0d1117] border-border/50">
        <CardHeader className="py-2 px-4 border-b border-border/30">
          <div className="flex items-center justify-between">
            <CardTitle className="text-xs font-mono text-muted-foreground">
              {filteredLogs.length} entries {isLoading && "— loading..."}
            </CardTitle>
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-xs text-muted-foreground">Live</span>
            </div>
          </div>
        </CardHeader>
        <ScrollArea className="h-[500px]" ref={scrollRef}>
          <div className="p-2 font-mono text-xs space-y-0.5">
            {filteredLogs.length === 0 && !isLoading && (
              <div className="text-center py-12 text-muted-foreground">
                No log entries found. Events will appear here as the system processes requests.
              </div>
            )}
            {filteredLogs.map((log: any, i: number) => {
              const config = LEVEL_CONFIG[log.level] || LEVEL_CONFIG.info;
              const Icon = config.icon;
              const time = log.createdAt ? new Date(log.createdAt).toLocaleTimeString("en-US", { hour12: false, fractionalSecondDigits: 3 }) : "";
              return (
                <div
                  key={log.id || i}
                  className={`flex items-start gap-2 px-2 py-1 rounded hover:bg-white/5 ${config.bg} border-l-2 ${
                    log.level === "critical" ? "border-red-600" :
                    log.level === "error" ? "border-red-400" :
                    log.level === "warn" ? "border-yellow-400" :
                    log.level === "info" ? "border-blue-400" : "border-gray-500"
                  }`}
                >
                  <span className="text-gray-500 shrink-0 w-[85px]">{time}</span>
                  <Icon className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${config.color}`} />
                  <Badge variant="outline" className={`text-[10px] px-1.5 py-0 shrink-0 ${config.color} border-current/30`}>
                    {log.level?.toUpperCase()}
                  </Badge>
                  <span className="text-cyan-400 shrink-0 max-w-[120px] truncate">[{log.source}]</span>
                  <span className="text-purple-400 shrink-0">{log.event}</span>
                  <span className="text-gray-300 break-all">{log.message}</span>
                  {log.providerId && (
                    <Badge variant="outline" className="text-[10px] px-1 py-0 shrink-0 text-green-400 border-green-400/30">
                      P:{log.providerId}
                    </Badge>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </Card>
    </div>
  );
}
