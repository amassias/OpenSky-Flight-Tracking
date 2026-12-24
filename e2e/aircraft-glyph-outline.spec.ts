import { expect, test } from "@playwright/test";

test("the generic aircraft has a solid fuselage in the DOM and in small map textures", async ({ page }) => {
  // Load the app's glyph module through Vite without starting the live map.
  await page.route("**/glyph-test", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("/glyph-test");
  const result = await page.evaluate(async () => {
    const glyphModule = "/src/features/map/aircraftGlyph.ts";
    const stylesModule = "/src/app/styles.css?inline";
    const { aircraftGlyph, glyphImageUrl } = await import(glyphModule);
    const { default: css } = await import(stylesModule);
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    const marker = document.createElement("div");
    marker.className = "aircraft-marker";
    marker.innerHTML = aircraftGlyph({}).glyph;
    document.body.append(marker);
    const stroke = getComputedStyle(marker.querySelector("path")!).stroke;

    const image = new Image();
    image.src = glyphImageUrl(aircraftGlyph({}).glyph, "#ffcc00", "#2b2300");
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 16, 16);
    const fuselage = [7, 8].map(row => context.getImageData(12, row, 1, 1).data[0]);
    return { stroke, fuselage };
  });

  expect(result.fuselage.every(red => red > 220), result.fuselage.join(", ")).toBe(true);
  expect(result.stroke).toBe("none");
});
