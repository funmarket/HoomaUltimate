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

test("a failed image upload keeps the created Team and retries only the upload, never creating a second Team", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    File: dom.window.File,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { CreateTeamPage } = await import("../packages/frontend/src/teams/CreateTeamPage.tsx");

  const calls: string[] = [];
  let uploadFails = true;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: { method?: string }) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.replace("http://api.test", "")}`);
    if (url.endsWith("/auth/session")) return json({ communities: [] });
    if (method === "POST" && url.endsWith("/api/v1/teams")) return json({ id: "team-1" }, 201);
    if (url.endsWith("/identity/badge/upload"))
      return uploadFails ? json({ message: "Image service down" }, 500) : json({ mediaId: "m1" });
    return json({}, 404);
  }) as typeof fetch;
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/teams/new"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/teams/new",
              element: React.createElement(CreateTeamPage),
            }),
            React.createElement(Route, {
              path: "/teams",
              element: React.createElement("p", null, "Teams list"),
            }),
          ),
        ),
      ),
    );
    fireEvent.change(await view.findByPlaceholderText("Team name"), {
      target: { value: "Alpha FC" },
    });
    const file = new dom.window.File(["x"], "crest.png", { type: "image/png" });
    const picker = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(picker, { target: { files: [file] } });
    const form = view.container.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);
    await view.findByText(/Team created, but the badge image could not be uploaded/);

    // The Team is kept: fields lock, the button now retries only the upload.
    assert.ok((view.getByPlaceholderText("Team name") as HTMLInputElement).disabled);
    const retry = view.getByText("Retry image upload");
    uploadFails = false;
    fireEvent.click(retry);
    fireEvent.click(retry); // a concurrent second submission is ignored
    await view.findByText("Teams list");
    const posts = calls.filter((call) => call.startsWith("POST "));
    assert.equal(posts.filter((call) => call.endsWith("/api/v1/teams")).length, 1);
    assert.equal(posts.filter((call) => call.endsWith("/badge/upload")).length, 2);
  } finally {
    globalThis.fetch = original;
    cleanup();
  }
});
