import { expect, type Page, test } from "@playwright/test";
import type { ModelViewTransform2 } from "scenerystack/phetcommon";
import type { DragListener, Node, Path } from "scenerystack/scenery";
import type { MeasuringTapeNode, ResetAllButton } from "scenerystack/scenery-phet";
import type { AccordionBox } from "scenerystack/sun";
import type { FlowModel } from "../../src/flow/model/FlowModel.js";
import type { MysteryQuantity } from "../../src/under-pressure/model/MysteryPoolModel.js";
import type { PoolScene } from "../../src/under-pressure/model/PoolScene.js";
import type { UnderPressureModel } from "../../src/under-pressure/model/UnderPressureModel.js";
import type { WaterTowerModel } from "../../src/water-tower/model/WaterTowerModel.js";

test.setTimeout(30_000);

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page)).toEqual([]);
});

type ReviewSim = {
  simScreens: [
    { model: UnderPressureModel; view: Node },
    { model: FlowModel; view: Node },
    { model: WaterTowerModel; view: Node },
  ];
  selectedScreenProperty: { value: unknown };
};

declare global {
  interface Window {
    instrumentTestSim: ReviewSim;
    spoken: string[];
    findNodes: (screen: number, className: string) => Node[];
  }
}

async function launch(page: Page, screen: number, locale = "en"): Promise<void> {
  await page.goto(`/?initialScreen=${screen}&locale=${locale}&ea`);
  await page.waitForSelector("#sim");
  await page.waitForFunction(() => {
    const sim = (window as unknown as { phet: { joist: { sim?: ReviewSim } } }).phet?.joist?.sim;
    if (!sim?.simScreens[2]?.view) {
      return false;
    }
    window.instrumentTestSim = sim;
    return true;
  });
}

function instrument(page: Page, name: string | RegExp) {
  return page.locator('div.a11y-pdom-element[tabindex="0"]').filter({ hasText: name }).filter({ visible: true });
}

test("mystery choices hide the numeric value and restore the normal sliders", async ({ page }) => {
  await launch(page, 1);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model as UnderPressureModel;
    const scenes = model.sceneProperty.value.constructor as typeof PoolScene;
    model.sceneProperty.value = scenes.MYSTERY;
  });
  await expect(page.getByRole("slider", { name: "Fluid Density", exact: true })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Gravity", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => {
      const sliders: Array<{ opacity: number; pdomVisible: boolean }> = [];
      const visit = (node: Node) => {
        if (node.constructor.name === "UnitSlider") {
          sliders.push({ opacity: node.opacity, pdomVisible: node.pdomVisible });
        }
        node.children.forEach(visit);
      };
      visit(window.instrumentTestSim.simScreens[0].view);
      return sliders.filter((slider) => slider.opacity === 0 && !slider.pdomVisible).length;
    }),
  ).toBe(1);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model as UnderPressureModel;
    const quantities = model.mysteryPool.mysteryQuantityProperty.value.constructor as typeof MysteryQuantity;
    model.mysteryPool.mysteryQuantityProperty.value = quantities.GRAVITY;
  });
  await expect(page.getByRole("slider", { name: "Gravity", exact: true })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Fluid Density", exact: true })).toBeVisible();
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model as UnderPressureModel;
    const scenes = model.sceneProperty.value.constructor as typeof PoolScene;
    model.sceneProperty.value = scenes.SQUARE;
  });
  await expect(page.getByRole("slider", { name: "Gravity", exact: true })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Fluid Density", exact: true })).toBeVisible();
});

test("barometer descriptions follow pressure, probe position and units", async ({ page }) => {
  await launch(page, 1);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model as UnderPressureModel;
    const barometer = model.barometers[0];
    if (barometer) {
      barometer.positionProperty.value = barometer.positionProperty.value.plusXY(4, -4.5);
      barometer.isActiveProperty.value = true;
    }
  });
  const barometer = instrument(page, /^Barometer 1$/);
  await expect(barometer).toHaveAccessibleDescription(/kPa\. Probe at x 0.0, y -2.5 m/);
  await barometer.focus();
  await page.keyboard.down("ArrowUp");
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: holds the key down for a fixed time; the test measures how far it moved.
  await page.waitForTimeout(250);
  await page.keyboard.up("ArrowUp");
  await expect(barometer).not.toHaveAccessibleDescription(/y -2.5 m/);
  await page.getByRole("radio", { name: "English", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(barometer).toHaveAccessibleDescription(/psi\. Probe at x 0.0, y -[\d.]+ ft/);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model as UnderPressureModel;
    const sensor = model.barometers[0];
    if (sensor) {
      sensor.positionProperty.value = sensor.positionProperty.value.plusXY(8, 0);
    }
  });
  await expect(barometer).toHaveAccessibleDescription(/No reading/);
});

