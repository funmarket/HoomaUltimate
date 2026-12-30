import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

async function mount(
  initialUser: string | null,
  initialAddress: string,
  response: (url: string, init?: RequestInit) => unknown,
) {
  const { React, rtl } = await openFlowDom(response);
  const { MemoryRouter, useLocation, useNavigate } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { PlayRefereeAction } =
    await import("../packages/frontend/src/events/PlayRefereeAction.js");
  let setUser: (id: string | null) => void = () => undefined;
  let go: (to: string) => void = () => undefined;
  function Screen() {
    const [user, set] = React.useState(initialUser);
    const { pathname } = useLocation();
    setUser = set;
    go = useNavigate();
    return pathname === "/play"
      ? React.createElement(PlayRefereeAction, { userId: user, loading: false })
      : React.createElement("h1", null, pathname);
  }
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      { initialEntries: [initialAddress] },
      React.createElement(
        HoomaFrontendProvider,
        {
          transport: {
            baseUrl: "http://api.test",
            authenticationHref: (to) => `/signin?returnTo=${encodeURIComponent(to)}`,
          },
        },
        React.createElement(Screen),
      ),
    ),
  );
  return {
    view,
    rtl,
    changeAccount: (id: string) => rtl.act(() => setUser(id)),
    signIn: (id: string) =>
      rtl.act(() => {
        setUser(id);
        go("/play?action=referee");
      }),
  };
}

test("one tap activates an ordinary member and waits for readback before opening Desk", async () => {
  let post = 0;
  let release: () => void = () => undefined;
  const response = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { view, rtl } = await mount("member", "/play", async (url, init) => {
    if (url.endsWith("/me/profile")) return { id: "member", identities: ["PLAYER"] };
    assert.ok(url.endsWith("/identities/referee"));
    assert.equal(init?.method, "POST");
    post++;
    await response;
    return { id: "member", identities: ["PLAYER", "REFEREE"] };
  });
  try {
    const button = view.getByRole("button", { name: "Referee" });
    rtl.fireEvent.click(button);
    rtl.fireEvent.click(button);
    await rtl.waitFor(() => assert.equal(post, 1));
    assert.equal(view.queryByRole("heading"), null);
    await rtl.act(async () => release());
    await view.findByRole("heading", { name: "/referee/center/desk" });
    assert.equal(post, 1);
  } finally {
    rtl.cleanup();
  }
});

test("an existing referee opens Desk without posting an activation", async () => {
  const { view, rtl } = await mount("member", "/play", (url, init) => {
    assert.ok(url.endsWith("/me/profile"));
    assert.notEqual(init?.method, "POST");
    return { id: "member", identities: ["REFEREE"] };
  });
  try {
    rtl.fireEvent.click(view.getByRole("button", { name: "Referee" }));
    await view.findByRole("heading", { name: "/referee/center/desk" });
  } finally {
    rtl.cleanup();
  }
});

test("guest taps survive the safe sign-in return and a denied request stays on Play", async () => {
  let post = 0;
  const { view, rtl, signIn } = await mount(null, "/play", (url) => {
    if (url.endsWith("/me/profile")) return { id: "member", identities: [] };
    post++;
    return Response.json({ error: { message: "Denied" } }, { status: 403 });
  });
  try {
    const link = view.getByRole("link", { name: "Referee" });
    assert.equal(
      new URL(link.getAttribute("href")!, "http://localhost").searchParams.get("returnTo"),
      "/play?action=referee",
    );
    link.addEventListener("click", (event) => event.preventDefault());
    rtl.fireEvent.click(link);
    await signIn("member");
    await view.findByRole("alert");
    assert.equal(post, 1);
    assert.equal(view.queryByRole("heading"), null);
    assert.ok(view.getByRole("button", { name: "Referee" }));
  } finally {
    rtl.cleanup();
  }
});

test("a return address without a locally tapped intent never grants the identity", async () => {
  const { view, rtl } = await mount("member", "/play?action=referee", () => {
    throw new Error("A return address is not an activation");
  });
  try {
    assert.ok(view.getByRole("button", { name: "Referee" }));
    assert.equal(view.queryByRole("heading"), null);
    assert.equal(view.queryByRole("alert"), null);
  } finally {
    rtl.cleanup();
  }
});

test("a late activation response cannot navigate a different account", async () => {
  let posted = false;
  let finish: () => void = () => undefined;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const { view, rtl, changeAccount } = await mount("member", "/play", async (url) => {
    if (url.endsWith("/me/profile")) return { id: "member", identities: [] };
    posted = true;
    await pending;
    return { id: "member", identities: ["REFEREE"] };
  });
  try {
    rtl.fireEvent.click(view.getByRole("button", { name: "Referee" }));
    await rtl.waitFor(() => assert.ok(posted));
    changeAccount("new-account");
    await rtl.act(async () => finish());
    assert.equal(view.queryByRole("heading"), null);
    assert.equal(view.getByRole("button", { name: "Referee" }).hasAttribute("disabled"), false);
  } finally {
    rtl.cleanup();
  }
});
