import assert from "node:assert/strict";
import test from "node:test";
import {
  RIDE_M4_CUTOVER_MIGRATION,
  WHISTLE_CUTOVER_MIGRATION,
  requireRideM4CutoverAcknowledgement,
  requireWhistleCutoverAcknowledgement,
} from "../packages/database/scripts/migrate-deploy.mjs";

const local = "postgresql://test@127.0.0.1:5432/disposable";
const github = { NODE_ENV: "test", CI: "true", GITHUB_ACTIONS: "true" };

test("pending transition blocks ordinary automatic production pre-deploy without acknowledgement", () => {
  assert.throws(
    () => requireWhistleCutoverAcknowledgement(true, local, { NODE_ENV: "production" }),
    /coordinated cutover/,
  );
  assert.throws(
    () => requireWhistleCutoverAcknowledgement(true, local, { NODE_ENV: "test" }),
    /coordinated cutover/,
  );
  assert.throws(
    () => requireWhistleCutoverAcknowledgement(true, local, { HOOMA_WHISTLE_CUTOVER_ACK: "yes" }),
    /coordinated cutover/,
  );
});

test("only isolated GitHub test infrastructure gets the automatic CI exception", () => {
  assert.doesNotThrow(() => requireWhistleCutoverAcknowledgement(true, local, github));
  assert.throws(
    () => requireWhistleCutoverAcknowledgement(true, "postgresql://test@hosted.example/db", github),
    /coordinated cutover/,
  );
  for (const name of [
    "RAILWAY_PROJECT_ID",
    "RAILWAY_SERVICE_ID",
    "RAILWAY_ENVIRONMENT_ID",
    "RAILWAY_DEPLOYMENT_ID",
  ]) {
    assert.throws(
      () =>
        requireWhistleCutoverAcknowledgement(true, local, { ...github, [name]: "railway-runtime" }),
      /coordinated cutover/,
    );
  }
});

test("exact operator acknowledgement permits migration, without certifying writers are drained", () => {
  assert.doesNotThrow(() =>
    requireWhistleCutoverAcknowledgement(true, "postgresql://test@hosted.example/db", {
      NODE_ENV: "production",
      HOOMA_WHISTLE_CUTOVER_ACK: WHISTLE_CUTOVER_MIGRATION,
    }),
  );
});

test("completed transition does not gate later normal migrations", () => {
  assert.doesNotThrow(() =>
    requireWhistleCutoverAcknowledgement(false, local, { NODE_ENV: "production" }),
  );
});

test("pending Ride M4 migration needs its exact release acknowledgement, which does not prove drain state", () => {
  assert.throws(
    () => requireRideM4CutoverAcknowledgement(true, local, { NODE_ENV: "production" }),
    /HOOMA_RIDE_M4_CUTOVER_ACK=20261213010000_ride_agreed_dropoff[\s\S]*does not check or prove that older writers have drained/,
  );
  assert.throws(
    () =>
      requireRideM4CutoverAcknowledgement(true, local, {
        NODE_ENV: "production",
        HOOMA_WHISTLE_CUTOVER_ACK: WHISTLE_CUTOVER_MIGRATION,
        HOOMA_RIDE_M4_CUTOVER_ACK: "yes",
      }),
    /coordinated cutover/,
  );
  assert.doesNotThrow(() =>
    requireRideM4CutoverAcknowledgement(true, "postgresql://test@hosted.example/db", {
      NODE_ENV: "production",
      HOOMA_RIDE_M4_CUTOVER_ACK: RIDE_M4_CUTOVER_MIGRATION,
    }),
  );
  assert.doesNotThrow(() => requireRideM4CutoverAcknowledgement(true, local, github));
  assert.doesNotThrow(() => requireRideM4CutoverAcknowledgement(false, local, {}));
});
