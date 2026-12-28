import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const pin = (key: string, latitude: number) => ({ key, latitude, longitude: 10.18 });
const me = { latitude: 36.8, longitude: 10.18 };

test("the view holds you and the three nearest pins; without a location, every pin", async () => {
  const { pointsToShow } = await import("../packages/frontend/src/events/play-map-pins.js");
  const pins = [pin("far", 37.9), pin("a", 36.81), pin("c", 36.9), pin("b", 36.82)];
  assert.deepEqual(pointsToShow(pins, null), pins);
  assert.deepEqual(
    pointsToShow(pins, me).map((point) => point.latitude),
    [36.8, 36.81, 36.82, 36.9],
  );
});

async function locate(answer: "found" | "denied") {
  const { React, rtl } = await openFlowDom(() => ({}));
  let asked = 0;
  Object.defineProperty(window.navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(found: (at: object) => void, refused: (error: object) => void) {
        asked++;
        if (answer === "found") found({ coords: { ...me, accuracy: 30 }, timestamp: Date.now() });
        else refused({ code: 1 });
      },
    },
  });
  const { useMapLocation } = await import("../packages/frontend/src/events/use-map-location.js");
  const view = rtl.renderHook(() => useMapLocation());
  void React;
  return { view, rtl, asked: () => asked };
}

test("opening the map asks for the location once, and a tap asks again", async () => {
  const { view, rtl, asked } = await locate("found");
  try {
    await rtl.waitFor(() => assert.deepEqual(view.result.current.location, me));
    assert.equal(asked(), 1);
    await rtl.act(() => view.result.current.locate());
    assert.equal(view.result.current.off, false);
  } finally {
    rtl.cleanup();
  }
});

test("a refusal stays quiet until the person asks for their location", async () => {
  const { view, rtl, asked } = await locate("denied");
  try {
    await rtl.waitFor(() => assert.equal(asked(), 1));
    assert.equal(view.result.current.location, null);
    assert.equal(view.result.current.off, false);
    await rtl.act(() => view.result.current.locate());
    assert.equal(view.result.current.off, true);
  } finally {
    rtl.cleanup();
  }
});