test("flow instruments expose speed and every flux meter reading while paused", async ({ page }) => {
  await launch(page, 2);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[1].model as FlowModel;
    model.isPlayingProperty.value = false;
    model.fluxMeter.isVisibleProperty.value = true;
    const sensor = model.velocitySensors[0];
    if (sensor) {
      sensor.positionProperty.value = sensor.positionProperty.value.plusXY(-1, -2.5);
      sensor.isActiveProperty.value = true;
    }
  });
  await expect(instrument(page, /^Speedometer 1$/)).toHaveAccessibleDescription(/1.6 m\/s\. Probe at x 0.0, y -2.0 m/);
  const meter = instrument(page, /^Flux Meter$/);
  await expect(meter).toHaveAccessibleDescription(
    /Flow Rate: 5000 L\/s\. Area: 3.14 m²\. Flux: 1591.55 L\/\(m²·s\).*x -3.0 m/,
  );
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[1].model as FlowModel;
    model.pipe.flowRateProperty.value = 10;
  });
  await expect(instrument(page, /^Speedometer 1$/)).toHaveAccessibleDescription(/3.2 m\/s/);
  await expect(meter).toHaveAccessibleDescription(/Flow Rate: 10000 L\/s/);
});

test("the hose lowers normally and stays above ground when its aim changes", async ({ page }) => {
  await launch(page, 3);
  await page.getByRole("checkbox", { name: "Hose", exact: true }).focus();
  await page.keyboard.press("Space");
  const height = instrument(page, /^Hose Height$/);
  await height.focus();
  await page.keyboard.down("ArrowDown");
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: holds the key down for a fixed time; the test measures how far it moved.
  await page.waitForTimeout(250);
  await page.keyboard.up("ArrowDown");
  const lowered = await page.evaluate(
    () => (window.instrumentTestSim.simScreens[2].model as WaterTowerModel).hose.outletYProperty.value,
  );
  expect(lowered).toBeLessThan(9);
  expect(lowered).toBeGreaterThanOrEqual(6);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[2].model as WaterTowerModel;
    model.hose.angleProperty.value = 0;
    model.hose.outletYProperty.value = 1;
    model.hose.angleProperty.value = Math.PI / 2;
  });
  expect(
    await page.evaluate(
      () => (window.instrumentTestSim.simScreens[2].model as WaterTowerModel).hose.outletYProperty.value,
    ),
  ).toBe(6);
  await height.focus();
  await page.keyboard.down("ArrowUp");
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: holds the key down for a fixed time; the test measures how far it moved.
  await page.waitForTimeout(250);
  await page.keyboard.up("ArrowUp");
  const raised = await page.evaluate(
    () => (window.instrumentTestSim.simScreens[2].model as WaterTowerModel).hose.outletYProperty.value,
  );
  expect(raised).toBeGreaterThan(6);
  expect(raised).toBeLessThanOrEqual(14);
});

test("instrument descriptions use localized text", async ({ page }) => {
  await launch(page, 1, "fr");
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model as UnderPressureModel;
    const sensor = model.barometers[0];
    if (sensor) {
      sensor.positionProperty.value = sensor.positionProperty.value.plusXY(4, -4.5);
      sensor.isActiveProperty.value = true;
    }
  });
  await expect(instrument(page, /^Baromètre 1$/)).toHaveAccessibleDescription(/kPa\. Sonde à x 0.0, y -2.5 m/);
});

test("a probe inside the rendered hose samples water pressure", async ({ page }) => {
  await launch(page, 3);
  await page.getByRole("checkbox", { name: "Hose", exact: true }).focus();
  await page.keyboard.press("Space");
  const reading = await page.evaluate(() => {
    const screen = window.instrumentTestSim.simScreens[2];
    const model = screen.model;
    const hoseNodes: Node[] = [];
    const visit = (node: Node) => {
      if (node.constructor.name === "HoseNode") {
        hoseNodes.push(node);
      }
      node.children.forEach(visit);
    };
    visit(screen.view);
    const hoseNode = hoseNodes[0];
    const pipe = hoseNode?.children[0] as Path;
    const listener = hoseNode?.children[1]?.inputListeners.find(
      (input) => input.constructor.name === "DragListener",
    ) as DragListener;
    const probe = model.waterTower.baseCenterProperty.value.plusXY(7, 0.75);
    const viewPoint = (listener.transform as ModelViewTransform2).modelToViewPosition(probe);
    return {
      insideArtwork: pipe.shape?.containsPoint(viewPoint),
      pressure: model.getPressureAt(probe.x, probe.y),
      expected: model.getAirPressure(9) + 1000 * 9.8 * (9 - probe.y),
      air: model.getAirPressure(probe.y),
    };
  });
  expect(reading.insideArtwork).toBe(true);
  expect(reading.pressure).toBeCloseTo(reading.expected, 6);
  expect(reading.pressure).not.toBe(reading.air);
});

