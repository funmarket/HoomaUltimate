import assert from "node:assert/strict";
import test from "node:test";

test("Play location picker preselects only the requested approved Pitch", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>");
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { GameLocationPicker } =
      await import("../packages/frontend/src/game-location/GameLocationPicker.tsx");
    const pitches = [
      {
        place: {
          id: "place-1",
          name: "North Pitch",
          city: "Tunis",
          houma: null,
          address: "1 Road",
          imageUrl: null,
        },
      },
      {
        place: {
          id: "place-2",
          name: "South Pitch",
          city: "Tunis",
          houma: null,
          address: "2 Road",
          imageUrl: null,
        },
      },
    ] as never[];
    const ui = await import("@hooma/ui");
    await ui.setInterfaceProduct("play");
    await ui.changeInterfaceLanguage("fr", { explicit: false });
    const view = render(
      React.createElement(GameLocationPicker, { initialPlaceId: "place-1", pitches }),
    );

    await waitFor(() => assert.ok(view.getByText("Selected HOOMA Pitch")));
    assert.ok(view.getByText("North Pitch"));
    assert.equal(
      (view.container.querySelector('input[name="placeId"]') as HTMLInputElement).value,
      "place-1",
    );
    fireEvent.click(view.getByRole("button", { name: "Clear" }));
    view.rerender(
      React.createElement(GameLocationPicker, { initialPlaceId: "place-1", pitches: [...pitches] }),
    );
    assert.equal(view.container.querySelector('input[name="placeId"]'), null);
    // The default Team Challenge consumer stays in English, even when Play copy is cached.
    assert.ok(view.getByText("Where are you playing?"));
    view.rerender(React.createElement(GameLocationPicker, { pitches, play: true }));
    assert.ok(view.getByText("Vous jouez où ?"));
    cleanup();
    await ui.changeInterfaceLanguage("en", { explicit: false });
    await ui.setInterfaceProduct("home");
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
