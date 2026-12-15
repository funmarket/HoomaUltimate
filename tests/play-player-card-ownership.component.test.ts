import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("the owner's card carries two independent availability rows; other cards keep Invite and Offer a spot", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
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
    const { cleanup, fireEvent, render } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    await (await import("@hooma/ui")).setInterfaceProduct("play");
    const { PlayPlayerCard } = await import("../packages/frontend/src/events/PlayPlayerCard.tsx");
    const listing = (id: string, game: boolean, team: boolean) => ({
      id,
      lookingForGame: game,
      lookingForTeam: team,
      updatedAt: "2030-01-01T00:00:00.000Z",
      attendance: { recorded: 0, attended: 0, rate: null },
      pitchYellowCard: false,
      presentation: { username: `u${id}`, displayName: `Player ${id}`, photoUrl: null, bio: null },
    });
    const changes: Array<[string, boolean]> = [];
    const ownership = (busy: boolean) => ({
      busy,
      onSetIntention: (intention: string, active: boolean) => changes.push([intention, active]),
    });
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        // Own card: game active, team inactive.
        React.createElement(PlayPlayerCard, {
          listing: listing("1", true, false),
          ownership: ownership(false),
        }),
        React.createElement(PlayPlayerCard, { listing: listing("2", true, false) }),
        React.createElement(PlayPlayerCard, { listing: listing("3", false, true) }),
        React.createElement(PlayPlayerCard, { listing: listing("4", true, true) }),
        React.createElement(PlayPlayerCard, { listing: listing("5", false, false) }),
        // Own card while a save is pending: every control is held.
        React.createElement(PlayPlayerCard, {
          listing: listing("6", true, true),
          ownership: ownership(true),
        }),
      ),
    );
    const cards = [...view.container.querySelectorAll("article")];
    const labels = (card: Element) =>
      [...card.querySelectorAll("button")]
        .map((b) => b.textContent)
        .filter((text) => text === "Invite" || text === "Offer a spot");
    const badge = (card: Element) =>
      [...card.querySelectorAll(".play-looking-badge")].map((b) => b.textContent);

    // No Update / Remove anywhere.
    for (const card of cards) {
      const text = [...card.querySelectorAll("button")].map((b) => b.textContent);
      assert.equal(text.includes("Update"), false);
      assert.equal(text.includes("Remove"), false);
    }

    // Owner: no Invite / Offer, two rows; + only when inactive, − only when active.
    assert.deepEqual(labels(cards[0]!), []);
    const own = (name: string) => cards[0]!.querySelector(`[role="group"][aria-label="${name}"]`)!;
    const gameOn = own("Find a Game").querySelector<HTMLButtonElement>(
      '[aria-label="Turn on Find a Game"]',
    )!;
    const gameOff = own("Find a Game").querySelector<HTMLButtonElement>(
      '[aria-label="Turn off Find a Game"]',
    )!;
    const teamOn = own("Find a Team").querySelector<HTMLButtonElement>(
      '[aria-label="Turn on Find a Team"]',
    )!;
    const teamOff = own("Find a Team").querySelector<HTMLButtonElement>(
      '[aria-label="Turn off Find a Team"]',
    )!;
    assert.deepEqual([gameOn.disabled, gameOff.disabled], [true, false]);
    assert.deepEqual([teamOn.disabled, teamOff.disabled], [false, true]);
    fireEvent.click(teamOn);
    fireEvent.click(gameOff);
    assert.deepEqual(changes, [
      ["team", true],
      ["game", false],
    ]);

    // Others: actions follow the intentions; neither means no actions and a neutral badge.
    assert.deepEqual(labels(cards[1]!), ["Invite"]);
    assert.deepEqual(labels(cards[2]!), ["Offer a spot"]);
    assert.deepEqual(labels(cards[3]!), ["Invite", "Offer a spot"]);
    assert.deepEqual(labels(cards[4]!), []);
    assert.deepEqual(badge(cards[3]!), ["Looking for a game", "Looking for a team"]);
    assert.deepEqual(badge(cards[4]!), ["Player card"]);
    assert.equal(cards[4]!.querySelector('[role="group"]'), null);

    // Pending save: all four controls disabled.
    const held = [...cards[5]!.querySelectorAll<HTMLButtonElement>(".play-intent__button")];
    assert.equal(held.length, 4);
    assert.equal(
      held.every((b) => b.disabled),
      true,
    );
    cleanup();
  } finally {
    for (const [key, d] of previous) {
      if (d) Object.defineProperty(globalThis, key, d);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
