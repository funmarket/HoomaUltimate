import { openFlowDom } from "./helpers/flow-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";

async function openPages() {
  const { React, rtl } = await openFlowDom(() => null);
  const moves: number[] = [];
  window.scrollTo = ((_x: number, y: number) => void moves.push(y)) as typeof window.scrollTo;
  const { BrowserRouter, useNavigate } = await import("react-router-dom");
  const { useOpenPagesAtTop } = await import("../apps/web/src/app/shell/open-pages-at-top.ts");
  let go: ReturnType<typeof useNavigate>;
  const Page = () => {
    useOpenPagesAtTop();
    go = useNavigate();
    return null;
  };
  rtl.render(React.createElement(BrowserRouter, null, React.createElement(Page)));
  return { rtl, moves, go: (...to: [string]) => rtl.act(async () => go(...to)) };
}

afterEach(async () => (await import("@testing-library/react")).cleanup());

test("a newly opened page starts at its top; the same page and Back keep their place", async () => {
  const { rtl, moves, go } = await openPages();
  assert.deepEqual(moves, [], "the first page is left to the browser");
  await go("/rides");
  assert.deepEqual(moves, [0]);
  await go("/rides?context=GENERAL");
  assert.deepEqual(moves, [0], "a filter on the same page does not jump");
  await go("/rides/offers/1#stops");
  assert.deepEqual(moves, [0], "a link to a part of a page is not overridden");
  await go("/rides/mine");
  assert.deepEqual(moves, [0, 0]);
  await rtl.act(async () => {
    window.history.back();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  assert.equal(window.location.pathname, "/rides/offers/1");
  assert.deepEqual(moves, [0, 0], "Back is restored by the browser");
});
