import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import postcss from "postcss";

const mainSource = new URL("../apps/web/src/main.tsx", import.meta.url);
const themeCss = new URL("../apps/web/src/theme.css", import.meta.url);
const legacyCss = new URL("../apps/web/src/styles.css", import.meta.url);
const accountCss = new URL("../apps/web/src/account/account.css", import.meta.url);
const profileCss = new URL("../apps/web/src/profile/profile.css", import.meta.url);

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex
      .slice(1)
      .match(/.{2}/g)
      .map((channel) => Number.parseInt(channel, 16) / 255)
      .map((channel) =>
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
      );
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };

  const light = Math.max(luminance(foreground), luminance(background));
  const dark = Math.min(luminance(foreground), luminance(background));
  return (light + 0.05) / (dark + 0.05);
}

async function cssFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = new URL(
      entry.name,
      directory.href.endsWith("/") ? directory : `${directory.href}/`,
    );
    if (entry.isDirectory()) files.push(...(await cssFiles(target)));
    else if (entry.name.endsWith(".css")) files.push(target);
  }
  return files;
}

// Evaluate the authored Light rules across their owners. Resolve the same palette
// custom properties that the browser sees, rather than assuming one override file.
const lightSources = (async () => {
  const root = new URL("../", import.meta.url);
  const palette = await readFile(new URL("packages/ui/src/appearance/palettes.css", root), "utf8");
  const theme = await readFile(themeCss, "utf8");
  const values = new Map();
  for (const css of [palette, theme]) {
    for (const node of postcss.parse(css).nodes) {
      if (node.type !== "rule" || ![":root", ':root[data-theme="light"]'].includes(node.selector))
        continue;
      node.walkDecls(/^--/, (d) => values.set(d.prop, d.value));
    }
  }
  values.set("--hooma-palette-canvas", "#f0f4f9");
  const resolve = (text, depth = 0) => {
    if (depth > 12) return text;
    const start = text.indexOf("var(");
    if (start === -1) return text;
    let nesting = 1;
    let end = start + 4;
    for (; end < text.length && nesting > 0; end++) {
      if (text[end] === "(") nesting++;
      if (text[end] === ")") nesting--;
    }
    if (nesting !== 0) return text;
    const [name, ...fallback] = text.slice(start + 4, end - 1).split(",");
    const value =
      values.get(name.trim()) ?? (fallback.length ? fallback.join(",").trim() : undefined);
    return (
      text.slice(0, start) +
      (value ? resolve(value, depth + 1) : text.slice(start, end)) +
      resolve(text.slice(end), depth + 1)
    );
  };
  const files = (
    await Promise.all(
      ["apps/web/src/", "packages/frontend/src/", "packages/ui/src/"].map((dir) =>
        cssFiles(new URL(dir, root)),
      ),
    )
  ).flat();
  const out = [];
  for (const file of files) {
    postcss.parse(await readFile(file, "utf8")).walkRules((rule) => {
      if (
        !rule.selector.includes('[data-theme="light"]') &&
        !rule.nodes.some((d) => d.type === "decl" && d.value.includes("var(--hooma-paper-"))
      )
        return;
      const clone = rule.clone();
      clone.walkDecls((d) => {
        d.value = resolve(d.value);
      });
      out.push(clone.toString());
    });
  }
  return out.join("\n");
})();

const featureCss = (file) =>
  readFile(new URL(`../packages/frontend/src/${file}`, import.meta.url), "utf8");

function assertLightRole(css, selector, prop, value) {
  const matches = [];
  postcss.parse(css).walkRules((rule) => {
    if (!rule.selector.replace(/\s+/g, " ").includes(selector)) return;
    rule.walkDecls(prop, (declaration) => matches.push(declaration.value));
  });
  assert.ok(
    matches.includes(value),
    `${selector} ${prop}: expected ${value}, saw ${matches.join(", ")}`,
  );
}

