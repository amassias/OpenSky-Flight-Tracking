import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Approaches } from "./AirportLive";

afterEach(() => { vi.unstubAllGlobals(); });

test("credits SkyLink and hides cached PDFs after a failed refresh", async () => {
  const client = new QueryClient();
  const queryKey = ["airport-charts", "LFPG"];
  client.setQueryData(queryKey, [{ name: "ILS 08", url: "https://example.org/a.pdf" }]);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
  render(<QueryClientProvider client={client}><Approaches icao="LFPG" /></QueryClientProvider>);
  expect(screen.getByText(/ILS 08/)).toBeInTheDocument();
  expect.soft(screen.queryByText(/SkyLink/)).toBeInTheDocument();
  await client.refetchQueries({ queryKey });
  await waitFor(() => expect(screen.queryByText(/ILS 08/)).toBeNull());
});