/** Finds the nodes of a class on one screen. Runs in the page. */
function findNodesSource(): void {
  window.findNodes = (screen, className) => {
    const found: Node[] = [];
    const visit = (node: Node) => {
      if (node.constructor.name === className) {
        found.push(node);
      }
      node.children.forEach(visit);
    };
    visit((window.instrumentTestSim.simScreens[screen] as { view: Node }).view);
    return found;
  };
}

/** Keeps everything put in an aria-live region, which is cleared soon after. Runs in the page. */
function recordSpeech(): void {
  window.spoken = [];
  for (const region of document.querySelectorAll("[aria-live]")) {
    new MutationObserver(() => window.spoken.push(region.textContent ?? "")).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }
}

async function holdKey(page: Page, key: string, milliseconds: number): Promise<void> {
  await page.keyboard.down(key);
  // biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: holds the key down for a fixed time; the test measures how far it moved.
  await page.waitForTimeout(milliseconds);
  await page.keyboard.up(key);
}

test("instruments keep moving for as long as an arrow key is held", async ({ page }) => {
  await launch(page, 2);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[1].model;
    model.fluxMeter.isVisibleProperty.value = true;
    for (const sensor of [model.barometers[0], model.velocitySensors[0]]) {
      if (sensor) {
        sensor.positionProperty.value = sensor.positionProperty.value.plusXY(-5 - sensor.positionProperty.value.x, 0);
        sensor.isActiveProperty.value = true;
      }
    }
  });
  const readX = () =>
    page.evaluate(() => {
      const model = window.instrumentTestSim.simScreens[1].model;
      return [
        model.barometers[0]?.positionProperty.value.x ?? 0,
        model.velocitySensors[0]?.positionProperty.value.x ?? 0,
        model.fluxMeter.xProperty.value,
      ];
    });
  const before = await readX();
  for (const name of [/^Barometer 1$/, /^Speedometer 1$/, /^Flux Meter$/]) {
    await instrument(page, name).focus();
    await holdKey(page, "ArrowRight", 1000);
    await expect(instrument(page, name)).toBeFocused();
  }
  const after = await readX();
  // Each travels at least 1.5 m/s; one or two frames of movement would be under 0.2 m.
  for (let i = 0; i < before.length; i++) {
    expect((after[i] as number) - (before[i] as number)).toBeGreaterThan(0.8);
  }
});

test("the ruler's close button stays on the ruler", async ({ page }) => {
  await launch(page, 1);
  await page.evaluate(findNodesSource);
  await page.getByRole("checkbox", { name: "Ruler", exact: true }).focus();
  await page.keyboard.press("Space");
  const ruler = page.getByRole("application", { name: "Ruler", exact: true });
  const measure = () =>
    page.evaluate(() => {
      const body = (window.findNodes(0, "RulerNode")[0] as Node).globalBounds;
      const button = (window.findNodes(0, "CloseButton")[0] as Node).globalBounds;
      return {
        rulerLeft: body.minX,
        offsetX: button.minX - body.minX,
        offsetY: button.maxY - body.minY,
      };
    });
  const before = await measure();
  await ruler.focus();
  await holdKey(page, "ArrowLeft", 500);
  const after = await measure();
  expect(after.rulerLeft).toBeLessThan(before.rulerLeft - 20);
  for (const position of [before, after]) {
    expect(Math.abs(position.offsetX)).toBeLessThan(2);
    expect(Math.abs(position.offsetY)).toBeLessThan(2);
  }
  await page.getByRole("button", { name: "Close", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(ruler).toHaveCount(0);
});

test("a mystery fluid's streams match its pool", async ({ page }) => {
  await launch(page, 1);
  await page.evaluate(findNodesSource);
  const fills = await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model;
    model.sceneProperty.value = (model.sceneProperty.value.constructor as typeof PoolScene).MYSTERY;
    model.mysteryPool.inputFaucet.flowRateProperty.value = 1;
    const colorOf = (node: Node | undefined) => (node as Path).getFillValue()?.toString();
    return [0, 1, 2].map((choice) => {
      model.mysteryPool.fluidChoiceProperty.value = choice;
      const pool = window.findNodes(0, "PoolNode")[3] as Node;
      const faucets = window.findNodes(0, "PoolFaucetsNode")[2] as Node;
      return [colorOf(pool.children[1]), colorOf(faucets.children[0]), colorOf(faucets.children[2])];
    });
  });
  for (const [pool, input, drain] of fills) {
    expect(input).toBe(pool);
    expect(drain).toBe(pool);
  }
  expect(new Set(fills.map(([pool]) => pool)).size).toBe(3);
});

