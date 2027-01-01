import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { JSDOM } from "jsdom";
import { createElement as h, useState } from "react";
import { PlayShareWithField } from "../packages/frontend/dist/events/PlayShareWithField.js";
import { MemoryRouter } from "react-router-dom";
import { HoomaFrontendProvider } from "../packages/frontend/dist/context.js";
import { HoomaIdentityScope } from "../packages/frontend/dist/identity-scope.js";
import {
  AthletesDetailPage,
  AthletesPage,
} from "../packages/frontend/dist/athletes/AthletesPages.js";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "FormData",
  "MutationObserver",
]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { render, fireEvent, waitFor, cleanup } = await import("@testing-library/react");
const originalFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});
const transport = { baseUrl: "https://api.example.test" };
function wrap(child, address = "/athletes") {
  return h(
    MemoryRouter,
    { initialEntries: [address] },
    h(HoomaFrontendProvider, { transport }, child),
  );
}
function community(id = "one", role = "FOUNDER") {
  return {
    id,
    slug: id,
    name: `Community ${id}`,
    sport: "RUNNING",
    description: "Run together",
    city: "Tunis",
    houma: null,
    logoUrl: "https://example.test/logo.png",
    bannerUrl: "https://example.test/banner.png",
    visibility: "PUBLIC",
    joinPolicy: "OPEN",
    status: "ACTIVE",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    memberCount: 2,
    viewerRole: role,
    viewerJoinRequestStatus: null,
  };
}
function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
function scenario(detail, overrides = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const { pathname: path, search } = new URL(url);
    const method = init.method ?? "GET";
    calls.push({ path, search, method, body: init.body });
    const override = overrides[`${method} ${path}${search}`] ?? overrides[`${method} ${path}`];
    if (override) return override(init);
    if (method !== "GET") return response({ ok: true, id: detail.id });
    if (path.endsWith("/members"))
      return response({
        items: [
          {
            userId: "runner",
            role: "MEMBER",
            joinedAt: detail.createdAt,
            lastSeenAt: null,
            presentation: { username: "runner", displayName: "Runner", photoUrl: null },
          },
        ],
        nextCursor: null,
      });
    if (path.endsWith("/join-requests"))
      return response({
        items: [
          {
            id: "request",
            athletesCommunityId: detail.id,
            userId: "applicant",
            status: "PENDING",
            requestedAt: detail.createdAt,
            resolvedAt: null,
            resolvedByUserId: null,
            requester: {
              presentation: { displayName: "Applicant", username: "applicant", photoUrl: null },
            },
          },
        ],
        nextCursor: null,
      });
    if (path.startsWith("/api/v1/events/shared-with/")) return response({ items: [] });
    if (path.startsWith("/api/v1/pitch/share-targets/") && search === "?view=board")
      return response({ items: [] });
    if (path.endsWith("/photos")) return response([]);
    if (path.endsWith("/calendar")) return response({ items: [], nextCursor: null });
    if (path.includes("/whistles/"))
      return response({
        items: [],
        remainingToday: 11,
        resetsAt: new Date(Date.now() + 86400000).toISOString(),
      });
    return response(detail);
  };
  return calls;
}

test("Founder can edit settings, change roles, remove members and archive through existing APIs", async () => {
  const detail = community();
  const calls = scenario(detail);
  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  await view.findByText("Make moderator");
  assert.ok(view.getByAltText("Community one logo"));
  assert.ok(view.getByAltText("Community one banner"));
  fireEvent.click(view.getByText("Make moderator"));
  await waitFor(() =>
    assert.ok(calls.some((call) => call.method === "PATCH" && call.path.endsWith("/runner/role"))),
  );
  await view.findByText("Remove member");
  fireEvent.click(view.getByText("Remove member"));
  await waitFor(() =>
    assert.ok(
      calls.some((call) => call.method === "DELETE" && call.path.endsWith("/members/runner")),
    ),
  );
  fireEvent.click(await view.findByText("Edit Squad"));
  fireEvent.change(view.getByLabelText("Squad name"), { target: { value: "Updated runners" } });
  fireEvent.click(view.getByText("Save changes"));
  await waitFor(() =>
    assert.ok(
      calls.some(
        (call) => call.method === "PATCH" && JSON.parse(call.body).name === "Updated runners",
      ),
    ),
  );
  fireEvent.click(await view.findByText("Archive Squad"));
  fireEvent.click(view.getByText("Confirm archive"));
  await waitFor(() =>
    assert.ok(
      calls.some((call) => call.method === "DELETE" && call.path === "/api/v1/athletes/one"),
    ),
  );
});

