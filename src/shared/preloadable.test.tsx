import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it } from "vitest";
import { preloadable } from "./preloadable";

const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>;

describe("preloadable", () => {
  it("renders at once, with no fallback frame, after it was preloaded", async () => {
    const [Component, preload] = preloadable(async () => Hello);
    await preload();
    render(<Suspense fallback={<p>waiting</p>}><Component name="Ada" /></Suspense>);
    expect(screen.getByText("Hello Ada")).toBeInTheDocument();
    expect(screen.queryByText("waiting")).not.toBeInTheDocument();
  });

  it("loads on demand when nothing preloaded it", async () => {
    const [Component] = preloadable(async () => Hello);
    render(<Suspense fallback={<p>waiting</p>}><Component name="Ada" /></Suspense>);
    expect(await screen.findByText("Hello Ada")).toBeInTheDocument();
  });
});
