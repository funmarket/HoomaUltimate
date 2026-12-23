import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.js";

test("Home renders real feed cards in a horizontal rail and opens their canonical links", async () => {
  const dom = installPitchDom();
  const React = await dom.installReact();
  const { render, fireEvent, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { HoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection.tsx");
  const paths: URL[] = [];
  const context = { communityId: null, communityName: null, city: "Tunis", houma: null };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (!url.pathname.endsWith("/discovery/now")) return jsonResponse({});
    paths.push(url);
    const event = {
      sourceDomain: "EVENTS",
      sourceLabel: "PLAY",
      urgency: "UPCOMING",
      startsAt: "2030-12-21T18:00:00Z",
      endsAt: null,
      occurredAt: null,
      summary: null,
      context,
    };
    return jsonResponse({
      refreshAfterSeconds: 30,
      items: [
        {
          ...event,
          id: "play",
          sourceId: "play",
          activityType: "PLAY_EVENT",
          title: "Fixture match",
          href: "/events/play",
        },
        {
          ...event,
          id: "watch",
          sourceId: "watch",
          activityType: "WATCH_EVENT",
          title: "Fixture watch",
          href: "/events/watch",
        },
      ],
    });
  };
  const view = render(
    React.createElement(HoomaFrontendProvider, {
      transport: { baseUrl: "http://localhost" },
      children: React.createElement(HoomaNowSection),
    }),
  );
  try {
    await waitFor(() => assert.ok(view.queryByText("Fixture match")));
    const badge = view.queryByLabelText("Live activity feed");
    assert.ok(badge, "Home keeps its localized LIVE indicator");
    assert.equal(badge.textContent?.trim(), "LIVE");
    assert.ok(badge.querySelector('span[aria-hidden="true"]'));
    const rail = view.container.querySelector(".community-now__rail");
    assert.ok(rail, "phone-width rail shares the community carousel");
    assert.equal(rail.querySelectorAll(":scope > li").length, 2);
    assert.equal(paths.at(0)?.searchParams.get("order"), "soonest");
    assert.ok(rail.querySelector('a[href="/events/play"]'));
    assert.ok(rail.querySelector('a[href="/events/watch"]'));
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          copied.push(text);
        },
      },
      configurable: true,
    });
    const share = rail.querySelector<HTMLButtonElement>(".community-now__share");
    assert.ok(share);
    fireEvent.click(share);
    await waitFor(() => assert.deepEqual(copied, ["http://localhost/events/play"]));
    fireEvent.keyDown(rail, { key: "End" });
    assert.ok(rail.querySelector('[aria-current="true"] a[href="/events/watch"]'));
  } finally {
    view.unmount();
    dom.restore();
  }
});
