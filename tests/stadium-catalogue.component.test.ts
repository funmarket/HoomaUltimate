import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { StadiumPlaceOption, StadiumReviewItem } from "@hooma/contracts/places";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const approvedPlace: StadiumPlaceOption = {
  id: "canonical-venue",
  name: "Canonical Stadium",
  address: "15 Matchday Avenue",
  city: "Tunis",
  moderationStatus: "APPROVED",
  archivedAt: null,
  latitude: 36.8,
  longitude: 10.18,
};

const pendingItem: StadiumReviewItem = {
  id: "review-1",
  place: approvedPlace,
  status: "PENDING",
  evidence: "Federation fixture confirming professional football.",
  duplicateWarning: null,
  reviewedAt: null,
  reviewNote: null,
  createdAt: "2026-12-04T16:00:00.000Z",
};

async function setup() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/admin",
  });
  const React = await import("react");
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    FormData: dom.window.FormData,
    React,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const testing = await import("@testing-library/react");
  const { StadiumCatalogue } = await import("../apps/web/src/admin/StadiumCatalogue");
  return { dom, React, StadiumCatalogue, ...testing };
}

test("stadium proposals select an approved canonical Place and require an explicit review action", async () => {
  const { dom, React, StadiumCatalogue, cleanup, fireEvent, render, waitFor, within } =
    await setup();
  const requests: unknown[] = [];
  let items: StadiumReviewItem[] = [];
  try {
    const view = render(
      React.createElement(StadiumCatalogue, {
        api: {
          list: async () => ({ items }),
          searchPlaces: async (query) => {
            requests.push(query);
            return {
              items: [
                approvedPlace,
                { ...approvedPlace, id: "other-venue", name: "Different Stadium" },
                {
                  ...approvedPlace,
                  id: "archived-venue",
                  name: "Old Ground",
                  archivedAt: pendingItem.createdAt,
                },
              ],
            };
          },
          propose: async (input) => {
            requests.push(input);
            items = [pendingItem];
            return { ok: true };
          },
          decide: async (id, input) => {
            requests.push({ id, ...input });
            items = [
              {
                ...pendingItem,
                status: "APPROVED",
                reviewedAt: pendingItem.createdAt,
                reviewNote: input.note ?? null,
              },
            ];
            return { ok: true };
          },
        },
      }),
    );
    await view.findByText("No stadium classifications yet.");
    const search = view.getByRole("searchbox", { name: "Search canonical Places" });
    fireEvent.change(search, { target: { value: "Stadium" } });
    assert.equal(requests.length, 0, "typing must not send a search request");
    fireEvent.click(view.getByRole("button", { name: "Search Places" }));
    const archivedOption = (await view.findByRole("button", {
      name: "Select Old Ground",
    })) as HTMLButtonElement;
    assert.equal(archivedOption.disabled, true);
    fireEvent.click(view.getByRole("button", { name: "Select Canonical Stadium" }));
    const evidence = view.getByRole("textbox", { name: "Professional football evidence" });
    const source = view.getByRole("textbox", { name: "Official source URL" }) as HTMLInputElement;
    const send = view.getByRole("button", { name: "Submit for review" }) as HTMLButtonElement;
    const reference = "https://federation.example.test/competitions/fixture";
    assert.equal(send.disabled, true);
    fireEvent.change(evidence, { target: { value: pendingItem.evidence } });
    assert.equal(send.disabled, true);
    fireEvent.change(source, {
      target: { value: "http://federation.example.test/competitions/fixture" },
    });
    assert.equal(send.disabled, true);
    fireEvent.change(source, { target: { value: reference } });
    assert.equal(send.disabled, false);
    fireEvent.click(view.getByRole("button", { name: "Select Different Stadium" }));
    assert.equal((evidence as HTMLTextAreaElement).value, "");
    assert.equal(source.value, "");
    fireEvent.click(view.getByRole("button", { name: "Select Canonical Stadium" }));
    assert.equal((evidence as HTMLTextAreaElement).value, pendingItem.evidence);
    assert.equal(source.value, reference);
    fireEvent.click(view.getByRole("button", { name: "Submit for review" }));
    await view.findByText(pendingItem.evidence);
    assert.deepEqual(requests, [
      "Stadium",
      { placeId: approvedPlace.id, evidence: pendingItem.evidence, sourceUrl: reference },
    ]);

    const review = within(view.getByRole("article", { name: "Canonical Stadium classification" }));
    fireEvent.change(review.getByRole("textbox", { name: "Review note (optional)" }), {
      target: { value: "Reviewed fixture and venue" },
    });
    fireEvent.click(review.getByRole("button", { name: "Approve classification" }));
    await waitFor(() => assert.ok(view.getByText("Reviewed fixture and venue")));
    assert.deepEqual(requests.at(-1), {
      id: pendingItem.id,
      decision: "APPROVE",
      note: "Reviewed fixture and venue",
    });
    assert.equal(view.queryByRole("button", { name: "Approve classification" }), null);
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("stadium review shows duplicate evidence and refreshes authoritative status after a conflict", async () => {
  const { dom, React, StadiumCatalogue, cleanup, fireEvent, render } = await setup();
  let reads = 0;
  let decisions = 0;
  const item: StadiumReviewItem = {
    ...pendingItem,
    duplicateWarning: { placeId: "related-place", matchedBy: "NAME_COORDINATES" },
  };
  try {
    const view = render(
      React.createElement(StadiumCatalogue, {
        api: {
          list: async () => {
            reads += 1;
            return {
              items: [
                decisions
                  ? {
                      ...item,
                      status: "REJECTED",
                      reviewedAt: item.createdAt,
                      reviewNote: "Already reviewed",
                    }
                  : item,
              ],
            };
          },
          searchPlaces: async () => ({ items: [] }),
          propose: async () => ({ ok: true }),
          decide: async () => {
            decisions += 1;
            throw Object.assign(new Error("Review no longer pending"), { status: 409 });
          },
        },
      }),
    );
    await view.findByText(/Possible duplicate: related-place/);
    const approve = view.getByRole("button", {
      name: "Approve classification",
    }) as HTMLButtonElement;
    assert.equal(approve.disabled, true);
    fireEvent.click(view.getByRole("button", { name: "Reject classification" }));
    await view.findByText("Already reviewed");
    assert.equal(decisions, 1);
    assert.ok(reads >= 2);
    assert.ok(view.getByRole("alert"));
  } finally {
    cleanup();
    dom.window.close();
  }
});