test("Pending applicant sees cancellation and no duplicate join action", async () => {
  const calls = scenario({
    ...community("one", null),
    joinPolicy: "APPROVAL_REQUIRED",
    viewerJoinRequestStatus: "PENDING",
  });
  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  await view.findByText("Join request pending");
  assert.equal(view.queryByText("Request to join"), null);
  fireEvent.click(view.getByText("Cancel request"));
  await waitFor(() =>
    assert.ok(
      calls.some((call) => call.method === "DELETE" && call.path.endsWith("/join-request")),
    ),
  );
  assert.equal(
    calls.some((call) => call.path.endsWith("/members")),
    false,
  );
});

test("Members have no management controls; managers see request load failures", async () => {
  scenario(community("one", "MEMBER"));
  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  await view.findByText("Active Athletes");
  assert.equal(view.queryByText("Edit Squad"), null);
  assert.equal(view.queryByText("Remove member"), null);
  view.unmount();
  scenario(community("two", "MODERATOR"), {
    "GET /api/v1/athletes/two/join-requests": () =>
      response({ error: { message: "Requests unavailable" } }, 503),
  });
  const manager = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "two" })));
  await manager.findByText("Requests unavailable");
  assert.equal(manager.queryByText("No pending join requests."), null);
  assert.equal(manager.queryByText("Make moderator"), null);
});

test("Failed approval is surfaced and can be retried", async () => {
  scenario(community(), {
    "POST /api/v1/athletes/one/join-requests/applicant/approve": () =>
      response({ error: { message: "Approval unavailable" } }, 503),
  });
  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  fireEvent.click(await view.findByText("Approve"));
  await view.findByText("Approval unavailable");
  assert.equal(view.getByText("Approve").disabled, false);
});

test("Membership-count-changing actions refresh detail without resetting member surfaces", async () => {
  const detail = community();
  let detailReads = 0;
  globalThis.fetch = async (url, init = {}) => {
    const parsed = new URL(url);
    const path = parsed.pathname;
    const method = init.method ?? "GET";
    if (method === "POST" && path.endsWith("/join-requests/applicant/approve")) {
      return response({ ok: true });
    }
    if (method !== "GET") return response({ ok: true });
    if (path.endsWith("/members")) {
      return response({
        items: [
          {
            userId: "runner",
            role: "MEMBER",
            joinedAt: detail.createdAt,
            lastSeenAt: null,
            presentation: { username: "runner", displayName: "Runner", photoUrl: null },
          },
        ],
        nextCursor: null,
      });
    }
    if (path.endsWith("/join-requests")) {
      return response({
        items: [
          {
            id: "request",
            athletesCommunityId: detail.id,
            userId: "applicant",
            status: "PENDING",
            requestedAt: detail.createdAt,
            resolvedAt: null,
            resolvedByUserId: null,
            requester: {
              presentation: { displayName: "Applicant", username: "applicant", photoUrl: null },
            },
          },
        ],
        nextCursor: null,
      });
    }
    if (path.endsWith("/photos")) return response([]);
    if (path.endsWith("/calendar")) return response({ items: [], nextCursor: null });
    if (path.includes("/whistles/")) {
      return response({
        items: [],
        remainingToday: 11,
        resetsAt: new Date(Date.now() + 86400000).toISOString(),
      });
    }
    detailReads += 1;
    return response({ ...detail, memberCount: detailReads > 1 ? 3 : 2 });
  };

  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  await view.findByText("2 athletes");
  fireEvent.click(await view.findByText("Approve"));
  await view.findByText("Join request approved.");
  await view.findByText("3 athletes");
});

test("Changing community ignores delayed detail from the previous community", async () => {
  let finish;
  scenario(community("two", null), {
    "GET /api/v1/athletes/one": () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  await waitFor(() => assert.ok(finish));
  view.rerender(wrap(h(AthletesDetailPage, { athletesCommunityId: "two" })));
  await view.findByText("Community two");
  finish(response(community("one")));
  await waitFor(() => assert.equal(view.queryByText("Community one"), null));
  assert.equal(view.queryByText("Edit Squad"), null);
});

test("Discovery consumes the cursor and appends older communities", async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    return response(
      url.includes("cursor=")
        ? { items: [community("older")], nextCursor: null }
        : { items: [community("newer")], nextCursor: "newer" },
    );
  };
  const view = render(
    wrap(h(AthletesPage, { onCreateCommunity: () => {} }), "/athletes?tab=communities"),
  );
  fireEvent.click(await view.findByText("Load more squads"));
  await view.findByText("Community older");
  assert.ok(view.getByText("Community newer"));
  assert.ok(urls.some((url) => url.includes("cursor=newer")));
});