test("Reset All restores the measuring tape and the accordion boxes", async ({ page }) => {
  await launch(page, 3);
  await page.evaluate(findNodesSource);
  const read = () =>
    page.evaluate(() => {
      const tape = window.findNodes(2, "MeasuringTapeNode")[0] as MeasuringTapeNode;
      const boxes = [0, 1, 2].flatMap((screen) =>
        ["GravityAccordionBox", "FluidDensityAccordionBox", "FlowRateAccordionBox"].flatMap((name) =>
          window.findNodes(screen, name).map((box) => (box as AccordionBox).expandedProperty.value),
        ),
      );
      const { basePositionProperty: base, tipPositionProperty: tip } = tape;
      return { tape: [base.value.x, base.value.y, tip.value.x, tip.value.y], boxes };
    });
  const initial = await read();
  expect(initial.boxes).toHaveLength(5);
  await page.evaluate(() => {
    const tape = window.findNodes(2, "MeasuringTapeNode")[0] as MeasuringTapeNode;
    tape.basePositionProperty.value = tape.basePositionProperty.value.plusXY(5, 5);
    tape.tipPositionProperty.value = tape.tipPositionProperty.value.plusXY(1, 5);
    for (const screen of [0, 1, 2]) {
      for (const name of ["GravityAccordionBox", "FluidDensityAccordionBox", "FlowRateAccordionBox"]) {
        for (const box of window.findNodes(screen, name)) {
          const expandedProperty = (box as AccordionBox).expandedProperty;
          expandedProperty.value = !expandedProperty.value;
        }
      }
    }
  });
  expect(await read()).not.toEqual(initial);
  await page.evaluate(() => {
    for (const screen of [0, 1, 2]) {
      (window.findNodes(screen, "ResetAllButton")[0] as ResetAllButton).pdomClick();
    }
  });
  await expect.poll(read).toEqual(initial);
});

test("every movable object on a screen has its own name", async ({ page }) => {
  for (const screen of [1, 2, 3]) {
    await launch(page, screen);
    await page.evaluate((index) => {
      const { model } = window.instrumentTestSim.simScreens[index] as ReviewSim["simScreens"][number];
      for (const sensor of [...model.barometers, ...model.velocitySensors]) {
        sensor.isActiveProperty.value = true;
      }
      if ("chamberPool" in model) {
        model.sceneProperty.value = (model.sceneProperty.value.constructor as typeof PoolScene).CHAMBER;
      }
      if ("hose" in model) {
        model.hose.isEnabledProperty.value = true;
      }
    }, screen - 1);
    const movables = page.locator('[role="application"][tabindex="0"]').filter({ visible: true });
    await expect(movables).not.toHaveCount(0);
    const names = await movables.evaluateAll((elements) => elements.map((element) => element.ariaLabel));
    expect(names).not.toContain(null);
    expect(new Set(names).size).toBe(names.length);
    if (screen === 1) {
      expect(names).toContain("Weight 1, 500 kilograms");
    }
    if (screen === 2) {
      expect(names).toContain("Top Pipe Handle 3 of 7");
    }
    if (screen === 3) {
      expect(names).toContain("Hose Height");
      await expect(page.getByRole("slider", { name: "Faucet Flow Rate", exact: true })).toHaveCount(1);
    }
  }
});

test("moving a pipe handle or a weight announces the result", async ({ page }) => {
  await launch(page, 2);
  await page.evaluate(recordSpeech);
  const handle = instrument(page, /^Top Pipe Handle 4 of 7$/);
  await handle.focus();
  await holdKey(page, "ArrowDown", 300);
  await expect(handle).toHaveAccessibleDescription(/Pipe wall at y -\d.\d m\. Pipe is 1.\d m tall here\./);
  await expect.poll(() => page.evaluate(() => window.spoken.join(" "))).toMatch(/Pipe is 1.\d m tall here/);

  await launch(page, 1);
  await page.evaluate(recordSpeech);
  await page.evaluate(() => {
    const model = window.instrumentTestSim.simScreens[0].model;
    model.sceneProperty.value = (model.sceneProperty.value.constructor as typeof PoolScene).CHAMBER;
    const mass = model.chamberPool.masses[0];
    if (mass) {
      // Beside the narrow opening, so one step to the left lets it go over the shaft.
      mass.positionProperty.value = mass.positionProperty.value.plusXY(-2.7 - mass.positionProperty.value.x, 0.5);
      mass.isDraggingProperty.value = true;
    }
  });
  await instrument(page, /^Weight 1, 500 kilograms$/).focus();
  await holdKey(page, "ArrowLeft", 50);
  await expect
    .poll(() => page.evaluate(() => window.spoken.join(" ")))
    .toMatch(/Narrow column surface at y -1.17, wide column surface at y -0.67 m/);
});