test("Light appearance exposes the complete high-contrast HOOMA palette", async () => {
  const css = await readFile(themeCss, "utf8");
  const light = css.match(/:root\[data-theme="light"\]\s*\{([\s\S]*?)\}/)?.[1] ?? "";

  assert.match(light, /--app-bg:\s*#f0f4f9/);
  assert.match(light, /--app-surface:\s*#ffffff/);
  assert.match(light, /--app-subtle:\s*#f5f6f8/);
  assert.match(light, /--app-text-strong:\s*var\(--hooma-palette-text-strong\)/);
  assert.match(light, /--app-text:\s*var\(--hooma-palette-text\)/);
  assert.match(light, /--app-text-secondary:\s*var\(--hooma-palette-muted\)/);
  assert.match(light, /--app-accent:\s*#2f6f3e/);
  assert.match(light, /--app-gold:\s*#8a6500/);
  assert.match(light, /--app-positive:\s*#008047/);
  assert.match(light, /--hooma-ui-bg:\s*#f0f4f9/);
  assert.match(light, /--hooma-ui-surface:\s*#ffffff/);
  assert.match(light, /--hooma-ui-text:\s*var\(--hooma-palette-text-strong\)/);
  assert.match(light, /--hooma-ui-accent:\s*#2f6f3e/);
  assert.match(light, /--app-people-blue:\s*#0075c9/);
});

test("Light palette text and primary actions preserve readable contrast", () => {
  assert.ok(contrastRatio("#192330", "#ffffff") >= 4.5);
  assert.ok(contrastRatio("#505b66", "#ffffff") >= 4.5);
  assert.ok(contrastRatio("#ffffff", "#2f6f3e") >= 4.5);
  assert.ok(contrastRatio("#008047", "#ffffff") >= 4.5);
  assert.ok(contrastRatio("#245c33", "#f0f4f9") >= 4.5);
  assert.ok(contrastRatio("#005fcc", "#f0f4f9") >= 4.5);
  assert.ok(contrastRatio("#8a6500", "#ffffff") >= 4.5);
  assert.ok(contrastRatio("#a33c00", "#ffffff") >= 4.5);
});

test("Athletes foreground roles adapt to Light without styling photo artwork", async () => {
  const main = await featureCss("athletes/athletes.css");
  const calendar = await featureCss("athletes/athletes-calendar.css");
  const media = await featureCss("athletes/athletes-photo-board.css");
  const management = await featureCss("athletes/athletes-member-management.css");

  assertLightRole(main, ".athletes-hero h1", "color", "var(--hooma-palette-text)");
  assertLightRole(main, ".athletes-hero p", "color", "var(--hooma-palette-muted)");
  assertLightRole(
    calendar,
    ".athletes-calendar__weekdays span",
    "color",
    "var(--hooma-palette-muted)",
  );
  assertLightRole(
    calendar,
    ".athletes-calendar__month-nav button",
    "color",
    "var(--hooma-palette-text)",
  );
  assertLightRole(media, ".athletes-photo-board__heading p", "color", "var(--hooma-palette-muted)");
  assertLightRole(
    management,
    ".athletes-direct-add__field > span",
    "color",
    "var(--hooma-palette-muted)",
  );
  assert.ok(contrastRatio("#505b66", "#ffffff") >= 4.5);
});

test("Calendar event counts use shared palette roles and the readable type floor", async () => {
  const css = await featureCss("athletes/athletes-calendar.css");
  assert.doesNotMatch(css, /data-theme|data-appearance/);
  assertLightRole(css, ".athletes-calendar__event-count", "color", "var(--hooma-palette-accent)");
  assertLightRole(
    css,
    ".athletes-calendar__event-count",
    "background",
    "var(--hooma-palette-surface)",
  );
  assertLightRole(
    css,
    ".athletes-calendar__event-count",
    "font-size",
    "var(--hooma-ui-readable-min)",
  );
  assertLightRole(
    css,
    ".athletes-calendar__grid button.is-today > :first-child",
    "color",
    "var(--hooma-palette-info)",
  );
  assert.ok(contrastRatio("#286442", "#ffffff") >= 4.5);
  assert.ok(contrastRatio("#676d69", "#ffffff") >= 3);
});

test("Athletes member rows follow the palette while lineup artwork keeps its light foreground", async () => {
  const athletes = await featureCss("athletes/active-athletes.css");
  const lineup = await featureCss("teams/TeamLineupPitch.css");
  assertLightRole(athletes, ".active-athlete-row", "background", "var(--hooma-palette-raised)");
  assertLightRole(athletes, ".active-athlete-row", "color", "var(--hooma-palette-text)");
  assertLightRole(lineup, ".team-lineup-nameplate small", "color", "var(--hooma-on-artwork)");
});

test("Whistle uses the shared palette on its board, room and actions", async () => {
  const css = await featureCss("whistle/whistle.css");
  assert.doesNotMatch(css, /\[data-(?:theme|appearance)|--hooma-paper-/);
  for (const [selector, prop, value] of [
    [".panel.hooma-whistle-board", "background", "var(--hooma-palette-surface)"],
    [".panel.hooma-whistle-board", "color", "var(--hooma-palette-text)"],
    [".whistle-action.whistle-action", "background", "transparent"],
    [".whistle-action.whistle-action", "color", "var(--hooma-palette-text)"],
    [".whistle-action__label", "color", "inherit"],
    [".whistle-message__body", "color", "var(--hooma-palette-text)"],
    [".whistle-room-state", "color", "var(--hooma-palette-muted)"],
    [".whistle-quota strong", "color", "var(--hooma-palette-accent)"],
    [".whistle-message__avatar", "background", "var(--hooma-palette-raised)"],
    [".whistle-message__avatar", "color", "var(--hooma-palette-text)"],
  ]) {
    assertLightRole(css, selector, prop, value);
  }
  assert.ok(contrastRatio("#192330", "#f5f6f8") >= 4.5);
});

test("Community artwork keeps stable foregrounds while visibility controls read the palette", async () => {
  const membership = await readFile(
    new URL("../apps/web/src/hooma-membership.css", import.meta.url),
    "utf8",
  );
  const media = await featureCss("communities/community-media.css");
  const communities = await featureCss("communities/communities.css");
  assertLightRole(membership, ".hooma-member-avatar", "color", "var(--hooma-on-artwork)");
  assertLightRole(media, ".hooma-card-logo", "color", "var(--hooma-on-artwork)");
  assertLightRole(communities, ".hooma-hq-logo", "color", "var(--hooma-on-artwork)");
  assertLightRole(communities, ".hooma-visibility-indicator", "color", "var(--hooma-palette-text)");
  assert.ok(contrastRatio("#f7f7f7", "#0a0b0b") >= 4.5);
  assert.ok(contrastRatio("#f7f7f7", "#070808") >= 4.5);
});

test("HOOMA Now cards use the same readable roles in each theme", async () => {
  const css = await featureCss("discovery/hooma-now.css");
  for (const [selector, prop, role] of [
    [".hooma-now-card", "--now-accent", "--hooma-palette-accent"],
    ['.hooma-now-card[data-tone="green"]', "--now-accent", "--app-positive"],
    ['.hooma-now-card[data-tone="orange"]', "--now-accent", "--app-warning"],
  ]) {
    assertLightRole(css, selector, prop, `var(${role})`);
  }
  for (const ink of ["#c62828", "#008047", "#286442", "#c2410c", "#505b66", "#192330"]) {
    assert.ok(contrastRatio(ink, "#f5f6f8") >= 4.5, `${ink} on Light raised surface`);
  }
});

test("Light converted cards override Dark-only body copy", async () => {
  const light = await lightSources;

  for (const selector of [".request-card__body > span", ".request-detail p"]) {
    assert.ok(light.includes(selector), `missing Light descendant owner: ${selector}`);
  }

  assert.match(light, /\.request-card__body > span[\s\S]*color:\s*#192330/);
  assert.match(light, /\.request-detail p[\s\S]*color:\s*#192330/);
  assertLightRole(
    await featureCss("discovery/hooma-now.css"),
    ".hooma-now-card__title",
    "color",
    "var(--hooma-palette-text)",
  );
  const membership = await readFile(
    new URL("../apps/web/src/hooma-membership.css", import.meta.url),
    "utf8",
  );
  assertLightRole(
    membership,
    ".hooma-member-identity strong",
    "color",
    "var(--hooma-palette-text)",
  );
  assertLightRole(
    await featureCss("events/play.css"),
    ".pickup-match-card-top strong",
    "color",
    "var(--hooma-palette-text)",
  );
  assertLightRole(
    await featureCss("teams/team-offers.css"),
    ".team-offer-request__message",
    "color",
    "var(--hooma-palette-text)",
  );
});

test("Light action labels use accessible HOOMA green pairings", async () => {
  const light = await lightSources;

  assert.doesNotMatch(light, /\.hooma-form__submit/);
  const forms = await readFile(
    new URL("../packages/frontend/src/places/PlaceForm.tsx", import.meta.url),
    "utf8",
  );
  assert.match(forms, /hooma-outline-control hooma-action hooma-outline-control--primary/);
  const profileEditor = await readFile(
    new URL("../apps/web/src/profile/ProfileEditor.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    profileEditor,
    /className="hooma-outline-control hooma-outline-control--primary"\s+type="submit"/,
  );
  assertLightRole(light, ".hooma-outline-control--primary", "--hooma-action-ink", "#ffffff");
  assertLightRole(light, ".hooma-outline-control--primary", "background", "#008047");
  assert.ok(contrastRatio("#ffffff", "#008047") >= 4.5);
  assert.ok(contrastRatio("#ffffff", "#2f6f3e") >= 4.5);
  assert.ok(contrastRatio("#245c33", "#ffffff") >= 4.5);
});

test("Light converted secondary panels do not retain pale Dark-only foregrounds", async () => {
  const light = await lightSources;

  const tools = await featureCss("events/play-event-tools.css");
  assertLightRole(tools, ".play-match-action", "color", "var(--hooma-palette-text)");
  assertLightRole(tools, ".play-match-action small", "color", "var(--hooma-palette-muted)");
  assertLightRole(tools, ".play-match-action .play-icon", "color", "var(--hooma-palette-accent)");
  // The context lock was retired; the general form uses shared palette roles.
  assert.doesNotMatch(light, /\.request-create-context/);
  const requests = await featureCss("requests/requests.css");
  assert.doesNotMatch(requests, /\.request-create-context/);
  assert.match(
    requests,
    /\.request-create-root-switch button\s*\{[^}]*color:\s*var\(--hooma-palette-text\)/,
  );
  assert.match(light, /\.place-owner-tools button\s*\{[^}]*color:\s*#c62828/);
});

test("Light Pitch toolbar uses strong foreground colors", async () => {
  const light = await lightSources;

  assert.match(light, /\.pitch-back-link[\s\S]*color:\s*#245c33/);
  assert.match(light, /\.pitch-owner-link[\s\S]*color:\s*#245c33/);
});

test("Dark appearance remains owned by the unchanged root palette", async () => {
  const css = await readFile(themeCss, "utf8");
  const root = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";

  assert.match(root, /--app-bg:\s*#070808/);
  assert.match(root, /--app-bg-raised:\s*#121212/);
  assert.match(root, /--app-surface:\s*#121212/);
  assert.match(root, /--app-text:\s*#f4f1ea/);
  assert.match(root, /--app-gold:\s*#e8c36a/);
  assert.match(root, /--app-positive:\s*#a3e635/);
  assert.doesNotMatch(css, /:root\[data-appearance="dark"\]\s*\{/);
});

test("shared palettes load once without a feature-wide Light overlay", async () => {
  const source = await readFile(mainSource, "utf8");
  assert.doesNotMatch(source, /light-mode\.css/);
  assert.ok(
    source.indexOf('import "@hooma/ui/palettes.css"') > source.indexOf('import "./theme.css"'),
  );
  assert.ok(
    source.indexOf('import "@hooma/ui/controls.css"') >
      source.indexOf('import "@hooma/ui/palettes.css"'),
  );
});

test("legacy global CSS does not own the application color scheme", async () => {
  const css = await readFile(legacyCss, "utf8");
  const root = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";

  assert.doesNotMatch(root, /\bcolor\s*:/);
  assert.doesNotMatch(root, /\bbackground\s*:/);
  assert.doesNotMatch(css, /--shell-inline|foundation-shell--inline-/);
  assert.match(css, /\.panel\s*\{[\s\S]*border:\s*1px solid var\(--app-line-strong\)/);
  assert.match(css, /\.panel\s*\{[\s\S]*background:\s*var\(--app-surface\)/);
  assert.doesNotMatch(css, /padding:\s*48px 24px/);
  const baseShell = css.match(/(?:^|\})\s*\.foundation-shell\s*\{([^{}]*)\}/)?.[1] ?? "";
  assert.match(baseShell, /padding:\s*0 0 48px/);
  assert.doesNotMatch(baseShell, /--shell-inline/);
});

test("account styles still map to app semantics instead of declaring another palette", async () => {
  const css = await readFile(accountCss, "utf8");

  assert.match(css, /--hooma-text:\s*var\(--app-text\)/);
  assert.match(css, /--hooma-muted:\s*var\(--app-text-secondary\)/);
  assert.match(css, /--hooma-border:\s*var\(--app-line-strong\)/);
  assert.doesNotMatch(css, /:root\[data-theme="light"\]\s*\{[\s\S]*--hooma-bg/);
  assert.doesNotMatch(css, /:root\[data-theme="light"\]\s+\.panel/);
});

test("account chrome keeps its safe-area geometry while Light Mode changes only color", async () => {
  const css = await readFile(accountCss, "utf8");
  const topbar = css.match(/\.hooma-topbar\s*\{([^{}]*)\}/)?.[1] ?? "";

  assert.match(topbar, /background:\s*var\(--hooma-palette-surface\)/);
  assert.doesNotMatch(topbar, /--shell-inline|margin-inline/);
  assert.match(css, /--hooma-topbar-pad:\s*max\(8px, env\(safe-area-inset-top, 0px\)\)/);
  assert.match(topbar, /padding-top:\s*var\(--hooma-topbar-pad\)/);
  assert.match(topbar, /padding-bottom:\s*10px/);
  assert.match(topbar, /--hooma-ui-page-inline/);
  assert.doesNotMatch(topbar, /--hooma-ui-lane-/);
  assert.match(
    css,
    /\.hooma-profile-trigger\s*\{[\s\S]*background:\s*var\(--hooma-palette-surface\)/,
  );
  assert.match(css, /\.hooma-account-menu\s*\{[\s\S]*color:\s*var\(--hooma-palette-text\)/);
});

test("Shell chrome uses palette surfaces and unmigrated domains retain their Light coverage", async () => {
  const [account, light] = await Promise.all([readFile(accountCss, "utf8"), lightSources]);

  assertLightRole(account, ".hooma-topbar", "background", "var(--hooma-palette-surface)");
  const nav = await readFile(
    new URL("../packages/ui/src/navigation/bottom-nav.css", import.meta.url),
    "utf8",
  );
  assertLightRole(nav, ".hooma-bottom-nav", "background", "var(--hooma-palette-surface)");

  for (const selector of [
    ".watch-page",
    ".pitch-page",
    ".place-page",
    ".requests-page",
    ".gear-up-page",
    ".profile-page",
    ".admin-control-room",
  ]) {
    assert.ok(light.includes(selector), `missing complete Light Mode owner: ${selector}`);
  }
});

test("Play and HOOMA controls use the palette in all themes", async () => {
  const play = await featureCss("events/play.css");
  assertLightRole(play, ".play-view-tab.is-active", "color", "var(--hooma-palette-text)");
  assert.match(
    play,
    /\.play-view-tab\.is-active\s*\{[^}]*text-decoration:\s*underline 2px var\(--hooma-palette-accent\)/,
  );
  const controls = await readFile(
    new URL("../packages/ui/src/appearance/controls.css", import.meta.url),
    "utf8",
  );
  assert.match(controls, /\.hooma-outline-control \{[^}]*background:\s*transparent/);
  assert.match(controls, /\.hooma-outline-control\[aria-selected="true"\]/);
  assertLightRole(play, ".pickup-match-card-meta__going", "color", "var(--hooma-palette-muted)");
  const match = await featureCss("events/play-event.css");
  assertLightRole(match, ".play-match-venue > .play-icon", "color", "var(--app-gold)");
  const community = await featureCss("communities/hooma-page-semantic.css");
  assertLightRole(community, ".hooma-page .panel", "background", "var(--hooma-palette-surface)");
  assertLightRole(
    community,
    ".hooma-page .hooma-discovery-card",
    "background",
    "var(--hooma-palette-raised)",
  );
  assertLightRole(
    community,
    ".hooma-page .hooma-domain-card",
    "background",
    "var(--hooma-palette-raised)",
  );
});

test("Hire adopts the Rev47 touch controls without changing legacy palette defaults", async () => {
  const [hire, forms, controls] = await Promise.all([
    featureCss("officiating/RefereeHireDesk.tsx"),
    featureCss("forms/hooma-form.css"),
    readFile(new URL("../packages/ui/src/appearance/controls.css", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(hire, /className="(?:hooma-field|hooma-outline-control)\b/);
  assert.match(hire, /className="hooma-touch-field"/);
  assert.match(hire, /type="submit"\s+className="hooma-touch-action hooma-touch-action--primary"/);
  assert.match(hire, /type="button"\s+className="hooma-touch-action"\s+onClick=\{close\}/);
  assertLightRole(
    forms,
    ".hooma-touch-field > :is(input, select, textarea)",
    "background",
    "var(--hooma-palette-surface)",
  );
  assertLightRole(
    forms,
    ".hooma-touch-field > :is(input, select, textarea)",
    "min-block-size",
    "48px",
  );
  assertLightRole(controls, ".hooma-touch-action", "border", "0");
  assertLightRole(controls, ".hooma-touch-action", "min-block-size", "48px");
  assertLightRole(
    controls,
    ".hooma-touch-action--metallic::before",
    "border",
    "1px solid var(--hooma-palette-metallic-action)",
  );
  assertLightRole(
    controls,
    ".hooma-outline-control",
    "border",
    "1px solid var(--hooma-action-border, var(--hooma-palette-outline))",
  );
});

test("the one Passport page follows the theme and leaves no old public card behind", async () => {
  const [profile, light] = await Promise.all([readFile(profileCss, "utf8"), lightSources]);

  assert.doesNotMatch(profile, /\.(public-profile-|hooma-passport-|profile-field-stage)/);
  assert.match(profile, /:root\[data-theme="light"\] \.profile-home-identity__member\s*\{/);
  assert.match(light, /\.profile-page/);
});

test("Light shared section titles retain HOOMA gold", async () => {
  const [theme, light] = await Promise.all([readFile(themeCss, "utf8"), lightSources]);

  assert.match(theme, /\.eyebrow\s*\{[^}]*color:\s*var\(--app-gold\)/);
  assert.match(theme, /:root\[data-theme="light"\][\s\S]*--app-gold:\s*#8a6500/);
  assert.doesNotMatch(light, /:root\[data-theme="light"\] \.eyebrow\s*\{/);
});

test("Light owns application surfaces while media artwork stays domain-owned", async () => {
  const root = new URL("../", import.meta.url);
  const light = await lightSources;
  const protectedMediaSurfaces = new Set([
    "hooma-membership.css: .hooma-member-avatar",
    "athletes-photo-board.css: .athletes-photo-board__delete",
    "athletes-photo-board.css: .athletes-photo-board__delete-confirm",
    "athletes-photo-board.css: .athletes-photo-board__delete-error",
    "athletes-photo-board.css: .athletes-photo-board__photo-error, .athletes-photo-board__photo-loading",
    "communities.css: .hooma-card-media",
    "communities.css: .hooma-hq-logo, .hooma-preview-logo",
    "community-media.css: .hooma-card-logo",
    "formation-pitch.css: .formation-pitch--artwork",
    "formation-pitch.css: .formation-pitch--stadium",
    "formation-pitch.css: .formation-pitch--stadium::before",
    "formation-pitch.css: .formation-pitch--stadium::after",
    "formation-pitch.css: .formation-pitch__surface",
    "formation-pitch.css: .formation-slot__marker--game",
    "formation-pitch.css: .formation-slot__position",
    "formation-pitch.css: .formation-slot__name",
    "formation-pitch.css: .formation-bench-player__portrait",
    "play-player-listing.css: .play-player-card",
    "play-player-listing.css: .play-player-card__portrait",
    "play-player-listing.css: .play-looking-badge",
    "play-player-listing.css: .play-player-card__action",
    "play-player-listing.css: .play-player-editor",
    "play-player-listing.css: .play-player-editor__action",
    "play-player-listing.css: .play-intent",
    'play-player-listing.css: .play-intent[data-active="true"]',
    "play-player-listing.css: .play-intent__button",
    "play-player-listing.css: .play-player-card__action:not(:disabled):hover",
    "user-card.css: .user-card__panel",
    "user-card.css: .user-card__panel::before",
    "user-card.css: .user-card__portrait",
    "user-card.css: .user-card__avatar",
    "user-card.css: .user-card__close",
    "user-card.css: .user-card__scoreboard",
    "user-card.css: .user-card__crest",
    "user-card.css: .user-card__whistle",
    "user-card.css: .user-card__primary",
    "user-card.css: .user-card__actions > .profile-whistle--sheet",
    "user-card.css: .user-card__actions .profile-whistle__heading button",
    "play.css: .pickup-match-card-pro__pitch-mark",
    "watch-event-detail.css: .watch-event-detail__venue-image",
    "watch-event-detail.css: .watch-event-detail__venue-placeholder",
    // The Athletes list and its tabs share the Passport's fixed near black and red.
    "athletes-hub-nav.css: .athletes-view-tabs",
    "directory.css: .athlete-directory",
    "directory.css: .athlete-directory__search, .athlete-directory__choices > select",
    "directory.css: .athlete-directory__choices > button",
    'directory.css: .athlete-directory__choices > button[aria-pressed="true"]',
    "directory.css: .athlete-row",
    "directory.css: .athlete-row__photo",
    "directory.css: .athlete-row__open",
    // The owner's age screen keeps the night and gold of its artwork in every theme.
    "arena-age-gate.css: .arena-age-gate",
    // DUEL is a white mark carved into dark metal in every theme.
    "gladiator-card.css: .gladiator-card__duel",
    // A live challenge keeps the approved pink and blue sides, and a dark video, in every theme.
    // The third of the approved Gladiator card's four colour bars is cyan, not a dark surface.
    "gladiator-full-card.css: .gcard__bars > i:nth-child(3)",
    // The lit green "Open to Whistle" dot is the same in both themes, not a surface.
    "gladiator-full-card.css: .gcard__pill > i",
    "live-event.css: .live-player",
    "live-event.css: .live-locked",
    'live-event.css: .live-support__one[data-role="CHALLENGED"]',
    "passport.css: .passport",
    "passport.css: .passport__notice",
    "passport.css: .passport__photo",
    "passport.css: .passport__photo::after",
    "passport.css: .passport__photo-actions > button",
    "passport-parts.css: .passport__card",
    "passport-parts.css: .passport__cover",
    "passport-parts.css: .passport__cover > i",
    "passport-foot.css: .passport__foot",
    // The Athlete Passport is near black and red in both themes, with the windows it opens.
    "passport-parts.css: .passport__tabs",
    "passport-parts.css: .passport__facts > div",
    "passport-parts.css: .passport__card > :is(h2, .passport__edit)",
    "passport-parts.css: .passport__quote",
    "passport.css: .passport .passport__open",
    "page-banner.css: .page-banner__frame",
    "page-banner.css: .page-banner__controls",
    // The approved "Plan a Trip With Me" pill is dark in both themes.
    "passport-driver-card.css: .passport-trip",
    // The Driver Card is a printed card: its number plate keeps the blue strip in both themes.
    "driver-licence.css: .driver-licence__plate svg",
    "pitch-detail-bookings.css: .pitch-booking-card__hero",
    "pitch-detail-bookings.css: .pitch-booking-card__crest::before",
    "pitch-detail-bookings.css: .pitch-booking-card__identity p",
    "pitch-correction-ui.css: .pitch-public-day-slot--available",
    "pitch-search-discovery.css: .pitch-ticket__stub",
    "pitch-search-discovery.css: .pitch-ticket__stub img",
    "pitch-search-discovery.css: .pitch-ticket__photo",
    "pitch-search-discovery.css: .pitch-ticket__photo > img",
    "pitch-search-discovery.css: .pitch-ticket__resource-strip img",
    "place-gallery.css: .place-gallery__arrow",
    "places.css: .place-venue-badge",
    "TeamLineupPitch.css: .team-lineup-field",
    "TeamLineupPitch.css: .team-lineup-field::after",
    "TeamLineupPitch.css: .team-lineup-avatar",
    "TeamLineupPitch.css: .team-lineup-nameplate",
    "TeamLineupPitch.css: .team-lineup-empty",
    "TeamLineupPitch.css: .team-lineup-empty-mark",
    "team-media.css: .team-media-banner",
    "team-media.css: .team-media-banner__overlay",
    "teams.css: .team-profile-hero",
    "teams.css: .team-profile-hero .team-media-banner.is-fallback",
    "teams.css: .team-profile-hero .team-media-banner__overlay",
    "teams.css: .team-profile-hero .team-profile-action",
    "team-media.css: .team-media-badge",
    "teams.css: .team-discovery-card-pro",
    "teams.css: .team-discovery-card-pro .team-media-banner.is-fallback",
    "teams.css: .team-discovery-card-pro .team-media-banner__overlay",
    "coach-control-room.css: .team-manage-header",
    "coach-control-room.css: .team-manage-header .team-media-banner.is-fallback",
    "coach-control-room.css: .team-manage-header .team-media-banner__overlay",
    "coach-control-room.css: .team-manage-header .team-manage-header__content select",
    "coach-control-room.css: .team-manage-header__profile",
    "teams.css: .team-discovery-visibility",
    "teams.css: .team-discovery-stack b",
    // A marker on the map tiles, which are light in every appearance.
    "osm-raster-map.css: .osm-track-mark--stop",
    "referee-board-card.css: .referee-board-card__hero",
    "team-match-card.css: .team-match-card",
    "team-match-card.css: .team-match-card__status",
    "team-match-card.css: .team-match-card__vs",
    "teams.css: .team-discovery-actions a, .team-offer-card__actions button",
    "team-match-card.css: .team-match-card__actions :is(a, button)",
    "teams.css: .team-offer-card",
    "watch.css: .watch-ticket__photo-panel",
    "watch.css: .watch-ticket__photo-panel img",
  ]);
  const files = (
    await Promise.all([
      cssFiles(new URL("apps/web/src/", root)),
      cssFiles(new URL("packages/frontend/src/", root)),
      cssFiles(new URL("packages/ui/src/", root)),
    ])
  ).flat();
  const darkBackground =
    /(?:background|background-color)\s*:[^;]*(?:#0[0-9a-f]{5}|#1[0-9a-f]{5}|rgba?\(\s*(?:[0-3]?\d)[,\s]+(?:[0-3]?\d)[,\s]+(?:[0-3]?\d))/i;
  const uncovered = [];
  const preservedMedia = [];

  for (const file of files) {
    const source = (await readFile(file, "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const [selector, body] = match.slice(1);
      if (!darkBackground.test(body)) continue;
      const filename = path.basename(file.pathname);
      const pitchOwner = filename.match(/^pitch-(?:detail-)?part-\d{2}-(pitch-[\w-]+)\.css$/)?.[1];
      const surface = `${pitchOwner ? `${pitchOwner}.css` : filename}: ${selector.trim().replace(/\s+/g, " ")}`;
      if (protectedMediaSurfaces.has(surface)) {
        preservedMedia.push(surface);
        continue;
      }
      const classes = [...selector.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((item) => item[1]);
      if (classes.length > 0 && !classes.some((className) => light.includes(`.${className}`))) {
        uncovered.push(surface);
      }
    }
  }

  assert.ok(files.length >= 56, `expected the complete CSS inventory, received ${files.length}`);
  assert.deepEqual(preservedMedia.sort(), [...protectedMediaSurfaces].sort());
  assert.deepEqual(uncovered, []);
  assert.doesNotMatch(light, /\.team-lineup-field\s*\{[^}]*background:\s*#(?:fff|ffffff)/i);
});
