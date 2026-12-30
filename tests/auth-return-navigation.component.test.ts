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
const member = {
  id: "member-a",
  presentation: { username: "member_a", displayName: "Member A", photoUrl: null, bio: null },
  transports: ["web"],
  platformRoles: [],
  managerCapabilities: [],
  communities: [],
};

async function renderAuth(search: string, path = "/login") {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost${path}${search}`,
  });
  const replaced: string[] = [];
  // jsdom cannot navigate; expose the same location with a recording replace().
  const location = {
    pathname: dom.window.location.pathname,
    search: dom.window.location.search,
    hash: "",
    href: dom.window.location.href,
    replace: (href: string) => replaced.push(href),
  };
  const fakeWindow = Object.create(dom.window, {
    location: { value: location },
    addEventListener: { value: dom.window.addEventListener.bind(dom.window) },
    removeEventListener: { value: dom.window.removeEventListener.bind(dom.window) },
  });
  for (const [key, value] of Object.entries({
    window: fakeWindow,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    FormData: dom.window.FormData,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider");
  const { AuthApp } = await import("../apps/web/src/auth/AuthApp");
  const view = testing.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(AccountProvider, null, React.createElement(AuthApp)),
    ),
  );
  return { ...testing, view, replaced, dom };
}

function stubApi(onRegister?: (body: unknown) => void) {
  const original = globalThis.fetch;
  let signedIn = false;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/api/public/v1/auth/session")) return signedIn ? json(member) : json(null);
    if (url.endsWith("/api/public/v1/auth/register")) {
      onRegister?.(JSON.parse(String(init?.body)));
      signedIn = true;
      return json({ ok: true }, 201);
    }
    if (url.endsWith("/api/public/v1/auth/login")) {
      signedIn = true;
      return json({ ok: true });
    }
    if (url.endsWith("/api/v1/me/active-day")) return new Response(null, { status: 204 });
    if (url.endsWith("/password-recovery/request")) return json({ ok: true });
    if (url.includes("/teams/managed")) return json([]);
    if (url.includes("/admin/access"))
      return json({ isPlatformOwner: false, managerCapabilities: [] });
    throw new Error(`Unexpected ${url}`);
  };
  return () => {
    globalThis.fetch = original;
  };
}

test("signing in with a returnTo navigates there exactly once", async () => {
  const restore = stubApi();
  const t = await renderAuth("?returnTo=%2Fteams");
  try {
    t.fireEvent.change(await t.view.findByLabelText("Login username"), {
      target: { value: "member_a" },
    });
    t.fireEvent.change(t.view.getByLabelText("Password"), { target: { value: "correct-horse-1" } });
    t.fireEvent.submit(t.view.getByLabelText("Password").closest("form")!);
    await t.waitFor(() => assert.ok(t.replaced.length >= 1));
    await t.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    assert.deepEqual(t.replaced, ["/teams"]);
  } finally {
    t.cleanup();
    restore();
    t.dom.window.close();
  }
});

for (const withLocationAndTelegram of [false, true]) {
  test(`signup ${withLocationAndTelegram ? "saves a locality and offers authenticated linking" : "can skip location and linking"}`, async () => {
    const registrations: unknown[] = [];
    const restore = stubApi((body) => registrations.push(body));
    const t = await renderAuth("?returnTo=%2Fteams", "/register");
    try {
      t.fireEvent.change(await t.view.findByLabelText("Login username"), {
        target: { value: "member_a" },
      });
      t.fireEvent.change(t.view.getByLabelText("Display username"), {
        target: { value: "member_a" },
      });
      t.fireEvent.change(t.view.getByLabelText("Password"), {
        target: { value: "correct-horse-1" },
      });
      if (withLocationAndTelegram) {
        t.fireEvent.change(t.view.getByLabelText("Search countries"), {
          target: { value: "Tunis" },
        });
        assert.ok(t.view.getByRole("option", { name: "Tunisia" }));
        assert.equal(t.view.queryByRole("option", { name: "Germany" }), null);
        t.fireEvent.change(t.view.getByLabelText("Country"), { target: { value: "TN" } });
        t.fireEvent.change(t.view.getByLabelText("City"), { target: { value: " Tunis  " } });
        t.fireEvent.click(t.view.getByRole("button", { name: "Connect Telegram (optional)" }));
        assert.deepEqual(registrations, []);
      }
      t.fireEvent.submit(t.view.getByLabelText("Password").closest("form")!);
      await t.waitFor(() => assert.equal(t.replaced.length, 1));
      assert.deepEqual(registrations, [
        {
          loginUsername: "member_a",
          password: "correct-horse-1",
          displayUsername: "member_a",
          displayName: null,
          email: null,
          ...(withLocationAndTelegram
            ? { homeLocation: { countryCode: "TN", city: "Tunis" } }
            : {}),
        },
      ]);
      assert.deepEqual(t.replaced, [
        withLocationAndTelegram
          ? "/settings?connectTelegram=1&returnTo=%2Fteams#telegram-link"
          : "/teams",
      ]);
    } finally {
      t.cleanup();
      restore();
      t.dom.window.close();
    }
  });
}

test("Telegram setup only continues to a local application path", async () => {
  const { safeAuthReturnTo, telegramSetupHref } =
    await import("../apps/web/src/auth/auth-redirect.ts");
  assert.equal(safeAuthReturnTo("/teams?tab=games#today"), "/teams?tab=games#today");
  assert.equal(safeAuthReturnTo("//other.example"), "/");
  assert.equal(safeAuthReturnTo("/\\other.example"), "/");
  assert.equal(
    telegramSetupHref("//other.example"),
    "/settings?connectTelegram=1&returnTo=%2F#telegram-link",
  );
});
