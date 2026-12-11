import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

test("composer offers every format, shows only own reasons, and blocks an unready Challenge", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const rtl = await import("@testing-library/react");
  const frontend = await import("../packages/frontend/src/context.js");
  const { TeamChallengeComposer } =
    await import("../packages/frontend/src/teams/TeamChallengeComposer.js");

  const urls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    return url.includes("/challenge-readiness")
      ? json({
          own: { ready: false, reasons: ["NO_PUBLISHED_LINEUP"] },
          opponent: { ready: false },
        })
      : json([]);
  }) as typeof fetch;

  const view = rtl.render(
    React.createElement(
      frontend.HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TeamChallengeComposer, {
        api: {} as never,
        team: { id: "t-a" } as never,
        managedTeams: [],
        opponents: [{ id: "t-b", name: "Beta United" }],
        initialOpponentTeamId: "t-b",
        pitches: [],
        onRun: async () => {},
      }),
    ),
  );

  const format = view.container.querySelector("select[name=format]") as HTMLSelectElement;
  assert.deepEqual(
    [...format.options].map((option) => option.textContent),
    ["5 v 5", "6 v 6", "7 v 7", "8 v 8", "9 v 9", "10 v 10", "11 v 11"],
  );
  await rtl.waitFor(() =>
    assert.ok(view.container.textContent?.includes("Publish a lineup for this format first.")),
  );
  assert.ok(view.container.textContent?.includes("opponent Team is not match-ready"));
  assert.ok(urls.some((url) => url.includes("opponentTeamId=t-b&format=FIVE_V_FIVE")));
  const submit = view.container.querySelector("button[type=submit]") as HTMLButtonElement;
  assert.ok(submit.disabled);
  rtl.cleanup();
});
