import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const at = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(23, 30, 0, 0);
  return date.toISOString();
};
const match = (id: string, title: string, days = 1) => ({
  id,
  title,
  description: null,
  startsAt: at(days),
  venueName: "Court",
  address: null,
  place: null,
  capacity: 10,
  community: null,
  playDetails: { format: "FIVE_V_FIVE" },
  organiser: { username: "sami", displayName: "Sami", photoUrl: null },
  _count: { rsvps: 3, checkIns: 0 },
});
const calendar = {
  truncated: false,
  items: [{ startsAt: at(1), format: "FIVE_V_FIVE", community: { id: "c1", name: "Medina" } }],
};

async function openGames(
  list: (url: URL) => unknown,
  days: (url: URL) => unknown = () => calendar,
) {
  const requests: URL[] = [];
  const { React, rtl } = await openFlowDom((input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/open-matches/calendar")) return days(url);
    if (url.pathname.endsWith("/open-matches")) {
      requests.push(url);
      return list(url);
    }
    if (url.pathname.endsWith("/auth/session")) return Response.json(null);
    return { items: [], nextCursor: null };
  });
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { PlayPage } = await import("../packages/frontend/src/events/PlayPage.js");
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(PlayPage, {
          PersonOverlay: ({ presentation }: { presentation: { username: string } }) =>
            React.createElement("div", { role: "dialog" }, `card of ${presentation.username}`),
        }),
      ),
    ),
  );
  return { rtl, view, requests };
}
const page = (...items: unknown[]) => ({ items, nextCursor: null });

test("the list asks for open places and organisers; a day narrows it to that local day", async () => {
  const { rtl, view, requests } = await openGames(() => page(match("e1", "Night five")));
  try {
    await view.findByText("Night five");
    assert.equal(
      view.container.querySelector(".pickup-match-card-format")?.textContent,
      "Five v five",
    );
    assert.equal(
      view.getByRole("link", { name: "Create match" }).getAttribute("href"),
      "/events/new",
    );
    assert.equal(requests[0]!.searchParams.get("available"), "1");
    assert.equal(requests[0]!.searchParams.get("organiser"), "1");
    const tomorrow = view.getByRole("button", { name: /Games: 1$/ });
    rtl.fireEvent.click(tomorrow);
    await rtl.waitFor(() => assert.ok(requests.at(-1)!.searchParams.get("from")));
    const last = requests.at(-1)!.searchParams;
    const start = Date.parse(at(1));
    assert.ok(Date.parse(last.get("from")!) <= start && start < Date.parse(last.get("to")!));
    rtl.fireEvent.change(view.getByRole("combobox", { name: "HOOMA" }), {
      target: { value: "c1" },
    });
    rtl.fireEvent.click(view.getByRole("switch", { name: "Show full" }));
    await rtl.waitFor(() => assert.equal(requests.at(-1)!.searchParams.get("available"), null));
    assert.equal(requests.at(-1)!.searchParams.get("community"), "c1");
    assert.ok(requests.at(-1)!.searchParams.get("from"), "the day stays chosen");
  } finally {
    rtl.cleanup();
  }
});

test("a late answer to an earlier choice never replaces the newer list", async () => {
  let release: () => void = () => undefined;
  const { rtl, view } = await openGames(async (url) => {
    const format = url.searchParams.get("format");
    if (format === "SEVEN_V_SEVEN") {
      await new Promise<void>((resolve) => (release = resolve));
      return Response.json(page(match("e7", "Late seven")));
    }
    return Response.json(page(match(`e-${format}`, format ?? "Every size")));
  });
  try {
    await view.findByText("Every size");
    const size = view.getByRole("combobox", { name: "Game size" });
    rtl.fireEvent.change(size, { target: { value: "SEVEN_V_SEVEN" } });
    rtl.fireEvent.change(size, { target: { value: "NINE_V_NINE" } });
    await view.findByText("NINE_V_NINE");
    await rtl.act(async () => release());
    assert.equal(view.queryByText("Late seven"), null);
  } finally {
    rtl.cleanup();
  }
});

