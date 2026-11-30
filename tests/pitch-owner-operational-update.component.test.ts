import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { ManagedPitchApprovedState } from "@hooma/contracts/pitch";

const profile: ManagedPitchApprovedState = {
  id: "pitch-capability-1",
  summary: "Current public football rental offer.",
  hourlyRateMinor: 50_000,
  currency: "TND",
  approvedAt: "2026-01-01T00:00:00.000Z",
};

async function renderEditor(reviewPending: boolean) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
  });
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "FormData",
  ];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const calls: Array<{ path: string; method: string; body: unknown }> = [];

  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      path: `${url.pathname}${url.search}`,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    return new Response(
      JSON.stringify({ ...profile, summary: "Owner saved the new football offer." }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const React = await import("react");
    const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchOperationalProfileEditor } =
      await import("../packages/frontend/src/pitch/PitchOperationalProfileEditor.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchOperationalProfileEditor, {
          placeId: "place-1",
          profile,
          reviewPending,
          onSaved: async () => undefined,
        }),
      ),
    );
    return {
      view,
      calls,
      fireEvent,
      waitFor,
      close: () => {
        cleanup();
        globalThis.fetch = originalFetch;
        for (const [key, descriptor] of previous) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor);
          else Reflect.deleteProperty(globalThis, key);
        }
        if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
        else Reflect.deleteProperty(globalThis, "React");
        dom.window.close();
      },
    };
  } catch (error) {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
    throw error;
  }
}

test("approved Pitch owner saves the current profile through the Pitch management API", async () => {
  const editor = await renderEditor(false);
  try {
    editor.fireEvent.change(editor.view.getByLabelText("Pitch offering"), {
      target: { value: "Owner-managed floodlit football field." },
    });
    editor.fireEvent.change(editor.view.getByLabelText("Hourly rental price"), {
      target: { value: "72.5" },
    });
    editor.fireEvent.change(editor.view.getByLabelText("Currency"), {
      target: { value: "EUR" },
    });
    const form = editor.view.getByRole("button", { name: "Save changes" }).closest("form");
    assert.ok(form);
    editor.fireEvent.submit(form);

    await editor.waitFor(() => {
      assert.ok(editor.view.getByText("Pitch details saved."));
    });
    assert.deepEqual(editor.calls, [
      {
        path: "/api/v1/pitch/place-1/manage",
        method: "PATCH",
        body: {
          summary: "Owner-managed floodlit football field.",
          hourlyRateMinor: 7_250,
          currency: "EUR",
        },
      },
    ]);
  } finally {
    editor.close();
  }
});

test("a pending historical Pitch review disables direct save without hiding the pending state", async () => {
  const editor = await renderEditor(true);
  try {
    assert.ok(editor.view.getByText(/An earlier Pitch application is waiting for review/));
    assert.equal(
      editor.view.getByRole("button", { name: "Save changes" }).hasAttribute("disabled"),
      true,
    );
    assert.deepEqual(editor.calls, []);
  } finally {
    editor.close();
  }
});
