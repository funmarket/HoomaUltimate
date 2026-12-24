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
  const originalNow = Date.now;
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
          id: "play-two",
          sourceId: "play-two",
          activityType: "PLAY_EVENT",
          title: "Second fixture match",
          href: "/events/play-two",
        },
        {
          ...event,
          id: "ride",
          sourceId: "ride",
          sourceDomain: "RIDES",
          activityType: "RIDE_OFFERED",
          title: "Fixture ride",
          displayUntil: "2030-12-21T18:01:00Z",
          href: "/rides/offers/ride",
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
    const sections = [...view.container.querySelectorAll(".home-now__sections section")];
    assert.deepEqual(
      sections.map((section) => section.querySelector("h2")?.textContent),
      ["MATCHDAY", "HOOMA RIDE", "HOOMA NOW"],
    );
    assert.equal(paths[0]?.searchParams.get("layout"), "sections");
    assert.ok(view.queryByText("Use my current location"));
    const rail = sections[0]?.querySelector(".community-now__rail");
    assert.ok(rail, "phone-width rail shares the community carousel");
    assert.equal(rail.querySelectorAll(":scope > li").length, 2);
    assert.equal(paths.at(0)?.searchParams.get("order"), "soonest");
    assert.ok(rail.querySelector('a[href="/events/play"]'));
    assert.ok(sections[1]?.querySelector('a[href="/rides/offers/ride"]'));
    assert.ok(sections[2]?.querySelector('a[href="/events/watch"]'));
    assert.equal(rail.querySelector('a[href="/events/watch"]'), null);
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
    const driveShare = sections[1]?.querySelector<HTMLButtonElement>(".community-now__share");
    const homeShare = sections[2]?.querySelector<HTMLButtonElement>(".community-now__share");
    assert.ok(driveShare);
    assert.ok(homeShare);
    fireEvent.click(driveShare);
    fireEvent.click(homeShare);
    await waitFor(() =>
      assert.deepEqual(copied, [
        "http://localhost/events/play",
        "http://localhost/rides/offers/ride",
        "http://localhost/events/watch",
      ]),
    );
    fireEvent.keyDown(rail, { key: "End" });
    assert.ok(rail.querySelector('[aria-current="true"] a[href="/events/play-two"]'));

    const { act } = await import("@testing-library/react");
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    const advance = async (iso: string) => {
      Date.now = () => Date.parse(iso);
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    };
    rail.querySelector<HTMLAnchorElement>('a[href="/events/play-two"]')!.focus();
    await advance("2030-12-21T18:00:00Z");
    assert.equal(view.queryByRole("heading", { name: "MATCHDAY" }), null);
    assert.equal(document.activeElement, view.getByRole("heading", { name: "HOOMA RIDE" }));
    view.getByRole("heading", { name: "HOOMA NOW" }).focus();
    await advance("2030-12-21T18:01:00Z");
    assert.equal(view.queryByRole("heading", { name: "HOOMA RIDE" }), null);
    assert.equal(document.activeElement, view.getByRole("heading", { name: "HOOMA NOW" }));
  } finally {
    Date.now = originalNow;
    view.unmount();
    dom.restore();
  }
});
