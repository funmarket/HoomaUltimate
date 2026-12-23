import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  // The Other location map is loaded lazily; MapLibre cannot start outside a browser.
  resolve(specifier, context, next) {
    let source: string | undefined;
    if (specifier === "maplibre-gl")
      source =
        "export class Map { on(){} once(){} addControl(){} remove(){} } export class Marker {} export class NavigationControl {} export function setWorkerUrl(){}";
    else if (specifier.includes("?worker&url")) source = "export default '/worker.js'";
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

test("Create Game holds the referee picker until the account loads and Publish sends the typed handle", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "FormData",
    "localStorage",
    "sessionStorage",
  ];
  const stubbed = [...keys, "React", "fetch"];
  const previous = new Map(stubbed.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const define = (key: string, value: unknown) =>
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  for (const key of keys) define(key, (dom.window as unknown as Record<string, unknown>)[key]);

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  let releaseAccount = () => {};
  const accountGate = new Promise<void>((resolve) => (releaseAccount = resolve));
  const posts: Array<{ play: Record<string, unknown> }> = [];
  let refuse: string | null = null;
  define("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/v1/me") {
      await accountGate;
      return json({ id: "account-one", communities: [], platformRoles: [] });
    }
    if (path === "/api/v1/events" && init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      if (refuse) return json({ error: { code: refuse, message: "refused" } }, 404);
      return json({ id: "created-game" }, 201);
    }
    if (path === "/api/public/v1/pitch") return json([]);
    return json({ items: [], nextCursor: null });
  });

  try {
    const React = await import("react");
    define("React", React);
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    await (await import("@hooma/ui")).setInterfaceProduct("play");
    const { CreateEventPage } = await import("../packages/frontend/src/events/CreateEventPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/events/new?type=PLAY"] },
          React.createElement(CreateEventPage),
        ),
      ),
    );
    const find = <T extends Element>(selector: string) =>
      view.container.querySelector(selector) as T | null;
    const button = (selector: string, text: string) =>
      [...view.container.querySelectorAll<HTMLButtonElement>(selector)].find((b) =>
        b.textContent?.includes(text),
      )!;
    const summary = () => find<HTMLElement>("details.play-referee-select > summary")!;
    await waitFor(() => assert.ok(summary()));

    // Point 2: before the account arrives the picker cannot be opened.
    assert.equal(summary().getAttribute("aria-disabled"), "true");
    fireEvent.click(summary());
    assert.equal(find<HTMLDetailsElement>("details.play-referee-select")!.open, false);

    releaseAccount();
    await waitFor(() => assert.equal(summary().getAttribute("aria-disabled"), null));

    const set = (name: string, value: string) =>
      fireEvent.change(find<HTMLInputElement>(`input[name="${name}"]`)!, { target: { value } });
    await waitFor(() => assert.ok(find('input[name="startsAt"]')));
    set("startsAt", "2099-01-01T10:00");
    if (!find('input[name="venueName"]')) {
    }
    set("venueName", "Test Venue");
    set("address", "1 Test Street");
    fireEvent.click(find<HTMLInputElement>('input[name="pitchSurface"]')!);

    // Walking the screens with Next never publishes, even as Publish takes its place.
    for (let screen = 0; screen < 4; screen += 1) {
      await waitFor(() => assert.ok(!find<HTMLButtonElement>(".play-steps__next")!.disabled));
      fireEvent.click(find<HTMLButtonElement>(".play-steps__next")!);
    }
    await waitFor(() => assert.ok(find(".event-form__primary-action")));
    assert.equal(find(".play-steps__next"), null);
    assert.equal(posts.length, 0);

    const details = find<HTMLDetailsElement>("details.play-referee-select")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    // Start from Yourself: the typed handle must replace it, never fall back to it.
    fireEvent.click(button(".play-referee-select__list button", "Yourself"));
    details.open = true;
    fireEvent(details, new Event("toggle"));
    fireEvent.click(button(".play-referee-select__paths button", "Enter username"));
    const input = () => find<HTMLInputElement>(".play-referee-select__manual input")!;
    const type = (value: string) => fireEvent.change(input(), { target: { value } });
    const form = find<HTMLFormElement>("form")!;
    const publish = async () => {
      fireEvent.submit(form);
      await new Promise((resolve) => setTimeout(resolve, 50));
    };
    const hidden = (name: string) => find<HTMLInputElement>(`input[type="hidden"][name="${name}"]`);
    const messages = () =>
      [...view.container.querySelectorAll(".error")].map((node) => node.textContent ?? "");

    // Clearing the input does not revive Yourself.
    type("s");
    type("");
    assert.equal(hidden("refereeSelf"), null);
    assert.equal(hidden("refereeUsername"), null);

    // There is no confirmation step.
    assert.equal(button(".play-referee-select__menu button", "Use this referee"), undefined);

    // Invalid syntax: one short message by the input, nothing sent.
    type("no spaces!");
    await publish();
    assert.equal(posts.length, 0);
    assert.equal(messages().length, 1);
    assert.ok(input().closest(".play-referee-select__panel")!.querySelector(".error"));

    // Editing removes the stale message.
    type("@ghost");
    assert.equal(messages().length, 0);

    // Ineligible account: the refusal is shown once, by the input, and the form keeps its values.
    refuse = "OFFICIATING_OFFICIAL_NOT_ELIGIBLE";
    await publish();
    await waitFor(() => assert.equal(messages().length, 1));
    assert.match(messages()[0]!, /@ghost/);
    assert.ok(input().closest(".play-referee-select__panel")!.querySelector(".error"));
    assert.equal(input().value, "@ghost");
    assert.equal(find<HTMLInputElement>('input[name="venueName"]')!.value, "Test Venue");

    // Publish is the confirmation.
    refuse = null;
    type("@Ref_One");
    await publish();
    await waitFor(() => assert.equal(posts.length, 2));
    assert.equal(posts[1]!.play.refereeUsername, "ref_one");
    assert.equal("refereeSelf" in posts[1]!.play, false);

    cleanup();
  } finally {
    for (const key of stubbed) {
      const descriptor = previous.get(key);
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  }
});
