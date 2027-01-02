import assert from "node:assert/strict";
import test from "node:test";
import type { MyPlaceItem } from "@hooma/contracts/places";

test("My Places opens existing controls without granting a contributor the owner's actions", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/places/mine",
  });
  // JSDOM does not implement native dialog presentation.
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of keys)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  // Reproduce an existing history stack where closing the hub previously reopened the editor.
  dom.window.history.replaceState({ idx: 0 }, "", "/athletes/venues/places/venue/edit");
  dom.window.history.pushState({ idx: 1 }, "", "/places/mine");
  const calls: string[] = [];
  const base: MyPlaceItem = {
    id: "fan",
    name: "Fan pitch",
    city: "Tunis",
    houma: null,
    countryCode: "TN",
    submissionOrigin: "FANHUB",
    moderationStatus: "APPROVED",
    pitchStatus: "APPROVED",
    submittedByMe: true,
    verifiedOwner: false,
    canManagePlace: false,
    canEditPitchListing: false,
  };
  const items: MyPlaceItem[] = [
    base,
    {
      ...base,
      id: "owner",
      name: "Owner pitch",
      verifiedOwner: true,
      canManagePlace: true,
      canEditPitchListing: true,
    },
    { ...base, id: "editable", name: "Editable pitch", canEditPitchListing: true },
    {
      ...base,
      id: "pending",
      name: "Pending pitch",
      moderationStatus: "PENDING",
      pitchStatus: "PENDING",
      canManagePlace: true,
    },
    {
      ...base,
      id: "spot",
      name: "Owned spot",
      pitchStatus: null,
      verifiedOwner: true,
      canManagePlace: true,
    },
    {
      ...base,
      id: "venue",
      name: "Owned Venue",
      pitchStatus: null,
      verifiedOwner: true,
      canManagePlace: true,
      venueRegistration: true,
    },
  ];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/places/mine") {
      calls.push(url.pathname + url.search);
      return Response.json(
        url.search
          ? { items: [{ ...base, id: "next", name: "Next pitch" }], nextCursor: null }
          : { items, nextCursor: "spot" },
      );
    }
    return Response.json({ slides: [] });
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      configurable: true,
      writable: true,
      value: React,
    });
    const { cleanup, render, waitFor, fireEvent, within } = await import("@testing-library/react");
    const { BrowserRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { MyPlacesPage } = await import("../packages/frontend/src/places/MyPlacesPage.tsx");
    try {
      const view = render(
        React.createElement(
          BrowserRouter,
          null,
          React.createElement(
            HoomaFrontendProvider,
            { transport: { baseUrl: "http://localhost" } },
            React.createElement(MyPlacesPage),
          ),
        ),
      );
      await waitFor(() => assert.ok(view.getByText("Fan pitch")));
      assert.ok(view.getByRole("heading", { name: "Places & Listings" }));
      assert.ok(within(view.getByRole("region", { name: "My Places" })).getByText("Owner pitch"));
      assert.ok(within(view.getByRole("region", { name: "My Places" })).getByText("Fan pitch"));
      assert.equal(view.queryByRole("region", { name: "My Venue Listings" }), null);
      assert.equal(
        view.getByRole("link", { name: "My Venue Listings" }).getAttribute("href"),
        "/athletes/venues/mine",
      );
      assert.equal(
        view.getByRole("link", { name: "My Places" }).getAttribute("aria-current"),
        "page",
      );
      assert.ok(view.getByText("Owner pitch"));
      const row = (name: string) => within(view.getByText(name).closest("li")!);
      assert.equal(row("Fan pitch").getByRole("link").getAttribute("href"), "/pitch/fan");
      assert.equal(
        row("Owner pitch").getByRole("link").getAttribute("href"),
        "/pitch/manage?placeId=owner",
      );
      assert.equal(
        row("Editable pitch").getByRole("link").getAttribute("href"),
        "/pitch/edit?placeId=editable",
      );
      assert.equal(row("Owned spot").getByRole("link").getAttribute("href"), "/places/spot/edit");
      assert.equal(row("Pending pitch").queryByRole("link"), null);
      assert.equal(
        row("Owned Venue").getByRole("link").getAttribute("href"),
        "/athletes/venues/places/venue/edit",
      );
      assert.equal(view.getAllByText("Owner pitch").length, 1);
      fireEvent.click(view.getByRole("button", { name: "Load more" }));
      await waitFor(() => assert.ok(view.getByText("Next pitch")));
      assert.deepEqual(calls, ["/api/v1/places/mine", "/api/v1/places/mine?after=spot"]);
      fireEvent.click(view.getByRole("button", { name: "Close" }));
      await waitFor(() => assert.equal(window.location.pathname, "/athletes/venues"));
    } finally {
      cleanup();
    }
  } finally {
    globalThis.fetch = originalFetch;
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
  }
});
