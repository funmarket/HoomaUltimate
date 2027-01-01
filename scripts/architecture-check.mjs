import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const ignored = new Set(["node_modules", "dist", "coverage", ".git"]);
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".mjs"]);
const violations = [];
const legacyApplicationHttpImports = new Map(
  [
    "apps/api/src/modules/communities/application/community.service.ts",
    "apps/api/src/modules/identity/application/identity.service.ts",
    "apps/api/src/modules/pitch/application/approved-pitch.reader.ts",
    "apps/api/src/modules/pitch/application/pitch-moderation.service.ts",
    "apps/api/src/modules/pitch/application/pitch-owner.service.ts",
    "apps/api/src/modules/places/application/place.service.ts",
    "apps/api/src/modules/platform-admin/application/platform-admin.service.ts",
    "apps/api/src/modules/play/application/play.service.ts",
    "apps/api/src/modules/whistle/application/whistle.service.ts",
  ].map((file) => [file, new Set(["../../../http/errors/app-error.js"])]),
);
const hardenedApplicationImports = new Map(
  [
    ["teams/application/team.service.ts", ["../../communities/application/community.service.js"]],
    [
      "events/application/event.service.ts",
      [
        "../../communities/application/community.service.js",
        "../../places/application/place.service.js",
      ],
    ],
    ["pitch/application/pitch-owner.service.ts", ["../../places/application/place.repository.js"]],
    ["gear-up/application/gear-up.service.ts", ["../../places/application/place.repository.js"]],
    [
      "gear-up/application/gear-up-product.service.ts",
      ["../../places/application/place.repository.js"],
    ],
    [
      "gear-up/application/gear-up-product-media.service.ts",
      ["../../places/application/place.repository.js"],
    ],
    [
      "whistle/application/whistle.service.ts",
      [
        "../../communities/application/community.service.js",
        "../../events/application/event.service.js",
        "../../notifications/application/user-notification.service.js",
        "../../rides/trip/application/ride-location.service.js",
        "../../rides/trip/application/ride-mine.service.js",
        "../../rides/offers/application/ride-offer.service.js",
        "../../rides/trip/application/ride-meeting-point.service.js",
        "../../rides/matching/application/ride-participation.service.js",
        "../../rides/requests/application/ride-request.service.js",
        "../../rides/offers/application/ride-vehicle-photo.service.js",
      ],
    ],
  ].map(([file, specifiers]) => [`apps/api/src/modules/${file}`, new Set(specifiers)]),
);
// The Ride module's areas, each with the other areas it may import. The order is one-way, so none can form a cycle.
const rideAreaImports = new Map([
  ["shared", new Set()],
  ["offers", new Set(["shared"])],
  ["requests", new Set(["shared"])],
  ["matching", new Set(["shared", "offers", "requests"])],
  ["trip", new Set(["shared", "offers", "requests", "matching"])],
  ["drivers", new Set(["shared"])],
]);
// The one area that may write each Ride table; the others ask it through its own functions.
const rideTableOwners = new Map([
  ["rideOffer", "offers"],
  ["rideOfferWaypoint", "offers"],
  ["rideOfferVehiclePhoto", "offers"],
  ["rideOfferCommunityAudience", "offers"],
  ["rideOfferAthletesAudience", "offers"],
  ["rideRequest", "requests"],
  ["rideRequestCommunityAudience", "requests"],
  ["rideRequestAthletesAudience", "requests"],
  ["rideParticipation", "matching"],
  ["rideParticipationAttempt", "matching"],
  ["rideRequestDriverResponse", "matching"],
  ["rideMeetingPoint", "trip"],
  ["rideDriverProfile", "drivers"],
  ["rideDriverDisplayPhoto", "drivers"],
  ["rideDriverRegistrationPhoto", "drivers"],
  ["rideDriverReport", "drivers"],
]);
const rideTableWritePattern = /\.\s*(ride[A-Z]\w*)\s*\.\s*(?:create|update|upsert|delete)\w*\s*\(/g;
const importSpecifierPattern = /\bimport\b(?:[\s\S]*?\bfrom\s*)?["']([^"']+)["']/g;

const auditOwnerPaths = new Set([
  "apps/api/src/modules/audit/infrastructure/prisma-audit-writer.ts",
  "apps/api/src/modules/audit/infrastructure/prisma-audit-reader.ts",
]);
const auditPersistenceAccessPattern =
  /(?:\b[\w$]+|\))\s*\.\s*auditLog\s*\.\s*(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany|findMany|findFirst|findFirstOrThrow|findUnique|findUniqueOrThrow|count|aggregate|groupBy)\s*\(/g;

function maskNonCode(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => " ".repeat(match.length))
    .replace(/\/\/[^\r\n]*/g, (match) => " ".repeat(match.length))
    .replace(/(["'\x60])(?:\\[\s\S]|(?!\1)[\s\S])*\1/g, (match) => " ".repeat(match.length));
}

function findAuditPersistenceAccesses(source) {
  const masked = maskNonCode(source);
  return [...masked.matchAll(auditPersistenceAccessPattern)].map((match) => {
    const line = masked.slice(0, match.index).split("\n").length;
    const end = match.index + match[0].length;
    return {
      line,
      operation: match[1],
      source: source.slice(match.index, end).replace(/\s+/g, " ").trim(),
    };
  });
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(absolute)));
    else files.push(absolute);
  }
  return files;
}