test("nothing matching offers to clear; load more keeps the choice", async () => {
  const { rtl, view, requests } = await openGames((url) => {
    if (url.searchParams.get("format") === "NINE_V_NINE") return page();
    if (url.searchParams.get("cursor")) return page(match("e2", "Second page"));
    return { items: [match("e1", "First page")], nextCursor: "e1" };
  });
  try {
    await view.findByText("First page");
    rtl.fireEvent.change(view.getByRole("combobox", { name: "Game size" }), {
      target: { value: "FIVE_V_FIVE" },
    });
    await view.findByText("First page");
    rtl.fireEvent.click(await view.findByRole("button", { name: "Load more matches" }));
    await view.findByText("Second page");
    assert.equal(requests.at(-1)!.searchParams.get("format"), "FIVE_V_FIVE");
    rtl.fireEvent.change(view.getByRole("combobox", { name: "Game size" }), {
      target: { value: "NINE_V_NINE" },
    });
    await view.findByText("No games match");
    assert.equal(view.queryByText("No open matches yet."), null);
    rtl.fireEvent.click(view.getByRole("button", { name: "Clear filters" }));
    await view.findByText("First page");
  } finally {
    rtl.cleanup();
  }
});

test("without the calendar the list still works, and the organiser photo opens their card", async () => {
  const { rtl, view } = await openGames(
    () => page(match("e1", "Night five")),
    () => Response.json({ error: { code: "X", message: "x" } }, { status: 500 }),
  );
  try {
    await view.findByText("Night five");
    assert.equal(view.queryByRole("button", { name: /Games: 1$/ }), null);
    assert.equal(view.queryByRole("dialog"), null);
    rtl.fireEvent.click(view.getByRole("button", { name: "Organised by Sami" }));
    assert.equal(view.getByRole("dialog").textContent, "card of sami");
  } finally {
    rtl.cleanup();
  }
});

test("day badges show complete filtered counts and omit unknown or zero counts", async () => {
  const five = Array.from({ length: 5 }, () => calendar.items[0]!);
  const { view, rtl } = await openGames(
    () => page(),
    (url) =>
      url.searchParams.has("available")
        ? { items: five, truncated: false }
        : { items: five, truncated: true },
  );
  try {
    const day = await view.findByRole("button", { name: /Games: 5$/ });
    assert.equal(day.querySelector(".play-finder__count")?.textContent, "5");
    assert.equal(view.container.querySelectorAll(".play-finder__count").length, 1);
    rtl.fireEvent.change(view.getByRole("combobox", { name: "Game size" }), {
      target: { value: "SEVEN_V_SEVEN" },
    });
    assert.equal(view.container.querySelector(".play-finder__count"), null);
    rtl.fireEvent.change(view.getByRole("combobox", { name: "Game size" }), {
      target: { value: "" },
    });
    await view.findByRole("button", { name: /Games: 5$/ });
    rtl.fireEvent.click(view.getByRole("switch", { name: "Show full" }));
    await rtl.waitFor(() =>
      assert.equal(view.container.querySelector(".play-finder__count"), null),
    );
    assert.ok(view.getByLabelText("Choose a date"));
  } finally {
    rtl.cleanup();
  }
});

test("calendar opens a whole month and selecting a future day applies the existing filter", async () => {
  const { view, rtl, requests } = await openGames(() => page());
  try {
    rtl.fireEvent.click(view.getByRole("button", { name: "Choose a date" }));
    const sheet = view.getByRole("dialog");
    const now = new Date();
    const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    assert.equal(sheet.querySelectorAll(".play-calendar-sheet__day").length, monthDays);
    rtl.fireEvent.click(view.getByRole("button", { name: "Next month" }));
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const first = sheet.querySelector<HTMLButtonElement>(".play-calendar-sheet__day")!;
    assert.equal(first.disabled, false);
    rtl.fireEvent.click(first);
    await rtl.waitFor(() => assert.ok(requests.at(-1)?.searchParams.get("from")));
    assert.equal(Date.parse(requests.at(-1)!.searchParams.get("from")!), nextMonth.getTime());
    assert.equal(view.queryByRole("dialog"), null);
  } finally {
    rtl.cleanup();
  }
});
