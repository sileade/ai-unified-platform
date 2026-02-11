import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DollarSign, TrendingDown, AlertTriangle, PiggyBank, BarChart3 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";

const COLORS = ["oklch(0.7 0.18 250)", "oklch(0.7 0.2 160)", "oklch(0.7 0.18 300)", "oklch(0.75 0.15 80)", "oklch(0.65 0.22 25)"];

const dailySpending = Array.from({ length: 7 }, (_, i) => ({
  day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i],
  cost: 1.2 + Math.random() * 3,
}));

const providerCosts = [
  { name: "OpenAI", value: 12.40 },
  { name: "Anthropic", value: 8.20 },
  { name: "Google", value: 3.10 },
  { name: "Groq", value: 0.80 },
  { name: "Local", value: 0 },
];

export default function Budget() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Budget Manager</h1>
        <p className="text-muted-foreground text-sm mt-1">AI cost tracking, budget enforcement, and spending optimization</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Today's Spend</p><p className="text-2xl font-bold mt-1">$2.84</p></div>
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center"><DollarSign className="h-5 w-5 text-primary" /></div></div>
          <div className="mt-2 h-1.5 bg-secondary rounded-full overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: "28.4%" }} /></div>
          <p className="text-[10px] text-muted-foreground mt-1">28.4% of $10.00 daily limit</p>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Monthly Spend</p><p className="text-2xl font-bold mt-1">$24.50</p></div>
          <div className="h-10 w-10 rounded-xl bg-chart-2/10 flex items-center justify-center"><BarChart3 className="h-5 w-5 text-chart-2" /></div></div>
          <div className="mt-2 h-1.5 bg-secondary rounded-full overflow-hidden"><div className="h-full bg-chart-2 rounded-full" style={{ width: "24.5%" }} /></div>
          <p className="text-[10px] text-muted-foreground mt-1">24.5% of $100.00 monthly limit</p>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Projected Monthly</p><p className="text-2xl font-bold mt-1 text-amber-400">$78.20</p></div>
          <div className="h-10 w-10 rounded-xl bg-amber-400/10 flex items-center justify-center"><TrendingDown className="h-5 w-5 text-amber-400" /></div></div>
        </CardContent></Card>
        <Card className="bg-card/50 backdrop-blur border-border/50"><CardContent className="p-5">
          <div className="flex items-center justify-between"><div><p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Saved by Local AI</p><p className="text-2xl font-bold mt-1 text-emerald-400">$12.30</p></div>
          <div className="h-10 w-10 rounded-xl bg-emerald-400/10 flex items-center justify-center"><PiggyBank className="h-5 w-5 text-emerald-400" /></div></div>
        </CardContent></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" />Daily Spending</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={dailySpending}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.28 0.025 260)" />
                <XAxis dataKey="day" tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} />
                <YAxis tick={{ fill: "oklch(0.65 0.02 260)", fontSize: 11 }} tickFormatter={v => `$${v}`} />
                <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} formatter={(v: number) => [`$${v.toFixed(2)}`, "Cost"]} />
                <Bar dataKey="cost" fill="oklch(0.65 0.2 250)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold flex items-center gap-2"><DollarSign className="h-4 w-4 text-primary" />Cost by Provider</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={providerCosts.filter(p => p.value > 0)} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name} $${value}`}>
                  {providerCosts.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: "oklch(0.19 0.02 260)", border: "1px solid oklch(0.28 0.025 260)", borderRadius: "8px", color: "oklch(0.92 0.01 250)" }} formatter={(v: number) => [`$${v.toFixed(2)}`, "Cost"]} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
