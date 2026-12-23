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

test("switching to Private drops every share choice and keeps the owning community", async () => {
  const { window } = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node"] as const)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (window as unknown as Record<string, unknown>)[key],
    });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { configurable: true, value: React });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const target = "33333333-3333-4333-8333-333333333333";
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ items: [{ kind: "HOOMA", id: target, name: "Marsa" }] }), {
      headers: { "content-type": "application/json" },
    });
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PlayAudienceFields } =
    await import("../packages/frontend/src/events/PlayAudienceFields.tsx");
  const me = { communities: [{ id: "club", name: "My Club", role: "FOUNDER" }] };
  const { container } = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } } as never,
      React.createElement(
        "form",
        null,
        React.createElement(PlayAudienceFields, {
          me: me as never,
          prefill: { visibility: "", communityId: "", title: "", description: "" },
          reconfirm: false,
        }),
      ),
    ),
  );
  const pick = (name: string, value: string) =>
    fireEvent.click(container.querySelector(`input[name="${name}"][value="${value}"]`)!);
  const sent = () =>
    Object.fromEntries(new window.FormData(container.querySelector("form")!).entries());

  pick("communityId", "club");
  pick("shareKind", "HOOMA");
  await waitFor(() => assert.ok(container.querySelector(`input[value="${target}"]`)));
  pick("shareTargetId", target);
  fireEvent.click(container.querySelector('input[name="shareToHomeNow"]')!);
  assert.equal(sent().shareTargetId, target);
  assert.equal(sent().shareToHomeNow, "on");

  pick("visibility", "PRIVATE");
  const hidden = sent();
  assert.equal(hidden.visibility, "PRIVATE");
  assert.equal(hidden.communityId, "club");
  for (const name of ["shareKind", "shareTargetId", "shareToHomeNow"])
    assert.ok(!(name in hidden), name);

  // Back to Public starts from Everyone, as the previous form did.
  pick("visibility", "OPEN");
  assert.equal(sent().shareKind, "EVERYONE");
  assert.ok(!("shareTargetId" in sent()));
  cleanup();
});
