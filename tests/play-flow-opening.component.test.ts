import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const never = new Promise<never>(() => undefined);

test("a creation screen that is still loading already looks like the flow, and Back leaves it", async () => {
  const { React, rtl } = await openFlowDom(() => []);
  const { PlayFlowBoundary } = await import("../packages/frontend/src/events/PlayFlowOpening.js");
  const { dismissTopDismissibleLayer } =
    await import("../packages/frontend/src/navigation/dismissible-layers.js");
  const Pending = React.lazy(() => never);
  let exits = 0;
  const show = (open: boolean) =>
    React.createElement(PlayFlowBoundary, {
      overlay: true,
      open,
      onExit: () => void exits++,
      children: React.createElement(Pending),
    });
  const view = rtl.render(show(true));
  try {
    assert.ok(view.container.querySelector(".play-steps .play-steps__top"));
    assert.equal(view.container.querySelector(".status"), null, "no boxed loading message");
    assert.match(view.getByRole("status").getAttribute("aria-label")!, /Loading this screen/);
    rtl.fireEvent.click(view.getByRole("button", { name: "Go back" }));
    assert.equal(exits, 1);
    rtl.act(() => assert.equal(dismissTopDismissibleLayer(), true));
    assert.equal(exits, 2);
    // Left while loading: the page underneath is usable again.
    view.rerender(show(false));
    assert.equal(view.container.querySelector(".play-steps"), null);
    assert.equal(dismissTopDismissibleLayer(), false);
  } finally {
    rtl.cleanup();
  }
});

test("a creation screen that cannot load says so and offers another try", async () => {
  const { React, rtl } = await openFlowDom(() => []);
  const { PlayFlowBoundary } = await import("../packages/frontend/src/events/PlayFlowOpening.js");
  const Broken = React.lazy(() => Promise.reject(new Error("offline")));
  const reported = console.error;
  console.error = () => undefined;
  try {
    const view = rtl.render(
      React.createElement(PlayFlowBoundary, {
        onExit: () => undefined,
        children: React.createElement(Broken),
      }),
    );
    assert.equal((await view.findByRole("alert")).textContent, "This screen didn’t load.");
    assert.ok(view.getByRole("button", { name: "Try again" }));
    assert.ok(view.getByRole("button", { name: "Go back" }));
  } finally {
    console.error = reported;
    rtl.cleanup();
  }
});

test("challenging a Team opens on the flow screen, not on the control room's loading pages", async () => {
  const { React, rtl } = await openFlowDom(() => []);
  globalThis.fetch = (() => never) as typeof fetch;
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { CoachControlRoomPage } =
    await import("../packages/frontend/src/teams/CoachControlRoomPage.js");
  const open = (url: string) =>
    rtl.render(
      React.createElement(
        MemoryRouter,
        { initialEntries: [url] },
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://api.test" } },
          React.createElement(CoachControlRoomPage),
        ),
      ),
    );
  try {
    const view = open("/teams/control?challengedTeamId=t-b");
    assert.ok(view.container.querySelector(".play-steps"));
    assert.equal(view.container.querySelector(".status"), null);
    view.unmount();
    // The control room itself is an ordinary page.
    assert.equal(open("/teams/control").container.querySelector(".play-steps"), null);
  } finally {
    rtl.cleanup();
  }
});

test("Challenge on a Team card changes screen inside the app and leaves new-tab clicks to the browser", async () => {
  const { React, rtl } = await openFlowDom(() => []);
  const { TeamDiscoveryCard } = await import("../packages/ui/src/teams/TeamDiscoveryCard.js");
  const visited: string[] = [];
  const href = "/teams/control?challengedTeamId=t-b";
  const view = rtl.render(
    React.createElement(TeamDiscoveryCard, {
      id: "t-b",
      name: "Beta",
      playerCount: 3,
      challengeHref: href,
      onChallenge: (to: string) => void visited.push(to),
    }),
  );
  try {
    const link = view.getByRole("link", { name: "Challenge" });
    assert.equal(rtl.fireEvent.click(link), false, "the page must not reload");
    assert.deepEqual(visited, [href]);
    link.addEventListener("click", (event) => event.preventDefault());
    rtl.fireEvent.click(link, { ctrlKey: true });
    assert.deepEqual(visited, [href]);
  } finally {
    rtl.cleanup();
  }
});

test("no link into Create match or Create challenge reloads the app", async () => {
  for (const [file, target] of [
    ["events/PlayPage.tsx", 'to="/events/new"'],
    ["events/PlayMatchdayActions.tsx", "to={playAgainHref(event.id)}"],
    ["teams/TeamDetailPage.tsx", "`/teams/control?challengedTeamId="],
    ["teams/TeamsPage.tsx", "onChallenge={"],
  ]) {
    const source = await readFile(`packages/frontend/src/${file}`, "utf8");
    assert.ok(source.includes(target!), `${file} navigates in the app`);
    assert.doesNotMatch(
      source,
      /<a\b[^>]*href=(?:"\/events\/new"|\{playAgainHref|\{\s*canManage)/,
      file,
    );
  }
});

test("a flow over a page keeps the app's top bar in play and returns focus when it closes", async () => {
  const { React, rtl } = await openFlowDom(() => []);
  const { PlayFlowDialog } = await import("../packages/frontend/src/events/PlayFlowDialog.js");
  const { PlayStep, PlayStepFlow } =
    await import("../packages/frontend/src/events/PlayStepFlow.js");
  let closes = 0;
  const show = (open: boolean) =>
    React.createElement(
      React.Fragment,
      null,
      React.createElement("button", { type: "button" }, "Create tournament"),
      React.createElement(PlayFlowDialog, {
        open,
        label: "Create tournament",
        onClose: () => void closes++,
        children: React.createElement(PlayStepFlow, {
          overlay: open,
          onExit: () => void closes++,
          publish: { label: "Publish", pending: false },
          children: React.createElement(PlayStep, {
            id: "a",
            title: "First",
            children: React.createElement("input", { defaultValue: "kept" }),
          }),
        }),
      }),
    );
  const root = document.documentElement;
  const view = rtl.render(show(false));
  try {
    const opener = view.getByRole("button", { name: "Create tournament" });
    opener.focus();
    assert.equal(root.dataset.stepFlow, undefined);
    view.rerender(show(true));
    const dialog = view.getByRole("dialog", { name: "Create tournament" });
    // The shell keys the bar's place and the hidden page beneath on this mark.
    assert.equal(root.dataset.stepFlow, "");
    assert.ok(dialog.contains(document.activeElement));
    rtl.fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    assert.equal(closes, 1);
    view.rerender(show(false));
    await rtl.waitFor(() => assert.equal(root.dataset.stepFlow, undefined));
    assert.ok(document.activeElement === opener, "focus returns to the button");
    assert.equal(view.container.querySelector("input")!.value, "kept");
  } finally {
    rtl.cleanup();
  }
});
