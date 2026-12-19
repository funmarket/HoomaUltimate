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

const rules = {
  template: "STANDARD",
  clockMode: "CONTINUOUS",
  halfTimeMinutes: 5,
  resolution: "DRAW_ALLOWED",
  periodSeconds: 1500,
};
const toss = {
  winner: "HOME",
  choice: "KICKOFF",
  winnerAttacks: "LEFT",
  firstHalf: { HOME: "LEFT", AWAY: "RIGHT" },
  secondHalf: { HOME: "RIGHT", AWAY: "LEFT" },
  firstKickoff: "HOME",
  secondKickoff: "AWAY",
};
const preparation = (saved: boolean, blockedBy: string | null = null) => ({
  officialAccepted: true,
  rosterReady: false,
  kickoffAvailable: blockedBy === null,
  kickoffBlockedBy: blockedBy,
  templates: [rules],
  toss: saved ? toss : null,
  selectedTemplate: "STANDARD",
  savedRevision: saved ? 3 : null,
  roster: { HOME: [], AWAY: [] },
});
const state = (canKickoff: boolean) => ({
  playEventId: null,
  privateFixtureId: null,
  fixture: { home: { name: "Alpha" }, away: { name: "Beta" } },
  viewer: { canKickoff, role: "OFFICIAL" },
});

async function mount(options: {
  saved: boolean;
  canKickoff: boolean;
  save?: (input: { winner: string }) => Promise<string>;
  blockedBy?: string | null;
}) {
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
  const { RefereePreparation } =
    await import("../packages/frontend/dist/officiating/RefereePreparation.js");
  const log: string[] = [];
  const notices: string[] = [];
  const screen = rtl.render(
    React.createElement(RefereePreparation, {
      preparation: preparation(options.saved, options.blockedBy ?? null),
      state: state(options.canKickoff),
      isArabic: false,
      busy: false,
      save: async (input: { winner: string }) => {
        log.push(`save:${input.winner}`);
        return options.save ? options.save(input) : "applied";
      },
      refresh: () => {},
      kickOff: () => log.push("kickoff"),
      notify: (message: string) => notices.push(message),
    } as never),
  );
  return { rtl, screen, log, notices, dom };
}

test("Kick off with a complete draft saves it first, then starts the match", async () => {
  const { rtl, screen, log, notices, dom } = await mount({ saved: true, canKickoff: true });
  try {
    rtl.fireEvent.click(screen.getByRole("button", { name: "Edit preparation" }));
    rtl.fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "AWAY" } });
    rtl.fireEvent.click(screen.getByRole("button", { name: "Kick off" }));
    await rtl.waitFor(() => assert.deepEqual(log, ["save:AWAY", "kickoff"]));
    assert.deepEqual(notices, []);
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("A failed save warns without blocking and kickoff still runs", async () => {
  const { rtl, screen, log, notices, dom } = await mount({
    saved: true,
    canKickoff: true,
    save: async () => "refused",
  });
  try {
    rtl.fireEvent.click(screen.getByRole("button", { name: "Edit preparation" }));
    rtl.fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "AWAY" } });
    rtl.fireEvent.click(screen.getByRole("button", { name: "Kick off" }));
    await rtl.waitFor(() => assert.deepEqual(log, ["save:AWAY", "kickoff"]));
    assert.equal(notices.length, 1);
    assert.match(notices[0]!, /last saved toss/);
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("An incomplete draft saves as it is and kickoff still runs with no notice", async () => {
  const { rtl, screen, log, notices, dom } = await mount({ saved: true, canKickoff: true });
  try {
    rtl.fireEvent.click(screen.getByRole("button", { name: "Edit preparation" }));
    rtl.fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "" } });
    rtl.fireEvent.click(screen.getByRole("button", { name: "Kick off" }));
    await rtl.waitFor(() => assert.deepEqual(log, ["save:null", "kickoff"]));
    assert.deepEqual(notices, []);
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("An untouched form kicks off with no save and no notice", async () => {
  const { rtl, screen, log, notices, dom } = await mount({ saved: true, canKickoff: true });
  try {
    rtl.fireEvent.click(screen.getByRole("button", { name: "Edit preparation" }));
    rtl.fireEvent.click(screen.getByRole("button", { name: "Kick off" }));
    await rtl.waitFor(() => assert.deepEqual(log, ["kickoff"]));
    assert.deepEqual(notices, []);
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("With no saved preparation Kick off is enabled and saves the unset sheet first", async () => {
  const { rtl, screen, log, dom } = await mount({ saved: false, canKickoff: false });
  try {
    const button = screen.getByRole("button", { name: "Kick off" }) as HTMLButtonElement;
    assert.equal(button.disabled, false);
    rtl.fireEvent.click(button);
    await rtl.waitFor(() => assert.deepEqual(log, ["kickoff"]));
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("With no saved preparation a complete draft saves first, then kickoff runs", async () => {
  const { rtl, screen, log, dom } = await mount({ saved: false, canKickoff: false });
  try {
    const button = screen.getByRole("button", { name: "Kick off" }) as HTMLButtonElement;
    const boxes = screen.getAllByRole("combobox");
    const choose = (index: number, value: string) =>
      rtl.fireEvent.change(boxes[index]!, { target: { value } });
    choose(0, "HOME");
    choose(1, "KICKOFF");
    const attacks = boxes.find((box) =>
      [...(box as HTMLSelectElement).options].some((option) => option.value === "LEFT"),
    );
    if (attacks) rtl.fireEvent.change(attacks, { target: { value: "LEFT" } });
    rtl.fireEvent.click(button);
    await rtl.waitFor(() => assert.deepEqual(log, ["save:HOME", "kickoff"]));
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("A save that throws never stops Kick off", async () => {
  const { rtl, screen, log, notices, dom } = await mount({
    saved: true,
    canKickoff: true,
    save: async () => {
      throw new Error("network");
    },
  });
  try {
    rtl.fireEvent.click(screen.getByRole("button", { name: "Edit preparation" }));
    rtl.fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "AWAY" } });
    rtl.fireEvent.click(screen.getByRole("button", { name: "Kick off" }));
    await rtl.waitFor(() => assert.deepEqual(log, ["save:AWAY", "kickoff"]));
    assert.equal(notices.length, 1);
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});

test("A blocked Kick off names its reason and stays disabled", async () => {
  const { rtl, screen, log, dom } = await mount({
    saved: false,
    canKickoff: false,
    blockedBy: "ENTRIES_MISSING",
  });
  try {
    assert.ok(screen.getByText("Kick off opens when both teams are on the match."));
    assert.equal(
      (screen.getByRole("button", { name: "Kick off" }) as HTMLButtonElement).disabled,
      true,
    );
    assert.deepEqual(log, []);
  } finally {
    rtl.cleanup();
    dom.window.close();
  }
});
