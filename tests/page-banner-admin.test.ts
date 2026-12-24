import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

function installDom() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  return dom;
}

const placement = {
  id: "HOME_TOP" as const,
  enabled: false,
  slides: [],
};

test("PageBanner Admin renders the canonical placement and preserves empty state", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { PageBannerManager } = await import("../apps/web/src/admin/PageBannerManager");
  const { MemoryRouter } = await import("react-router-dom");
  const calls: string[] = [];
  const adminApi = {
    pageBanners: {
      async list() {
        return [placement];
      },
      async setEnabled() {
        calls.push("setEnabled");
        return { ...placement, enabled: true };
      },
    },
  } as never;

  try {
    const view = render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PageBannerManager, { adminApi, placementId: "HOME_TOP" }),
      ),
    );
    await waitFor(() => assert.ok(view.getByText(/Top of the Home page/)));
    assert.ok(view.getByText("No stored slides. Add the first banner when artwork is ready."));
    assert.ok(view.getByRole("button", { name: "Off" }));
    fireEvent.click(view.getByRole("button", { name: "Add slide" }));
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "Add PageBanner slide" })));
    assert.deepEqual(calls, []);
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("adding a slide never turns an Off placement On", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    configurable: true,
  });
  Object.defineProperty(globalThis, "File", {
    value: dom.window.File,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { PageBannerManager } = await import("../apps/web/src/admin/PageBannerManager");
  const { MemoryRouter } = await import("react-router-dom");
  const calls: string[] = [];
  const enabledPlacement = {
    ...placement,
    enabled: true,
    slides: [
      {
        id: "slide-1",
        placementId: "HOME_TOP" as const,
        mediaId: "media-1",
        sortOrder: 0,
        enabled: true,
        isDecorative: false,
        altText: "Match Day",
        destinationKind: null,
        destinationUrl: null,
        variants: [],
      },
    ],
  };
  let listedPlacement = placement;
  const adminApi = {
    pageBanners: {
      async list() {
        return [listedPlacement];
      },
      async upload() {
        calls.push("upload");
        listedPlacement = { ...placement, slides: enabledPlacement.slides };
        return enabledPlacement.slides[0];
      },
      async setEnabled() {
        calls.push("setEnabled");
        listedPlacement = enabledPlacement;
        return enabledPlacement;
      },
    },
  } as never;

  try {
    const view = render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PageBannerManager, { adminApi, placementId: "HOME_TOP" }),
      ),
    );
    await waitFor(() => assert.ok(view.getByText(/Top of the Home page/)));
    fireEvent.click(view.getByRole("button", { name: "Add slide" }));
    const file = new dom.window.File(["banner"], "banner.webp", { type: "image/webp" });
    fireEvent.change(view.getByLabelText("Artwork"), { target: { files: [file] } });
    fireEvent.change(view.getByLabelText("Alt text (required)"), {
      target: { value: "Match Day" },
    });
    fireEvent.click(view.getAllByRole("button", { name: "Add slide" })[1]!);

    await waitFor(() => assert.ok(view.getByText("PageBanner slide added.")));
    // On/Off stays an explicit Admin choice: an upload alone never publishes the placement.
    assert.deepEqual(calls, ["upload"]);
    assert.ok(view.getByRole("button", { name: "Off" }));
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("PageBanner deletion requires an Admin reason and submits it with the existing delete action", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { PageBannerManager } = await import("../apps/web/src/admin/PageBannerManager");
  const { MemoryRouter } = await import("react-router-dom");
  const slide = {
    id: "slide-1",
    placementId: "HOME_TOP" as const,
    mediaId: "media-1",
    sortOrder: 0,
    enabled: true,
    isDecorative: true,
    altText: null,
    destinationKind: null,
    destinationUrl: null,
    variants: [],
  };
  let listedPlacement = { ...placement, slides: [slide] };
  const deletions: Array<{ placementId: string; slideId: string; input: unknown }> = [];
  const adminApi = {
    pageBanners: {
      async list() {
        return [listedPlacement];
      },
      async deleteSlide(placementId: string, slideId: string, input: unknown) {
        deletions.push({ placementId, slideId, input });
        listedPlacement = { ...placement, slides: [] };
        return { ok: true as const };
      },
    },
  } as never;

  try {
    const view = render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PageBannerManager, { adminApi, placementId: "HOME_TOP" }),
      ),
    );
    const deleteButton = await view.findByRole("button", { name: "Delete" });
    fireEvent.click(deleteButton);
    const reason = await view.findByLabelText("Moderation reason");
    fireEvent.click(view.getByRole("button", { name: "Confirm deletion" }));
    assert.equal(deletions.length, 0, "blank reasons must not send a delete request");
    fireEvent.change(reason, { target: { value: "  Policy violation  " } });
    fireEvent.click(view.getByRole("button", { name: "Confirm deletion" }));
    await waitFor(() => assert.equal(deletions.length, 1));
    assert.deepEqual(deletions[0], {
      placementId: "HOME_TOP",
      slideId: "slide-1",
      input: { reason: "Policy violation" },
    });
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("Banner Admin lists compact placement cards that open one placement's existing controls", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  const { cleanup, render } = await import("@testing-library/react");
  const { PageBannerManager } = await import("../apps/web/src/admin/PageBannerManager");
  const { MemoryRouter } = await import("react-router-dom");
  const slide = {
    id: "slide-1",
    placementId: "PLAY_TOP" as const,
    mediaId: "media-1",
    sortOrder: 0,
    enabled: true,
    isDecorative: true,
    altText: null,
    destinationKind: null,
    destinationUrl: null,
    variants: [],
  };
  const placements = [placement, { id: "PLAY_TOP" as const, enabled: true, slides: [slide] }];
  const adminApi = { pageBanners: { list: async () => placements } } as never;

  try {
    const view = render(
      React.createElement(MemoryRouter, null, React.createElement(PageBannerManager, { adminApi })),
    );
    const play = await view.findByRole("link", { name: /Play/ });
    assert.equal(play.getAttribute("href"), "/admin/banners/PLAY_TOP");
    assert.match(play.textContent ?? "", /On/);
    assert.match(play.textContent ?? "", /1\/3 slide\b/);
    assert.match(view.getByRole("link", { name: /Home/ }).textContent ?? "", /Off.*0\/3 slides/);
    // The launcher list never shows per-slide controls: those live on the placement screen.
    assert.equal(view.queryByRole("button", { name: "Add slide" }), null);
    assert.equal(view.queryByRole("button", { name: "Delete" }), null);
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("Italian drafts stay private, and a staged replacement goes live only on Publish", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  Object.defineProperty(globalThis, "File", { value: dom.window.File, configurable: true });
  const { createObjectURL, revokeObjectURL } = URL;
  Object.assign(URL, { createObjectURL: () => "blob:preview", revokeObjectURL: () => undefined });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { PageBannerManager } = await import("../apps/web/src/admin/PageBannerManager");
  const { MemoryRouter } = await import("react-router-dom");
  const current = {
    id: "current-1",
    placementId: "PLAY_TOP" as const,
    mediaId: "media-current",
    locale: null,
    sortOrder: 0,
    enabled: true,
    isDecorative: true,
    altText: null,
    destinationKind: null,
    destinationUrl: null,
    variants: [],
  };
  const italian = {
    ...current,
    id: "it-1",
    mediaId: "media-it",
    locale: "it" as const,
    enabled: false,
    variants: [{ variant: "display" }],
  };
  let listed = {
    id: "PLAY_TOP" as const,
    enabled: true,
    slides: [current] as (typeof current | typeof italian)[],
  };
  const calls: unknown[] = [];
  const adminApi = {
    pageBanners: {
      list: async () => [listed],
      async upload(_placementId: string, _file: Blob, input: { locale?: string }) {
        calls.push(["upload", input.locale]);
        const draft = { ...italian, id: `it-${calls.length}`, mediaId: `media-it-${calls.length}` };
        listed = { ...listed, slides: [...listed.slides, draft] };
        return draft;
      },
      async previewImage(_placementId: string, mediaId: string, variant: string) {
        calls.push(["preview", mediaId, variant]);
        return new Blob(["x"], { type: "image/webp" });
      },
      async publishSet(_placementId: string, locale: string, published: boolean) {
        calls.push(["publishSet", locale, published]);
        // Mirrors the server: Publish retires the live set and makes the draft live.
        listed = {
          ...listed,
          slides: published
            ? listed.slides
                .filter((slide) => slide.locale !== locale || !slide.enabled)
                .map((slide) => (slide.locale === locale ? { ...slide, enabled: true } : slide))
            : listed.slides.map((slide) =>
                slide.locale === locale ? { ...slide, enabled: false } : slide,
              ),
        };
        return listed;
      },
      async setEnabled() {
        calls.push(["setEnabled"]);
        return listed;
      },
    },
  } as never;

  try {
    const view = render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PageBannerManager, { adminApi, placementId: "PLAY_TOP" }),
      ),
    );
    await waitFor(() => assert.ok(view.getByText(/Top of the Play page/)));
    fireEvent.click(view.getByRole("button", { name: /Current artwork/ }));
    fireEvent.click(view.getByRole("option", { name: /Italian/ }));
    await waitFor(() => assert.ok(view.getByText(/No draft/)));
    fireEvent.click(view.getByRole("button", { name: "Add slide" }));
    // A language draft has no "Slide enabled" switch: only Publish makes it live.
    assert.equal(view.queryByLabelText("Slide enabled"), null);
    const file = new dom.window.File(["banner"], "banner.webp", { type: "image/webp" });
    fireEvent.change(view.getByLabelText("Artwork"), { target: { files: [file] } });
    fireEvent.change(view.getByLabelText("Alt text (required)"), {
      target: { value: "Partita stasera" },
    });
    fireEvent.click(view.getAllByRole("button", { name: "Add slide" })[1]!);
    await waitFor(() => assert.ok(view.getByText(/saved as a private draft/)));
    assert.ok(view.getByText(/Not live · Draft ready/));

    fireEvent.click(view.getByRole("button", { name: "Preview" }));
    await waitFor(() => assert.ok(view.getByText(/Private preview of Italian/)));
    assert.equal(
      view.container.querySelector(".page-banner-preview img")?.getAttribute("src"),
      "blob:preview",
    );

    fireEvent.click(view.getByRole("button", { name: "Publish Italian" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Unpublish Italian" })));

    // Replacement: the live set stays live and read-only while its replacement is staged.
    fireEvent.click(view.getByRole("button", { name: "Add replacement slide" }));
    fireEvent.change(view.getByLabelText("Artwork"), { target: { files: [file] } });
    fireEvent.change(view.getByLabelText("Alt text (required)"), {
      target: { value: "Nuova partita" },
    });
    fireEvent.click(view.getAllByRole("button", { name: "Add slide" }).at(-1)!);
    await waitFor(() => assert.ok(view.getByText(/Live · Draft ready/)));
    assert.equal(view.queryByRole("button", { name: "Unpublish Italian" }), null);
    assert.equal(view.getAllByRole("button", { name: "Edit" }).length, 1, "only the draft edits");
    fireEvent.click(view.getByRole("button", { name: "Publish Italian" }));
    await waitFor(() => assert.ok(view.getByText(/replacement published/)));
    assert.ok(view.getByRole("button", { name: "Unpublish Italian" }));
    assert.deepEqual(calls, [
      ["upload", "it"],
      ["preview", "media-it-1", "display"],
      ["publishSet", "it", true],
      ["upload", "it"],
      ["publishSet", "it", true],
    ]);
  } finally {
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    cleanup();
    dom.window.close();
  }
});
