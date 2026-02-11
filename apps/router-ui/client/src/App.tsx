import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import DashboardLayout from "./components/DashboardLayout";
import Home from "./pages/Home";
import Chat from "./pages/Chat";
import Providers from "./pages/Providers";
import Agents from "./pages/Agents";
import RoutingRules from "./pages/RoutingRules";
import TrainingBox from "./pages/TrainingBox";
import Analytics from "./pages/Analytics";
import Logs from "./pages/Logs";
import Analyzer from "./pages/Analyzer";
import Decisions from "./pages/Decisions";
import HealthMonitor from "./pages/HealthMonitor";
import SettingsPage from "./pages/Settings";
import AbTesting from "./pages/AbTesting";
// v2.0+ Strategic Modules
import Discovery from "./pages/Discovery";
import Resources from "./pages/Resources";
import EventBus from "./pages/EventBus";
import Memory from "./pages/Memory";
import HaluGuard from "./pages/HaluGuard";
import Signals from "./pages/Signals";
import FineTuning from "./pages/FineTuning";
import FallbackChains from "./pages/FallbackChains";
import Telemetry from "./pages/Telemetry";
import LoadBalancer from "./pages/LoadBalancer";
import EmbeddedModel from "./pages/EmbeddedModel";
import QueryOptimizer from "./pages/QueryOptimizer";
import Budget from "./pages/Budget";

function Router() {
  return (
    <DashboardLayout>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/chat" component={Chat} />
        <Route path="/providers" component={Providers} />
        <Route path="/agents" component={Agents} />
        <Route path="/routing" component={RoutingRules} />
        <Route path="/training" component={TrainingBox} />
        <Route path="/analytics" component={Analytics} />
        <Route path="/logs" component={Logs} />
        <Route path="/analyzer" component={Analyzer} />
        <Route path="/decisions" component={Decisions} />
        <Route path="/health" component={HealthMonitor} />
        <Route path="/settings" component={SettingsPage} />
        <Route path="/ab-testing" component={AbTesting} />
        {/* v2.0+ Strategic Modules */}
        <Route path="/discovery" component={Discovery} />
        <Route path="/resources" component={Resources} />
        <Route path="/event-bus" component={EventBus} />
        <Route path="/memory" component={Memory} />
        <Route path="/haluguard" component={HaluGuard} />
        <Route path="/signals" component={Signals} />
        <Route path="/fine-tuning" component={FineTuning} />
        <Route path="/fallback-chains" component={FallbackChains} />
        <Route path="/telemetry" component={Telemetry} />
        <Route path="/load-balancer" component={LoadBalancer} />
        <Route path="/embedded-model" component={EmbeddedModel} />
        <Route path="/query-optimizer" component={QueryOptimizer} />
        <Route path="/budget" component={Budget} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </DashboardLayout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
