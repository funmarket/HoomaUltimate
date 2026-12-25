import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { seedDriverCard } from "./helpers/ride-driver-card.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride phone integration tests");

const APP_SECRET = "integration-app-secret";
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  WHATSAPP_VERIFY_NUMBER: "21600000000",
  WHATSAPP_APP_SECRET: APP_SECRET,
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: "integration-verify-token",
});
const db = getDatabaseClient();

type Contacts = { contacts: { role: string; phone: string }[] };

test("a driver must verify, and each number is shown only to the people entitled to it", async () => {
  const container = createContainer(config);
  container.apiRateLimiter.consume = async () => ({
    allowed: true,
    limit: 6000,
    remaining: 5999,
    retryAfterSeconds: 60,
  });
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const webhook = `${base}/api/public/v1/webhooks/whatsapp`;
  const userIds: string[] = [];
  const suffix = Date.now().toString(36);
  const serial = String(Date.now()).slice(-8);

  const member = async (name: string) => {
    const username = `${name}_${suffix}`;
    const response = await fetch(`${base}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({
        loginUsername: username,
        password: "correct horse battery staple",
        displayUsername: username,
        displayName: username,
      }),
    });
    assert.equal(response.status, 201);
    const cookie = response.headers.get("set-cookie");
    assert.ok(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    userIds.push(userId);
    const call = (method: string, path: string, body?: unknown) =>
      fetch(`${base}/api/v1/${path}`, {
        method,
        headers: { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return { userId, call };
  };
  type Member = Awaited<ReturnType<typeof member>>;

  const deliver = (from: string, text: string, secret = APP_SECRET) => {
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { messages: [{ from, text: { body: text } }] } }] }],
    });
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    return fetch(webhook, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": `sha256=${signature}`,
      },
      body,
    });
  };
  const startCode = async (who: Member) => {
    const started = await who.call("POST", "me/phone/verification");
    assert.equal(started.status, 201);
    const { url } = (await started.json()) as { url: string };
    return new URL(url).searchParams.get("text")!;
  };
  const phoneOf = async (who: Member) =>
    ((await (await who.call("GET", "me/phone")).json()) as { phone: string | null }).phone;
  const verify = async (who: Member, from: string) => {
    assert.equal((await deliver(from, await startCode(who))).status, 200);
    assert.equal(await phoneOf(who), `+${from}`);
  };
  const phones = async (who: Member, path: string) => {
    const response = await who.call("GET", `rides/${path}/contacts`);
    assert.equal(response.status, 200);
    return ((await response.json()) as Contacts).contacts.map((item) => item.phone);
  };
  const share = async (who: Member, path: string, value = true) =>
    (await who.call("PUT", `rides/${path}`, { share: value })).status;

  try {
    const handshake = await fetch(
      `${webhook}?hub.mode=subscribe&hub.verify_token=integration-verify-token&hub.challenge=42`,
    );
    assert.equal(await handshake.text(), "42");
    const wrongToken = await fetch(`${webhook}?hub.mode=subscribe&hub.verify_token=no`);
    assert.equal(wrongToken.status, 403);

    const driver = await member("phone_driver");
    const passenger = await member("phone_passenger");
    const outsider = await member("phone_outsider");
    const driverPhone = `2161${serial}`;
    const passengerPhone = `2162${serial}`;
    const destination = { type: "CUSTOM", customDestinationLabel: "Stade de Rades" };
    const offer = {
      context: "GENERAL",
      destination,
      originAreaLabel: "Lac 2",
      originLocation: { label: "Private driveway", latitude: 36.8, longitude: 10.2 },
      departureAt: new Date(Date.now() + 90 * 60_000).toISOString(),
      totalSeats: 2,
      compensationTerms: { type: "FREE" },
    };
    const request = {
      context: "GENERAL",
      // Only these journeys take a driver's answer; an ordinary Request has no acceptance step.
      endpointPolicy: "CURRENT_LOCATION_PICKUP",
      destination,
      pickupAreaLabel: "Aouina",
      pickupLocation: { label: "Private corner", latitude: 36.85, longitude: 10.25 },
      desiredDepartureAt: new Date(Date.now() + 90 * 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 120 * 60_000).toISOString(),
      passengerCount: 1,
      compensationTerms: { type: "FREE" },
    };

    // Driving needs a finished Driver Card and then a confirmed number; asking for a Ride needs neither.
    const cardless = await driver.call("POST", "rides/offers", offer);
    assert.equal(cardless.status, 409);
    assert.match(await cardless.text(), /RIDE_DRIVER_REGISTRATION_INCOMPLETE/);
    await seedDriverCard(db, driver.userId);
    const refused = await driver.call("POST", "rides/offers", offer);
    assert.equal(refused.status, 403);
    assert.match(await refused.text(), /RIDE_DRIVER_PHONE_REQUIRED/);
    const asked = await passenger.call("POST", "rides/requests", request);
    assert.equal(asked.status, 201);
    const requestId = ((await asked.json()) as { id: string }).id;
    assert.equal(
      (await driver.call("POST", `rides/requests/${requestId}/responses`, {})).status,
      403,
    );

    // The Driver Card application itself cannot be completed without a confirmed number.
    const completion = await driver.call("POST", "rides/driver-profile/registration/complete", {});
    assert.equal(completion.status, 403);
    assert.match(await completion.text(), /RIDE_DRIVER_PHONE_REQUIRED/);

    // A forged delivery proves nothing.
    const code = await startCode(driver);
    assert.equal((await deliver(driverPhone, code, "wrong-secret")).status, 401);
    assert.equal(await phoneOf(driver), null);
    await verify(driver, driverPhone);

    const published = await driver.call("POST", "rides/offers", offer);
    assert.equal(published.status, 201);
    const { id: offerId, termsVersion } = (await published.json()) as {
      id: string;
      termsVersion: number;
    };

    // Only an accepted passenger ever sees the driver's number; there is no way to publish it.
    assert.deepEqual(await phones(outsider, `offers/${offerId}`), []);
    const visibility = `rides/offers/${offerId}/phone-visibility`;
    assert.equal((await driver.call("PUT", visibility, { share: true })).status, 404);

    // Offer flow: nothing while requested; the driver's on acceptance; the passenger's by choice.
    const joined = await passenger.call("POST", `rides/offers/${offerId}/participations`, {
      seatCount: 1,
      termsVersion,
    });
    assert.equal(joined.status, 201, await joined.clone().text());
    const participationId = ((await joined.json()) as { id: string }).id;
    assert.deepEqual(await phones(passenger, `offers/${offerId}`), []);
    assert.equal(await share(passenger, `offers/${offerId}/phone-share`), 409);
    await verify(passenger, passengerPhone);
    assert.equal(await share(passenger, `offers/${offerId}/phone-share`), 403);
    const accepted = await driver.call(
      "POST",
      `rides/offers/${offerId}/participations/${participationId}/accept`,
    );
    assert.equal(accepted.status, 200);
    assert.deepEqual(await phones(passenger, `offers/${offerId}`), [`+${driverPhone}`]);
    assert.deepEqual(await phones(driver, `offers/${offerId}`), []);
    assert.equal(await share(passenger, `offers/${offerId}/phone-share`), 204);
    assert.deepEqual(await phones(driver, `offers/${offerId}`), [`+${passengerPhone}`]);
    assert.deepEqual(await phones(outsider, `offers/${offerId}`), []);

    // Request flow: same rules with the roles seen from the Request.
    const answered = await driver.call("POST", `rides/requests/${requestId}/responses`, {});
    assert.equal(answered.status, 201, await answered.clone().text());
    const responseId = ((await answered.json()) as { id: string }).id;
    assert.deepEqual(await phones(passenger, `requests/${requestId}`), []);
    await passenger.call("POST", `rides/requests/${requestId}/responses/${responseId}/accept`);
    assert.deepEqual(await phones(passenger, `requests/${requestId}`), [`+${driverPhone}`]);
    assert.deepEqual(await phones(driver, `requests/${requestId}`), []);
    assert.equal(await share(passenger, `requests/${requestId}/phone-share`), 204);
    assert.deepEqual(await phones(driver, `requests/${requestId}`), [`+${passengerPhone}`]);
    assert.deepEqual(await phones(outsider, `requests/${requestId}`), []);

    // A cancelled ride shows no numbers.
    assert.equal((await driver.call("POST", `rides/offers/${offerId}/cancel`)).status, 200);
    assert.deepEqual(await phones(passenger, `offers/${offerId}`), []);
    assert.deepEqual(await phones(driver, `offers/${offerId}`), []);

    // Proof of the number moves it: one number, one account.
    await verify(outsider, driverPhone);
    assert.equal(await phoneOf(driver), null);
  } finally {
    server.close();
    await db.rideOffer.deleteMany({ where: { driverUserId: { in: userIds } } });
    await db.rideRequest.deleteMany({ where: { requesterUserId: { in: userIds } } });
    await db.userPhone.deleteMany({ where: { userId: { in: userIds } } });
    await db.userPhoneChallenge.deleteMany({ where: { userId: { in: userIds } } });
  }
});
