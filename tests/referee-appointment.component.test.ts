import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";
import { officiatingStateSchema } from "@hooma/contracts/officiating";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

test("the localized referee title opens an appointment picker and restores focus after one saved selection", async () => {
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
  const { render, fireEvent, cleanup, act } = await import("@testing-library/react");
  const { changeInterfaceLanguage } = await import("@hooma/ui/i18n");
  const { RefereeBoardPanel } =
    await import("../packages/frontend/dist/officiating/RefereeBoardPanel.js");

  try {
    for (const language of ["en", "ar"] as const) {
      await changeInterfaceLanguage(language, { explicit: false });
      const arabic = language === "ar";
      const emptySheet = { frozen: false, players: [] };
      let state = officiatingStateSchema.parse({
        tournamentId: "cup",
        tournamentMatchId: "match",
        tournamentStatus: "IN_PROGRESS",
        fixture: {
          home: { name: "Home", entryId: "home", badgeUrl: null },
          away: { name: "Away", entryId: "away", badgeUrl: null },
          scheduledAt: null,
          venueLabel: null,
          completed: false,
        },
        enabled: true,
        phase: "READY",
        periodNumber: 1,
        clockSeconds: 0,
        clockRunning: false,
        clockAnchorAt: null,
        kickedOffAt: null,
        rules: null,
        stoppage: null,
        stoppageTotals: { firstHalfSeconds: 0, secondHalfSeconds: 0 },
        announcedAddedMinutes: 0,
        score: { home: 0, away: 0 },
        lineup: { home: emptySheet, away: emptySheet },
        revision: 4,
        assignment: {
          id: "first",
          status: "ACTIVE",
          officialUserId: "old",
          officialName: "Old referee",
        },
        viewer: {
          role: "ORGANIZER",
          canControl: false,
          canManage: true,
          canReviewReport: true,
          canActivate: true,
        },
        report: null,
        timeline: [],
      });
      const calls: unknown[] = [];
      const api = {
        setRecordingAccount() {},
        async pendingRecordingCount() {
          return 0;
        },
        async flushRecording() {
          return undefined;
        },
        async state() {
          return state;
        },
        async refereeDirectory() {
          return { items: [{ username: "amina", displayName: "Amina" }], nextCursor: null };
        },
        async appoint(cup: string, match: string, command: unknown) {
          calls.push([cup, match, command]);
          state = {
            ...state,
            revision: 5,
            assignment: {
              id: "next",
              status: "PENDING",
              officialUserId: "amina",
              officialName: "Amina",
            },
          };
          return state;
        },
      };
      const view = React.createElement(RefereeBoardPanel, {
        api: api as unknown as Parameters<typeof RefereeBoardPanel>[0]["api"],
        tournamentId: "cup",
        matchId: "match",
      });
      const container = document.createElement("div");
      document.body.appendChild(container);
      await act(async () => {
        render(view, { container });
      });
      const title = container.querySelector<HTMLButtonElement>(
        ".referee-board-panel__appointment-title",
      );
      assert.ok(title, container.textContent ?? "Appointment title absent");
      assert.match(title.textContent ?? "", arabic ? /بدّل الحكم/ : /Change referee/);
      assert.equal(title.closest("section")?.dir, arabic ? "rtl" : "ltr");
      assert.equal(title.getAttribute("aria-expanded"), "false");
      assert.equal(container.querySelector("details[open]"), null);
      const appointment = title.closest("section");
      assert.ok(appointment);
      const remove = arabic ? "نحّي الحكم" : "Remove referee";
      const turnOff = arabic ? "سكّر لوحة الحكم" : "Turn Referee Board off";
      assert.ok(!appointment.textContent?.includes(remove), "remove is absent while collapsed");
      assert.ok(!appointment.textContent?.includes(turnOff), "turn-off is absent while collapsed");
      await act(async () => {
        fireEvent.click(title);
      });
      const more = appointment.querySelector<HTMLDetailsElement>(
        ".referee-board-panel__appointment-more",
      );
      assert.ok(more);
      const summary = more.querySelector("summary");
      assert.equal(summary?.textContent, arabic ? "المزيد" : "More");
      assert.equal(more.open, false);
      assert.ok(summary);
      assert.equal(
        [...more.querySelectorAll("button")].map((action) => action.textContent).join("|"),
        [remove, turnOff].join("|"),
      );
      fireEvent.click(summary);
      assert.equal(more.open, true);
      const directory = container.querySelector<HTMLSelectElement>("select");
      assert.ok(directory);
      assert.ok(
        directory
          .closest("label")
          ?.textContent?.includes(
            arabic ? "اختار حكم باش تبعثلو دعوة" : "Choose a referee to invite",
          ),
      );
      await act(async () => {
        fireEvent.change(directory, { target: { value: "amina" } });
      });
      assert.equal(title.getAttribute("aria-expanded"), "false");
      assert.ok(document.activeElement === title, "focus returns to the title");
      assert.deepEqual(calls, [
        ["cup", "match", { mode: "USERNAME", username: "amina", expectedRevision: 4 }],
      ]);
      assert.equal(container.querySelector("select"), null);
      assert.equal(appointment.querySelector(".referee-board-panel__appointment-more"), null);
      assert.match(container.textContent ?? "", /Amina/);
      cleanup();
    }
  } finally {
    cleanup();
    dom.window.close();
  }
});
