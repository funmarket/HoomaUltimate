import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("signup offers Athlete, needs a sport and consent, and saves through Arena enrollment", async () => {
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
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const {
    AthleteSignupFields,
    completeAthleteSignup,
    useAthleteSignupSelection,
    validateAthleteSignupSelection,
  } = await import("../apps/web/src/auth/AthleteSignupOnboarding.tsx");

  const calls: { method: string; path: string; body: unknown }[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push({
      method: init?.method ?? "GET",
      path: new URL(String(input)).pathname,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return Response.json({});
  };

  let current: ReturnType<typeof useAthleteSignupSelection>;
  const Probe = () => {
    current = useAthleteSignupSelection();
    return React.createElement(AthleteSignupFields, { onboarding: current });
  };
  const view = render(React.createElement(Probe));
  const problem = () => validateAthleteSignupSelection(current.selection, (key) => key);
  const finish = () =>
    completeAthleteSignup(current.selection, { baseUrl: "http://localhost" } as never);

  assert.equal(view.queryByLabelText(/gamer/i), null);
  assert.equal(problem(), null);
  await finish();
  assert.deepEqual(calls, [], "an ordinary signup saves nothing extra");

  fireEvent.click(view.getByLabelText("I’m an Athlete"));
  assert.equal(problem(), "athleteSetupSportRequired");
  fireEvent.click(view.getByLabelText("Running"));
  fireEvent.click(view.getByLabelText("Tennis"));
  fireEvent.click(view.getByLabelText("Tennis"));
  assert.equal(problem(), "athleteSetupConsentRequired");
  fireEvent.click(view.getByLabelText("I agree to save my sports privately."));
  assert.equal(problem(), "athleteSetupAgeRequired");
  fireEvent.click(view.getByLabelText("I certify that I'm 16 or older"));
  assert.equal(problem(), null);

  await finish();
  assert.deepEqual(calls, [
    {
      method: "PUT",
      path: "/api/v1/arena/enrollment",
      body: { privateConsent: true, over16: true, sports: ["RUNNING"] },
    },
    { method: "POST", path: "/api/v1/me/profile/identities/athlete", body: null },
  ]);
  cleanup();
});