test("Membership sections consume independent cursors without duplicate first-page fetches", async () => {
  const detail = community();
  const urls = [];
  globalThis.fetch = async (url, init = {}) => {
    urls.push(url);
    const parsed = new URL(url);
    const path = parsed.pathname;
    if ((init.method ?? "GET") !== "GET") return response({ ok: true });
    if (path.endsWith("/members")) {
      return response(
        parsed.searchParams.has("cursor")
          ? {
              items: [
                {
                  userId: "runner-2",
                  role: "MEMBER",
                  joinedAt: detail.createdAt,
                  lastSeenAt: null,
                  presentation: {
                    username: "runner_2",
                    displayName: "Runner Two",
                    photoUrl: null,
                  },
                },
              ],
              nextCursor: null,
            }
          : {
              items: [
                {
                  userId: "runner-1",
                  role: "MEMBER",
                  joinedAt: detail.createdAt,
                  lastSeenAt: null,
                  presentation: {
                    username: "runner_1",
                    displayName: "Runner One",
                    photoUrl: null,
                  },
                },
              ],
              nextCursor: "membership-1",
            },
      );
    }
    if (path.endsWith("/join-requests")) {
      return response(
        parsed.searchParams.has("cursor")
          ? { items: [], nextCursor: null }
          : {
              items: [
                {
                  id: "request-1",
                  athletesCommunityId: detail.id,
                  userId: "applicant",
                  status: "PENDING",
                  requestedAt: detail.createdAt,
                  resolvedAt: null,
                  resolvedByUserId: null,
                  requester: { presentation: null },
                },
              ],
              nextCursor: "request-1",
            },
      );
    }
    if (path.endsWith("/photos")) return response([]);
    if (path.endsWith("/calendar")) return response({ items: [], nextCursor: null });
    if (path.includes("/whistles/"))
      return response({
        items: [],
        remainingToday: 11,
        resetsAt: new Date(Date.now() + 86400000).toISOString(),
      });
    return response(detail);
  };

  const view = render(wrap(h(AthletesDetailPage, { athletesCommunityId: "one" })));
  await view.findByText("Load more athletes");
  await waitFor(() =>
    assert.equal(
      urls.filter((url) => {
        const parsed = new URL(url);
        return parsed.pathname.endsWith("/members") && !parsed.searchParams.has("cursor");
      }).length,
      1,
    ),
  );
  assert.equal(
    urls.filter((url) => {
      const parsed = new URL(url);
      return parsed.pathname.endsWith("/join-requests") && !parsed.searchParams.has("cursor");
    }).length,
    1,
  );
  fireEvent.click(view.getByText("Load more athletes"));
  await view.findByText("Runner Two");
  fireEvent.click(view.getByText("Load more requests"));
  await waitFor(() => assert.ok(urls.some((url) => url.includes("cursor=membership-1"))));
  assert.ok(urls.some((url) => url.includes("cursor=request-1")));
});

