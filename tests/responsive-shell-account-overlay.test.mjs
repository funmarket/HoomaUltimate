import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("base shell is horizontally neutral without a compatibility inset", async () => {
  const [styles, account] = await Promise.all([
    read("apps/web/src/styles.css"),
    read("apps/web/src/account/account.css"),
  ]);

  const baseShell = styles.match(/(?:^|\})\s*\.foundation-shell\s*\{([^{}]*)\}/)?.[1] ?? "";
  const topbar = account.match(/\.hooma-topbar\s*\{([^{}]*)\}/)?.[1] ?? "";

  assert.doesNotMatch(styles, /min-width:\s*320px/);
  assert.doesNotMatch(styles, /--shell-inline|foundation-shell--inline-/);
  assert.match(baseShell, /width:\s*100%/);
  assert.match(baseShell, /padding:\s*0 0 48px/);
  assert.doesNotMatch(baseShell, /--shell-inline/);
  assert.doesNotMatch(topbar, /margin-inline|--shell-inline|100vw|transform|!important/);
  for (const side of ["left", "right"]) {
    assert.match(
      topbar,
      new RegExp(`padding-${side}:\\s*max\\([\\s\\S]*var\\(--hooma-ui-page-inline\\)`),
    );
    assert.match(topbar, new RegExp(`--hooma-safe-area-inset-${side}`));
    assert.match(topbar, new RegExp(`--hooma-content-safe-area-inset-${side}`));
  }
});

test("account menu uses the browser top layer and collision-aware viewport geometry", async () => {
  const [header, account, overlay] = await Promise.all([
    read("packages/ui/src/account/HoomaAccountHeader.tsx"),
    read("apps/web/src/account/account.css"),
    read("packages/ui/src/overlay/anchored-popover.ts"),
  ]);

  assert.match(header, /popover="auto"/);
  assert.match(header, /useAnchoredPopover\(/);
  assert.doesNotMatch(header, /accountMenuGeometry/);

  assert.match(overlay, /\.showPopover\(\)/);
  assert.match(overlay, /\.hidePopover\(\)/);
  assert.match(overlay, /window\.visualViewport/);
  assert.match(overlay, /\.hooma-bottom-nav:not\(\.hooma-bottom-nav--hidden\)/);
  assert.match(overlay, /maxHeight:\s*Math\.max\(0, bottomLimit - top\)/);
  assert.match(overlay, /addEventListener\("resize", updateGeometry\)/);
  assert.match(overlay, /addEventListener\("scroll", updateGeometry\)/);
  assert.match(account, /\.hooma-account-menu\s*\{[\s\S]*position:\s*fixed/);
  assert.doesNotMatch(account, /\.hooma-account-menu\s*\{[\s\S]*top:\s*calc\(100%/);
});

test("the notification panel shares the one anchored-overlay geometry implementation", async () => {
  const [bell, account] = await Promise.all([
    read("apps/web/src/notifications/UserNotificationControl.tsx"),
    read("apps/web/src/account/account.css"),
  ]);

  assert.match(bell, /useAnchoredPopover\(/);
  assert.match(bell, /popover="auto"/);
  assert.doesNotMatch(bell, /notificationMenuGeometry|getBoundingClientRect/);
  assert.match(bell, /page\.unreadCount/);

  const notificationPopoverRule =
    account.match(/\.hooma-notification-popover\s*\{([^{}]*)\}/)?.[1] ?? "";
  assert.match(notificationPopoverRule, /position:\s*fixed/);
  assert.doesNotMatch(notificationPopoverRule, /display:\s*flex/);
  assert.match(account, /\.hooma-notification-popover:popover-open\s*\{\s*display:\s*flex/);
  assert.doesNotMatch(notificationPopoverRule, /z-index|right:\s*0;|inset-block-start/);

  const notificationListRule = account.match(/\.hooma-notification-list\s*\{([^{}]*)\}/)?.[1] ?? "";
  assert.match(notificationListRule, /block-size:\s*clamp\(144px,\s*30dvh,\s*320px\)/);
  assert.match(notificationListRule, /overflow-y:\s*auto/);
});
