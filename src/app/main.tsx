import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { Analytics } from "@vercel/analytics/react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import "./motion.css";
import { App } from "./App";
import { registerServiceWorker } from "./registerServiceWorker";
import { PanelBoundary } from "../shared/components/PanelBoundary";
import { applyEmbedMode } from "./embed";
import { readStored } from "../shared/hooks/usePersistentState";
import { openTraffic } from "../features/map/openingTraffic";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 20_000, refetchOnWindowFocus: false },
  },
});

applyEmbedMode(document.documentElement, window.location);
registerServiceWorker();
if (readStored("skytrace-live", true)) openTraffic(window.location.search, window.innerWidth, window.innerHeight);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <PanelBoundary label="app" reload frameClassName="app-error">
          <App />
        </PanelBoundary>
      </MotionConfig>
    </QueryClientProvider>
    <Analytics />
  </StrictMode>,
);
