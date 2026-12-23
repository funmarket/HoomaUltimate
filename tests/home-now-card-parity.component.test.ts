import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom } from "./helpers/pitch-jsdom.js";

test("Home and Community use the same Ride date, route, icon, and image frame", async () => {
  const dom = installPitchDom("http://localhost/");
  try {
    const React = await dom.installReact();
    const { render } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { HomeNowCard } = await import("../packages/frontend/src/discovery/HomeNowCard.tsx");
    const { CommunityNowCard } =
      await import("../packages/frontend/src/discovery/CommunityNowCard.tsx");
    const scheduledAt = "2030-04-19T18:30:00.000Z";
    const href = "/rides/offers/ride-1";
    const scheduledInstant = Date.parse(scheduledAt);
    const home = React.createElement(HomeNowCard, {
      isActive: true,
      item: {
        id: "ride-1",
        sourceId: "ride-1",
        sourceDomain: "RIDES",
        activityType: "RIDE_OFFERED",
        title: "Stadium",
        href,
        sourceLabel: "Ride",
        urgency: "UPCOMING",
        startsAt: scheduledAt,
        endsAt: null,
        occurredAt: null,
        summary: null,
        coverUrl: "/fixture-upload.webp",
        context: { communityId: null, communityName: null, city: null, houma: "La Marsa" },
        fact: { kind: "SEATS", count: 2 },
      },
    });
    const community = React.createElement(CommunityNowCard, {
      slide: {
        id: "ride-1",
        linkedPitch: null,
        scheduledInstant,
        card: {
          kind: "RIDE_OFFERED",
          id: "ride-1",
          destinationLabel: "Stadium",
          pickupAreaLabel: "La Marsa",
          availableSeats: 2,
          openRideHref: href,
          scheduledAt,
          scheduledInstant,
        },
      },
      copy: {
        departure: "Departure",
        pickupDestination: "Pickup area → destination",
        kindRideOffered: "Ride Offered",
        openRide: "Open Ride",
        shareLink: "Copy link",
      } as Parameters<typeof CommunityNowCard>[0]["copy"],
      athletesId: null,
      playReady: false,
      playStale: false,
      playJoin: undefined,
      onJoinPlay: async () => {},
      onPitchChanged: async () => {},
      onCalendarPromoted: undefined,
    });
    const mount = (node: React.ReactElement) =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          node,
        ),
      );
    const homeCard = mount(home);
    const communityCard = mount(community);
    try {
      for (const selector of [
        ".community-now__schedule",
        ".community-now__route",
        ".community-now__type svg",
        ".community-now__facts",
      ]) {
        assert.equal(
          homeCard.container.querySelector(selector)?.outerHTML,
          communityCard.container.querySelector(selector)?.outerHTML,
          selector,
        );
        assert.ok(homeCard.container.querySelector(selector));
      }
      const homeImage = homeCard.container.querySelector(".community-now__banner img");
      const communityImage = communityCard.container.querySelector(".community-now__banner img");
      assert.equal(homeImage?.getAttribute("src"), "/fixture-upload.webp");
      assert.match(communityImage?.getAttribute("src") ?? "", /hooma-ride-banner/);
      assert.equal(homeImage?.parentElement?.className, communityImage?.parentElement?.className);
    } finally {
      homeCard.unmount();
      communityCard.unmount();
    }
  } finally {
    dom.restore();
  }
});

test("Watch cover falls back from an uploaded poster to its venue photo, then its banner", async () => {
  const dom = installPitchDom("http://localhost/");
  try {
    const React = await dom.installReact();
    const { render, fireEvent } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { HomeNowCard } = await import("../packages/frontend/src/discovery/HomeNowCard.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(HomeNowCard, {
          isActive: true,
          item: {
            id: "watch-1",
            sourceId: "watch-1",
            sourceDomain: "EVENTS",
            activityType: "WATCH_EVENT",
            title: "Watch together",
            href: "/events/watch-1",
            sourceLabel: "Watch",
            urgency: "UPCOMING",
            startsAt: "2030-04-19T18:30:00.000Z",
            endsAt: null,
            occurredAt: null,
            summary: null,
            coverUrl: "/fixture-poster.webp",
            publicVenue: { name: "Venue fixture", point: null, coverUrl: "/fixture-venue.webp" },
            context: { communityId: null, communityName: null, city: null, houma: null },
          },
        }),
      ),
    );
    try {
      const frameImage = () => view.container.querySelector(".community-now__banner img");
      assert.equal(frameImage()?.getAttribute("src"), "/fixture-poster.webp");
      fireEvent.error(frameImage()!);
      assert.equal(frameImage()?.getAttribute("src"), "/fixture-venue.webp");
      fireEvent.error(frameImage()!);
      assert.equal(frameImage()?.getAttribute("src"), "/home-now/watch.webp");
    } finally {
      view.unmount();
    }
  } finally {
    dom.restore();
  }
});