test("Photo Board retries signed delivery failures", async () => {
  const { AthletesPhotoBoard } =
    await import("../packages/frontend/dist/athletes/AthletesPhotoBoard.js");
  let secondFails = true;
  globalThis.fetch = async (url) => {
    if (url.endsWith("/photos"))
      return response(
        ["first", "second"].map((id) => ({
          id,
          athletesCommunityId: "one",
          contentType: "image/png",
          sizeBytes: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })),
      );
    if (url.includes("/second/delivery") && secondFails)
      return response({ error: { message: "Photo unavailable" } }, 503);
    if (url.includes("/first/delivery"))
      return response({
        contentUrl: "https://storage.test/first",
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      });
    if (url.includes("/second/delivery"))
      return response({
        contentUrl: "https://storage.test/second",
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      });
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const view = render(
    wrap(
      h(AthletesPhotoBoard, {
        athletesCommunityId: "one",
        communityStatus: "ACTIVE",
        viewerRole: "MEMBER",
      }),
    ),
  );
  const first = await view.findByAltText("Photo 1 from Athletes Photo Board");
  assert.equal(first.getAttribute("src"), "https://storage.test/first");
  await view.findByText("Photo unavailable");
  assert.equal(view.queryByText("Add photo"), null);
  secondFails = false;
  fireEvent.click(view.getByText("Retry photo 2"));
  const second = await view.findByAltText("Photo 2 from Athletes Photo Board");
  assert.equal(second.getAttribute("src"), "https://storage.test/second");
});

function signedInCommunityDetail() {
  return wrap(
    h(
      HoomaIdentityScope,
      { accountId: "fixture-founder" },
      h(AthletesDetailPage, { athletesCommunityId: "one" }),
    ),
  );
}

test("A member opens shared matches without resetting management or fetching twice", async () => {
  const feed = "/api/v1/events/shared-with/ATHLETES/one";
  const calls = scenario(community(), {
    [`GET ${feed}?view=board`]: () =>
      response({
        items: [
          {
            id: "game-1",
            title: "Sunday pickup",
            startsAt: "2030-03-04T17:30:00.000Z",
            timezone: "Africa/Tunis",
            venueLabel: null,
            format: null,
            coverUrl: null,
            availability: { kind: "UNCAPPED" },
            joinStatus: "CAN_JOIN",
          },
        ],
      }),
  });
  const view = render(signedInCommunityDetail());
  await view.findByRole("heading", { name: "Sunday pickup" });
  assert.equal(
    (await view.findByRole("link", { name: "View Game" })).getAttribute("href"),
    "/events/game-1",
  );
  await view.findByText("Make moderator");
  view.rerender(signedInCommunityDetail());
  assert.ok(view.getByRole("heading", { name: "Sunday pickup" }));
  assert.ok(view.getByText("Make moderator"));
  assert.deepEqual(
    calls.filter(({ path }) => path === feed).map(({ search }) => search),
    ["?view=board"],
  );
});

test("A malformed shared-match response cannot break member management", async () => {
  const feed = "/api/v1/events/shared-with/ATHLETES/one";
  const calls = scenario(community(), {
    [`GET ${feed}?view=board`]: () => response({ message: "Unexpected feed response" }),
  });
  const view = render(signedInCommunityDetail());
  await view.findByRole("button", { name: "Retry Play matches" });
  assert.ok(calls.some(({ path, search }) => path === feed && search === "?view=board"));
  await view.findByText("Make moderator");
  await view.findByText("Approve");
  assert.equal(view.queryByRole("link", { name: "View Game" }), null);
});

test("Switching between Squad and HOOMA uses their labels and clears old selection", async (t) => {
  const { setInterfaceProduct } = await import("@hooma/ui/i18n");
  await setInterfaceProduct("play");
  t.after(() => setInterfaceProduct(null));
  const endpoint = "/api/v1/events/share-targets";
  const calls = scenario(community(), {
    [`GET ${endpoint}`]: () =>
      response({
        items: [
          { id: "athletes-one", name: "Runners", kind: "ATHLETES" },
          { id: "hooma-one", name: "Our HOOMA", kind: "HOOMA" },
        ],
      }),
  });
  function Picker() {
    const [kind, setKind] = useState("EVERYONE");
    return h(PlayShareWithField, { kind, onKindChange: setKind, enabled: true });
  }
  const view = render(wrap(h(Picker)));
  const audience = (value) =>
    view.container.querySelector(`input[name="shareKind"][value="${value}"]`);
  const chosenTarget = () => view.container.querySelector('input[name="shareTargetId"]:checked');
  assert.equal(calls.filter(({ path }) => path === endpoint).length, 0);
  fireEvent.click(audience("ATHLETES"));
  await view.findByText("Choose a Squad");
  fireEvent.click(await view.findByRole("radio", { name: "Runners" }));
  assert.equal(chosenTarget().value, "athletes-one");
  fireEvent.click(audience("HOOMA"));
  await view.findByRole("radio", { name: "Our HOOMA" });
  assert.ok(view.getByText("Choose a community"));
  assert.equal(view.queryByText("Choose a Squad"), null);
  assert.equal(chosenTarget(), null);
  assert.equal(view.queryByRole("radio", { name: "Runners" }), null);
  assert.equal(calls.filter(({ path }) => path === endpoint).length, 1);
});

test("legacy missing Squad and name conflict errors are localized without hiding actionable errors", async () => {
  const { squadErrorText } =
    await import("../packages/frontend/dist/athletes/use-athletes-text.js");
  const { HoomaApiError } = await import("../packages/frontend/dist/http.js");
  const missing = new HoomaApiError("Athletes community not found", 404, "ATHLETES_NOT_FOUND");
  const conflictingName = new HoomaApiError(
    "Athletes community slug is already taken",
    409,
    "ATHLETES_CONFLICT",
  );
  const invalidPhoto = new Error("Choose a nonempty JPEG, PNG or WebP image up to 5 MiB.");
  let resolved = 0;
  const resolve = (reason, fallback) => {
    resolved++;
    return reason instanceof Error ? reason.message : fallback;
  };
  assert.equal(squadErrorText(missing, "Unable to load Squad", resolve), "Squad unavailable.");
  assert.equal(
    squadErrorText(conflictingName, "Unable to save Squad", resolve),
    "A Squad with this name already exists. Choose a different name.",
  );
  assert.equal(squadErrorText(invalidPhoto, "Unable to save Squad", resolve), invalidPhoto.message);
  assert.equal(resolved, 3);
});
