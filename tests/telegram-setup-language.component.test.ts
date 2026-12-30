import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

test("Telegram setup translates its skip and continue links on a fresh Arabic visit", async () => {
  let connected = false;
  const { React, rtl } = await openFlowDom((url) => {
    if (url.endsWith("/auth/session") || url.endsWith("/api/v1/me"))
      return {
        id: "member",
        transports: ["web"],
        presentation: { username: "member", displayName: "Member", photoUrl: null, bio: null },
        platformRoles: [],
        communities: [],
        athletesCommunities: [],
        teams: [],
      };
    if (url.endsWith("/login-methods"))
      return {
        web: { loginUsername: "member" },
        telegram: connected ? { username: "member" } : null,
      };
    return {};
  });
  window.history.replaceState(null, "", "/settings?connectTelegram=1&returnTo=%2Fteams");
  const i18n = await import("@hooma/ui/i18n");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider");
  const { SettingsPage } = await import("../apps/web/src/settings/SettingsPage");
  try {
    await i18n.setInterfaceProduct(null);
    await i18n.changeInterfaceLanguage("ar", { explicit: false });
    const view = rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "" } },
        React.createElement(AccountProvider, null, React.createElement(SettingsPage)),
      ),
    );
    const continuation = () => view.container.querySelector('a[href="/teams"]')?.textContent;
    await rtl.waitFor(() => assert.match(continuation() ?? "", /تابع دون تيليغرام/));
    connected = true;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    rtl.fireEvent(document, new window.Event("visibilitychange"));
    await rtl.waitFor(() => assert.equal(continuation()?.replace(/[\u200e\u200f]/gu, ""), "تابع"));
  } finally {
    rtl.cleanup();
    await i18n.changeInterfaceLanguage("en", { explicit: false });
  }
});
