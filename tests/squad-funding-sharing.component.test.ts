import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.js";

const me = {
  id: "user-1",
  communities: [{ id: "hooma-1", name: "North", role: "FOUNDER" }],
  teams: [{ id: "team-1", name: "Eagles", responsibilities: ["COACH"] }],
  athletesCommunities: [
    { id: "squad-1", name: "Runners", role: "MODERATOR" },
    { id: "squad-2", name: "Cyclists", role: "MEMBER" },
  ],
};

for (const [feature, openButton] of [
  ["donations", "Offer an item"],
  ["fundme", "Start a campaign"],
] as const) {
  test(
    feature + " distinguishes Squad publisher and audience without changing their IDs",
    async () => {
      const dom = installPitchDom("http://localhost/requests/" + feature);
      const React = await dom.installReact();
      const { render, fireEvent, cleanup } = await import("@testing-library/react");
      const { MemoryRouter } = await import("react-router-dom");
      const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
      const Page =
        feature === "donations"
          ? (await import("../packages/frontend/src/donations/DonationsPage.tsx")).DonationsPage
          : (await import("../packages/frontend/src/fundraising/FundraisingPage.tsx"))
              .FundraisingPage;
      const calls: string[] = [];
      globalThis.fetch = async (input, init) => {
        const path = new URL(String(input)).pathname;
        calls.push(init?.method ?? "GET");
        if (path === "/api/public/v1/auth/session") return jsonResponse(me);
        if (path === "/api/public/v1/help/taxonomy") {
          return jsonResponse({ sports: [], community: { subcategories: [] } });
        }
        if (path.includes("page-banner")) {
          return jsonResponse({ placementId: "REQUESTS_TOP", enabled: false, slides: [] });
        }
        return jsonResponse({ items: [], nextCursor: null });
      };
      const view = render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            HoomaFrontendProvider,
            { transport: { baseUrl: "http://localhost" } },
            React.createElement(Page),
          ),
        ),
      );
      try {
        fireEvent.click(await view.findByRole("button", { name: openButton }));
        const publisher = (await view.findByLabelText("Publish as")) as HTMLSelectElement;
        const audience = view.getByLabelText("Who can see this?") as HTMLSelectElement;
        const options = (select: HTMLSelectElement) =>
          [...select.options].map((option) => [option.value, option.textContent?.trim()]);
        assert.ok(
          options(publisher).some(
            ([value, label]) => value === "athletes:squad-1" && label === "Squad · Runners",
          ),
        );
        assert.ok(!options(publisher).some(([value]) => value === "athletes:squad-2"));
        assert.ok(
          options(audience).some(
            ([value, label]) =>
              value === "ATHLETES_COMMUNITY:squad-2" && label === "Squad · Cyclists",
          ),
        );
        assert.ok(
          options(publisher).some(
            ([value, label]) => value === "community:hooma-1" && label === "HOOMA · North",
          ),
        );
        assert.ok(
          options(publisher).some(
            ([value, label]) => value === "team:team-1" && label === "Team · Eagles",
          ),
        );
        assert.equal(
          calls.some((method) => method !== "GET"),
          false,
        );
      } finally {
        cleanup();
        dom.restore();
      }
    },
  );
}