function relative(file) {
  return path.relative(root, file).split(path.sep).join("/");
}
function forbid(file, source, pattern, reason) {
  if (pattern.test(source)) violations.push(`${relative(file)}: ${reason}`);
}
function getImportSpecifiers(source) {
  return [...source.matchAll(importSpecifierPattern)].map((match) => match[1]);
}
function isHttpTransportImport(specifier) {
  return /^(?:\.\.\/)+http\//.test(specifier) || specifier.includes("apps/api/src/http/");
}
function resolveRepositoryImport(file, specifier) {
  if (specifier.startsWith(".")) {
    return relative(path.resolve(path.dirname(file), specifier));
  }
  if (specifier.startsWith("apps/api/src/modules/")) return specifier;
  return null;
}
function isForeignInfrastructureImport(rel, file, specifier) {
  const source = rel.match(
    /^apps\/api\/src\/modules\/([^/]+)\/(?:[^/]+\/)?(?:application|domain)\//,
  );
  if (!source) return false;
  const resolved = resolveRepositoryImport(file, specifier);
  const target = resolved?.match(/^apps\/api\/src\/modules\/([^/]+)\/(?:[^/]+\/)?infrastructure\//);
  return Boolean(target && target[1] !== source[1]);
}

for (const file of await walk(root)) {
  const rel = relative(file);
  const isSource = sourceExtensions.has(path.extname(file));
  const isGeographicSurface =
    (rel.startsWith("apps/") ||
      rel.startsWith("packages/") ||
      rel === ".env.example" ||
      rel === "package.json" ||
      rel === "package-lock.json") &&
    (isSource || /(?:\.html|\.css|package(?:-lock)?\.json|\.env\.example)$/.test(rel));
  if (!isSource && !isGeographicSurface) continue;
  const source = await readFile(file, "utf8");
  if (isGeographicSurface) {
    forbid(
      file,
      source,
      /(?:@googlemaps\/|@react-google-maps\/|google-map-react|GOOGLE_MAPS|maps\.googleapis\.com|(?:places|routes)\.googleapis\.com|maps\.google\.[a-z.]+|google\.[a-z.]+\/maps\b|maps\.app\.goo\.gl|goo\.gl\/maps)/i,
      "Use the approved OpenStreetMap and driving stack for geographic functionality",
    );
  }
  if (!isSource) continue;

  // One Arena: the former gaming product was removed and must not return beside it.
  if (
    (/^(?:apps|packages)\/[^/]+\/src\//.test(rel) || rel.startsWith("apps/web/offline")) &&
    !rel.startsWith("packages/database/")
  ) {
    forbid(
      file,
      source,
      /["'`]\/gamers(?:[/?#"'`]|$)|modules\/gamers|contracts\/gamers|entries\/gamers|gamers(?:-home)?\.css/m,
      "The former Gamers product was replaced by Arena; add it to packages/frontend/src/arena",
    );
  }

  // One GPS authority: raw device-position APIs (browser or Telegram) live only in the shared adapters.
  if (
    (rel.startsWith("apps/") || rel.startsWith("packages/")) &&
    !rel.startsWith("packages/frontend/src/maps/device/")
  ) {
    forbid(
      file,
      source,
      /\b(?:navigator\s*\.\s*geolocation|getCurrentPosition|watchPosition|LocationManager)\b/,
      "Acquire device position only through the shared device-location session (maps/device adapters)",
    );
  }

  if (
    (rel.startsWith("apps/api/src/") || rel.startsWith("scripts/")) &&
    !auditOwnerPaths.has(rel)
  ) {
    for (const access of findAuditPersistenceAccesses(source)) {
      violations.push(
        `${rel}:${access.line}: foreign direct Audit persistence access "${access.source}"; use the application AuditWriter/AuditReader seam`,
      );
    }
  }

  const forbiddenApplicationImports = hardenedApplicationImports.get(rel);
  if (forbiddenApplicationImports) {
    for (const specifier of getImportSpecifiers(source)) {
      if (forbiddenApplicationImports.has(specifier)) {
        violations.push(
          `${rel}: must use its narrow application capability instead of ${specifier}`,
        );
      }
    }
  }
  if (rel === "apps/api/src/modules/gear-up/infrastructure/prisma-gear-up.repository.ts") {
    forbid(
      file,
      source,
      /\btx\s*\.\s*place\s*\.\s*(?:create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/,
      "Gear Up must delegate canonical Place writes to the Places-owned persistence boundary",
    );
  }

  if (rel.startsWith("apps/web/") || rel.startsWith("apps/telegram/")) {
    forbid(
      file,
      source,
      /@hooma\/database|@prisma\/client/,
      "frontend must not import database code",
    );
  }

  if (rel.startsWith("apps/telegram/src/")) {
    violations.push(
      `${rel}: Telegram is the /telegram entry of the universal HOOMA frontend; do not create a second Telegram product source tree`,
    );
  }

  if (/^apps\/web\/src\/(teams|events)\//.test(rel)) {
    violations.push(
      `${rel}: canonical Teams and Events/Play frontends belong in @hooma/frontend, not the app shell`,
    );
  }

  if (rel.startsWith("apps/web/src/")) {
    forbid(
      file,
      source,
      /from\s*["']@hooma\/(?:frontend|ui)["']/,
      "web application modules must use scoped package entries instead of eager product barrels",
    );
    forbid(
      file,
      source,
      /["'`]\/api\/(?:public\/v1|v1)\//,
      "product API calls must use the single @hooma/frontend API client",
    );
  }

  if (/^apps\/api\/src\/modules\/[^/]+\/(?:[^/]+\/)?domain\//.test(rel)) {
    forbid(
      file,
      source,
      /express|@hooma\/database|@prisma\/client/,
      "domain layer must be transport and persistence independent",
    );
  }
  if (/^apps\/api\/src\/modules\/[^/]+\/(?:[^/]+\/)?application\//.test(rel)) {
    forbid(file, source, /from ["']express["']/, "application layer must not depend on Express");
  }
  if (/^apps\/api\/src\/modules\/[^/]+\/(?:[^/]+\/)?(application|domain)\//.test(rel)) {
    const importSpecifiers = getImportSpecifiers(source);
    const allowedLegacyImports = legacyApplicationHttpImports.get(rel);
    const forbiddenHttpImports = importSpecifiers.filter(
      (specifier) => isHttpTransportImport(specifier) && !allowedLegacyImports?.has(specifier),
    );
    if (forbiddenHttpImports.length > 0) {
      violations.push(`${rel}: application/domain layer must not import API HTTP transport`);
    }
    const forbiddenInfrastructureImports = importSpecifiers.filter((specifier) =>
      isForeignInfrastructureImport(rel, file, specifier),
    );
    if (forbiddenInfrastructureImports.length > 0) {
      violations.push(
        `${rel}: application/domain layer must not import another domain's infrastructure`,
      );
    }
  }
  if (/^apps\/api\/src\/modules\/[^/]+\/(?:[^/]+\/)?http\//.test(rel)) {
    forbid(
      file,
      source,
      /@hooma\/database|@prisma\/client/,
      "HTTP layer must not access persistence directly",
    );
  }

  const rideArea = rel.match(/^apps\/api\/src\/modules\/rides\/([^/]+)\/[^/]+\//)?.[1];
  if (rideArea) {
    const allowed = rideAreaImports.get(rideArea);
    if (!allowed) violations.push(`${rel}: "${rideArea}" is not an area of the Ride module`);
    for (const specifier of getImportSpecifiers(source)) {
      const target = resolveRepositoryImport(file, specifier)?.match(
        /^apps\/api\/src\/modules\/rides\/(.+)$/,
      )?.[1];
      if (!target) continue;
      const targetArea = target.includes("/") ? target.split("/")[0] : null;
      if (targetArea === rideArea || (targetArea && allowed?.has(targetArea))) continue;
      violations.push(`${rel}: Ride ${rideArea} must not import ${target}`);
    }
    for (const [, table] of maskNonCode(source).matchAll(rideTableWritePattern)) {
      const owner = rideTableOwners.get(table);
      if (owner !== rideArea) {
        violations.push(
          `${rel}: ${table} is written only by Ride ${owner ?? "(no owner listed)"}, not ${rideArea}`,
        );
      }
    }
  }

  if (rel.startsWith("apps/api/src/modules/places/")) {
    forbid(file, source, /modules\/pitch|\.\.\/\.\.\/pitch\//, "Places must not depend on Pitch");
    forbid(
      file,
      source,
      /modules\/platform-admin|\.\.\/\.\.\/platform-admin\//,
      "Places must not depend on Platform Admin application code",
    );
    forbid(file, source, /@hooma\/contracts\/pitch/, "Places must not depend on Pitch contracts");
    forbid(
      file,
      source,
      /@hooma\/contracts\/platform-admin/,
      "Places must not depend directly on Platform Admin contracts",
    );
  }

  if (rel.startsWith("apps/api/src/modules/pitch/")) {
    forbid(
      file,
      source,
      /modules\/platform-admin|\.\.\/\.\.\/platform-admin\//,
      "Pitch must not depend on Platform Admin application code",
    );
    forbid(
      file,
      source,
      /places\/infrastructure\//,
      "Pitch must use the explicit Places boundary, not Places infrastructure",
    );
  }

  if (/^apps\/api\/src\/modules\/(places|pitch)\//.test(rel)) {
    forbid(
      file,
      source,
      /@hooma\/contracts\/platform-management/,
      "Places and Pitch must not depend on the legacy shared platform-management contract",
    );
  }

  if (rel.startsWith("packages/frontend/src/")) {
    forbid(
      file,
      source,
      /@hooma\/contracts\/platform-management|places\/platform-management-api/,
      "frontend must not depend on the removed platform-management contract or client",
    );
  }

  if (rel.startsWith("packages/frontend/src/pitch/")) {
    forbid(
      file,
      source,
      /places\/platform-management-api|@hooma\/contracts\/platform-management/,
      "Pitch frontend must use Pitch-owned contracts and API client",
    );
  }

  if (rel.startsWith("packages/frontend/src/places/")) {
    forbid(
      file,
      source,
      /@hooma\/contracts\/platform-management/,
      "Places frontend must use Place/Pitch domain contracts instead of platform-management",
    );
  }

  if (rel.startsWith("apps/worker/") && /apps\/api\/src\/.*\/http\//.test(source)) {
    violations.push(`${rel}: worker must not import API HTTP controllers/routes`);
  }

  if (rel.startsWith("packages/ui/src/")) {
    forbid(
      file,
      source,
      /@hooma\/(?:frontend|database|contracts)|@prisma\/client/,
      "UI package must stay domain-neutral presentation; the application shell composes domain data",
    );
    forbid(
      file,
      source,
      /from\s+["'][^"']*apps\/(?:api|web|worker)\//,
      "UI package must not import application source",
    );
  }
}

// Verify the production graph as shipped. Source import checks cannot see transitive exports or
// CSS pulled through barrels, so CI runs this checker after the Vite production build.
const webDist = path.join(root, "apps/web/dist");
const manifestPath = path.join(webDist, ".vite/manifest.json");
try {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const entry =
    manifest["index.html"] ??
    manifest["src/main.tsx"] ??
    Object.values(manifest).find(
      (item) => item.isEntry && /(?:index\.html|src\/main\.tsx)$/.test(item.src ?? ""),
    );
  if (!entry) {
    violations.push(
      "apps/web/dist/.vite/manifest.json: production manifest has no src/main.tsx entry",
    );
  } else {
    const staticAssets = new Set();
    const cssAssets = new Set(entry.css ?? []);
    const manifestByFile = new Map(Object.values(manifest).map((item) => [item.file, item]));
    const visit = async (asset) => {
      if (!asset || staticAssets.has(asset)) return;
      staticAssets.add(asset);
      const item = manifestByFile.get(asset);
      for (const css of item?.css ?? []) cssAssets.add(css);
      if (!asset.endsWith(".js")) return;
      let emitted;
      try {
        emitted = await readFile(path.join(webDist, asset), "utf8");
      } catch {
        return;
      }
      const importedFiles = [...emitted.matchAll(/\bfrom\s*["']([^"']+\.js)["']/g)].map((match) =>
        path.posix.normalize(path.posix.join(path.posix.dirname(asset), match[1])),
      );
      for (const imported of importedFiles) await visit(imported);
    };
    await visit(entry.file);

    const sourceNames = [];
    for (const asset of staticAssets) {
      if (!asset.endsWith(".js")) continue;
      try {
        const sourceMap = JSON.parse(await readFile(path.join(webDist, `${asset}.map`), "utf8"));
        sourceNames.push(...(sourceMap.sources ?? []));
      } catch {
        violations.push(
          `apps/web/dist/${asset}: startup JavaScript source map is required for boundary attribution`,
        );
      }
    }
    const eagerProductPath =
      /(?:^|\/)packages\/frontend\/src\/(?:communities|teams|officiating|tournaments|rides|pitch|places|venues|gear-up|requests|donations|fundraising|events|arena|athletes|watch|whistle|platform-admin)\//;
    const eagerProducts = [
      ...new Set(sourceNames.filter((source) => eagerProductPath.test(source))),
    ];
    if (eagerProducts.length) {
      violations.push(
        `apps/web/dist startup JavaScript eagerly includes product modules: ${eagerProducts.slice(0, 12).join(", ")}`,
      );
    }

    const cssSources = [];
    const cssOutput = [];
    for (const asset of cssAssets) {
      try {
        const sourceMap = JSON.parse(await readFile(path.join(webDist, `${asset}.map`), "utf8"));
        cssSources.push(...(sourceMap.sources ?? []));
      } catch {
        // Vite does not emit CSS maps from build.sourcemap. The actual emitted startup stylesheet is
        // still checked below for product-owned selector fingerprints.
      }
      cssOutput.push(await readFile(path.join(webDist, asset), "utf8"));
    }
    const eagerProductCss = [
      ...new Set(cssSources.filter((source) => eagerProductPath.test(source))),
    ];
    if (eagerProductCss.length) {
      violations.push(
        `apps/web/dist startup CSS includes product styles: ${eagerProductCss.slice(0, 12).join(", ")}`,
      );
    }
    const startupCss = cssOutput.join("\n");
    const productCssFingerprints = [
      ".hooma-page,",
      ".teams-page,",
      ".tournaments-page{",
      ".ride-page{",
      ".pitch-page,",
      ".place-page,",
      ".requests-page{",
      ".gear-up-page{",
      ".play-page{",
      ".arena-page{",
      ".athletes-page{",
      ".venues-page{",
      ".watch-page{",
      ".panel.hooma-whistle-board{",
    ];
    const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const eagerCssFingerprints = productCssFingerprints.filter((selector) =>
      new RegExp(`(?:^|})${escapeRegex(selector)}`).test(startupCss),
    );
    if (eagerCssFingerprints.length) {
      violations.push(
        `apps/web/dist startup CSS contains product-owned rules: ${eagerCssFingerprints.join(", ")}`,
      );
    }

    const requiredDeferredEntries = [
      "communities",
      "teams",
      "tournaments",
      "rides",
      "pitch",
      "requests",
      "places",
      "athletes",
      "venues",
      "whistle",
      "gear-up",
      "events",
      "arena",
    ];
    // Follow Vite's manifest graph, including static import edges that the emitted
    // JavaScript scanner cannot see (for example side-effect-only imports).
    // The distinctly named product facade cannot collide with the seven venues
    // locale chunks or the shared contracts module.
    const startupManifestKeys = new Set();
    const manifestKeyByFile = new Map(
      Object.entries(manifest).map(([key, chunk]) => [chunk.file, key]),
    );
    const visitManifest = (key) => {
      if (!key || startupManifestKeys.has(key) || !manifest[key]) return;
      startupManifestKeys.add(key);
      for (const imported of manifest[key].imports ?? []) visitManifest(imported);
    };
    visitManifest(manifestKeyByFile.get(entry.file));
    const deferredRoots = [
      ...new Set([...startupManifestKeys].flatMap((key) => manifest[key].dynamicImports ?? [])),
    ];
    const venuesScreens = [
      "VenuesDirectoryPage",
      "VenueDetailPage",
      "VenueListingPage",
      "VenueBookingPage",
      "VenueOwnerPage",
    ];
    let venuesRoot;
    for (const source of deferredRoots) {
      if (
        !manifest[source] ||
        startupManifestKeys.has(source) ||
        staticAssets.has(manifest[source].file)
      )
        continue;
      // Vite can name its facade by source or by emitted chunk. Require a real
      // dynamic edge and verify the owning screens in the deferred static closure.
      const chunk = manifest[source];
      if (
        !source.endsWith("/entries/venues-classes.js") &&
        !source.endsWith("/entries/venues-classes.ts") &&
        !/(?:^|\/)venues-classes-[^/]+\.js$/.test(chunk.file)
      )
        continue;
      const pending = [source];
      const visited = new Set();
      const owners = new Set();
      while (pending.length) {
        const key = pending.pop();
        if (!key || visited.has(key) || startupManifestKeys.has(key)) continue;
        visited.add(key);
        const node = manifest[key];
        if (!node || staticAssets.has(node.file)) continue;
        pending.push(...(node.imports ?? []));
        if (!node.file.endsWith(".js")) continue;
        try {
          const map = JSON.parse(await readFile(path.join(webDist, node.file + ".map"), "utf8"));
          for (const name of venuesScreens) {
            if (
              (map.sources ?? []).some(
                (sourcePath) =>
                  sourcePath.endsWith("/venues/" + name + ".tsx") ||
                  sourcePath.endsWith("/venues/" + name + ".js"),
              )
            )
              owners.add(name);
          }
        } catch {
          // Missing source attribution cannot establish deferred ownership.
        }
      }
      if (venuesScreens.every((name) => owners.has(name))) {
        venuesRoot = source;
        break;
      }
    }
    if (!venuesRoot) {
      const relevant = Object.entries(manifest).filter(([key, chunk]) =>
        /venues-classes|\/entries\/venues/.test(key + " " + chunk.file),
      );
      console.error(
        "Venues deferred entry diagnostics:",
        JSON.stringify({
          entries: relevant.map(([key, chunk]) => ({
            key,
            file: chunk.file,
            dynamic: deferredRoots.includes(key),
            startup: startupManifestKeys.has(key),
            css: chunk.css ?? [],
          })),
        }),
      );
    }
    const deferredRoute = (world) =>
      world === "venues"
        ? venuesRoot
        : (entry.dynamicImports ?? []).find((source) => source.endsWith(`/entries/${world}.js`));
    for (const world of requiredDeferredEntries) {
      if (!deferredRoute(world)) {
        violations.push(
          `apps/web/dist/.vite/manifest.json: ${world} product entry is not a deferred production entry`,
        );
      }
    }

    // A deferred route must receive its styles on a cold visit, including styles in shared chunks.
    const requestFeedCss = [".request-search__icon", ".request-quick-rail", ".request-card__meta"];
    const requiredRouteCss = {
      communities: [".hooma-community-row", ".hooma-discovery-card", ".whistle-room-shell"],
      teams: [".team-discovery-grid", ".team-discovery-card-pro", ".whistle-room-shell"],
      athletes: [".whistle-room-shell"],
      venues: [".venues-page", ".athletes-view-tabs"],
      events: [".whistle-room-shell", ...requestFeedCss],
      requests: requestFeedCss,
      arena: [".whistle-room-shell"],
      rides: [".whistle-room-shell"],
      whistle: [".whistle-room-shell", ".whistle-action.whistle-action"],
    };
    const emittedCss = new Map();
    for (const [world, selectors] of Object.entries(requiredRouteCss)) {
      const route = deferredRoute(world);
      const pending = [route];
      const visited = new Set();
      const styles = new Set();
      for (const source of pending) {
        if (!source || visited.has(source)) continue;
        visited.add(source);
        const chunk = manifest[source];
        pending.push(...(chunk?.imports ?? []));
        for (const asset of chunk?.css ?? []) {
          if (!cssAssets.has(asset)) styles.add(asset);
        }
      }
      for (const asset of styles) {
        if (!emittedCss.has(asset)) {
          emittedCss.set(asset, await readFile(path.join(webDist, asset), "utf8"));
        }
      }
      for (const selector of selectors) {
        const rule = new RegExp(`${escapeRegex(selector)}(?![\\w-])`);
        if (![...styles].some((asset) => rule.test(emittedCss.get(asset)))) {
          violations.push(`apps/web/dist: ${world} is missing deferred CSS for ${selector}`);
        }
      }
    }
    for (const domain of ["communities", "teams", "athletes"]) {
      if (!(entry.dynamicImports ?? []).some((source) => source.endsWith(`/${domain}/api.js`))) {
        violations.push(
          `apps/web/dist/.vite/manifest.json: ${domain} API client is not isolated behind a deferred production import`,
        );
      }
    }
    if (
      !(entry.dynamicImports ?? []).some((source) => source.endsWith("/platform-admin-entry.js"))
    ) {
      violations.push(
        "apps/web/dist/.vite/manifest.json: Platform Admin client must be isolated behind a deferred production import",
      );
    }
  }
} catch {
  if (process.env.ARCHITECTURE_CHECK_SOURCE_ONLY !== "1") {
    violations.push(
      "apps/web/dist/.vite/manifest.json: build production assets before running architecture:check",
    );
  }
}

const canonicalRouterPath = path.join(root, "apps/web/src/app/router/HoomaRouter.tsx");
try {
  const canonicalRouter = await readFile(canonicalRouterPath, "utf8");
  if (!canonicalRouter.includes('path="/telegram"')) {
    violations.push(
      "apps/web/src/app/router/HoomaRouter.tsx: canonical route tree must expose the /telegram entry",
    );
  }
  if (canonicalRouter.includes('path="/pitch/new"')) {
    if (!canonicalRouter.includes('path="/pitch/new" element={<PitchAddPage />}')) {
      violations.push(
        "apps/web/src/app/router/HoomaRouter.tsx: Pitch Add must be registered as a Pitch-owned route",
      );
    }
    if (!canonicalRouter.includes('path="/places/new" element={<LegacyAddPlaceRoute />}')) {
      violations.push(
        "apps/web/src/app/router/HoomaRouter.tsx: legacy Place Add routing must preserve Spot Add and Pitch compatibility",
      );
    }

    const placesPagesPath = path.join(root, "packages/frontend/src/places/PlacesPages.tsx");
    const pitchAddPagePath = path.join(root, "packages/frontend/src/pitch/PitchAddPage.tsx");
    try {
      const placesPages = await readFile(placesPagesPath, "utf8");
      if (
        /pitchApi\.suggestPlace|PitchRentalCurrency|pitchHourlyRate|isPitchSuggestion|pitchRateToMinor/.test(
          placesPages,
        )
      ) {
        violations.push(
          "packages/frontend/src/places/PlacesPages.tsx: Pitch submission orchestration belongs to Pitch",
        );
      }
      const pitchAddPage = await readFile(pitchAddPagePath, "utf8");
      // The guided Pitch flow replaces the generic Place form, not the shared Place services.
      if (
        !pitchAddPage.includes("createPitchApi(transport)") ||
        !pitchAddPage.includes("pitchApi.suggestPlace(") ||
        !pitchAddPage.includes('from "../places/PlaceLocationFields"') ||
        !pitchAddPage.includes("<PlaceLocationFields") ||
        !pitchAddPage.includes('from "../events/PlayStepFlow"') ||
        !pitchAddPage.includes("<PlayStepFlow") ||
        !pitchAddPage.includes('from "../places/api"') ||
        !pitchAddPage.includes("createPlacesApi(transport)") ||
        !pitchAddPage.includes("placesApi.uploadImage(") ||
        !pitchAddPage.includes("placesApi.reorderImages(")
      ) {
        violations.push(
          "packages/frontend/src/pitch/PitchAddPage.tsx: Pitch Add must own submission and reuse the shared step flow, Place location fields and media API",
        );
      }
    } catch {
      violations.push(
        "packages/frontend/src/pitch/PitchAddPage.tsx: Pitch-owned Add page is missing",
      );
    }
  }
} catch {
  violations.push(
    "apps/web/src/app/router/HoomaRouter.tsx: canonical universal HOOMA router is missing",
  );
}

if (violations.length > 0) {
  console.error("Architecture check failed:\n" + violations.map((item) => `- ${item}`).join("\n"));
  process.exit(1);
}
console.log("Architecture check passed.");
