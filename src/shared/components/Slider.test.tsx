import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RangeSlider } from "./Slider";

it("keeps the two handles in order", () => {
  const change = vi.fn();
  render(<RangeSlider labels={["Low", "High"]} min={0} max={100} step={10} value={[20, 60]} format={String} onChange={change} />);
  fireEvent.change(screen.getByRole("slider", { name: "Low" }), { target: { value: "90" } });
  expect(change).toHaveBeenLastCalledWith([60, 60]);
  fireEvent.change(screen.getByRole("slider", { name: "High" }), { target: { value: "0" } });
  expect(change).toHaveBeenLastCalledWith([20, 20]);
});
