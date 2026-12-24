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

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const campaign = {
  id: "fund-1",
  publisherCommunityId: null,
  publisherTeamId: null,
  publisherAthletesCommunityId: null,
  audienceScope: "PUBLIC",
  audienceCommunityId: null,
  audienceAthletesCommunityId: null,
  category: "COMMUNITY",
  title: "New kit",
  summary: "Kit for the squad",
  description: "Kit for the squad",
  goalAmountMinor: 100000,
  raisedAmountMinor: 0,
  currency: "USD",
  status: "ACTIVE",
  publisherLabel: null,
  audienceLabel: null,
  viewerCanManage: false,
  deadline: null,
  cryptoDestination: null,
  cover: null,
  organizer: null,
  supporterCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

test("a retried contribution replays one key, a changed one gets a new key, and a failed readback is not reported as a failed save", async () => {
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
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { FundraiserDetailPage } = await import("@hooma/frontend");

  const original = globalThis.fetch;
  const posted: Array<{ idempotencyKey: string; amountMinor: number }> = [];
  let contributionResponse: "network-error" | "ok" = "network-error";
  let detailFails = false;
  globalThis.fetch = async (input, init) => {
    const { pathname } = new URL(String(input));
    const method = init?.method ?? "GET";
    if (pathname.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (pathname === "/api/public/v1/auth/session")
      return json({ id: "member-a", presentation: { username: "m", displayName: "M" } });
    if (pathname.endsWith("/contributions") && method === "POST") {
      posted.push(JSON.parse(String(init?.body)));
      if (contributionResponse === "network-error") throw new TypeError("Failed to fetch");
      return json({ id: "c1" }, 201);
    }
    if (pathname.endsWith("/my-contributions")) return json({ items: [] });
    if (pathname === "/api/v1/fundraising/fund-1") {
      if (detailFails) return json({ error: { message: "Down" } }, 503);
      return json({ campaign, supporters: [], updates: [] });
    }
    return json({ error: { message: `Unexpected ${method} ${pathname}` } }, 500);
  };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/fund-1"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/:fundraiserId",
              element: React.createElement(FundraiserDetailPage),
            }),
          ),
        ),
      ),
    );
    const amount = async () => (await view.findByLabelText(/Amount/)) as HTMLInputElement;
    const submit = () =>
      fireEvent.submit(view.container.querySelector(".fundraising-contribution-form")!);

    // The first attempt's outcome is unknown (network error); the retry replays the same key.
    fireEvent.change(await amount(), { target: { value: "10" } });
    submit();
    await waitFor(() => assert.equal(posted.length, 1));
    await waitFor(() => assert.ok(view.getByText(/Failed to fetch|Unable to record/)));
    submit();
    await waitFor(() => assert.equal(posted.length, 2));
    assert.equal(posted[1]!.idempotencyKey, posted[0]!.idempotencyKey);

    // After the retry is confirmed, a failing readback is reported as a readback problem.
    contributionResponse = "ok";
    detailFails = true;
    submit();
    await waitFor(() => assert.equal(posted.length, 3));
    assert.equal(posted[2]!.idempotencyKey, posted[0]!.idempotencyKey);
    await waitFor(() => assert.ok(view.getByText(/was recorded, but this page could not refresh/)));
    assert.equal((await amount()).value, "");

    // The next contribution is a new intent with its own key.
    detailFails = false;
    fireEvent.change(await amount(), { target: { value: "10" } });
    submit();
    await waitFor(() => assert.equal(posted.length, 4));
    assert.notEqual(posted[3]!.idempotencyKey, posted[0]!.idempotencyKey);
  } finally {
    globalThis.fetch = original;
    cleanup();
    dom.window.close();
  }
});
