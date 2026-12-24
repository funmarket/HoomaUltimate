import { Router, raw } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { PhoneVerificationService } from "../application/phone-verification.service.js";
import { getAuth } from "./auth-request.js";

/** Mounted behind member authentication. A member only ever reads or verifies their own number. */
export function createPhoneMemberRouter(service: PhoneVerificationService): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      response.json({
        available: service.available,
        phone: await service.phoneOf(getAuth(request).userId),
      });
    }),
  );
  router.post(
    "/verification",
    asyncHandler(async (request, response) => {
      const started = await service.start(getAuth(request).userId);
      if (!started) {
        response.status(404).json({
          error: { code: "PHONE_VERIFICATION_OFF", message: "Verification is not available" },
        });
        return;
      }
      response.status(201).json(started);
    }),
  );
  return router;
}

type WebhookBody = {
  readonly entry?: readonly {
    readonly changes?: readonly {
      readonly value?: {
        readonly messages?: readonly {
          readonly from?: unknown;
          readonly text?: { readonly body?: unknown };
        }[];
      };
    }[];
  }[];
};

function incomingTexts(body: Buffer): { sender: string; text: string }[] {
  let parsed: WebhookBody;
  try {
    parsed = JSON.parse(body.toString("utf8")) as WebhookBody;
  } catch {
    return [];
  }
  return (parsed?.entry ?? []).flatMap((entry) =>
    (entry.changes ?? []).flatMap((change) =>
      (change.value?.messages ?? []).flatMap(({ from, text }) =>
        typeof from === "string" && typeof text?.body === "string"
          ? [{ sender: from, text: text.body }]
          : [],
      ),
    ),
  );
}

/** Meta's webhook. It must see the unparsed body, so it is mounted before the JSON parser. */
export function createWhatsAppWebhookRouter(service: PhoneVerificationService): Router {
  const router = Router();
  router.get("/", (request, response) => {
    const token = String(request.query["hub.verify_token"] ?? "");
    if (request.query["hub.mode"] !== "subscribe" || !service.isWebhookToken(token)) {
      response.sendStatus(403);
      return;
    }
    response.type("text/plain").send(String(request.query["hub.challenge"] ?? ""));
  });
  router.post(
    "/",
    raw({ type: "application/json", limit: "256kb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      if (!service.isSignedByMeta(body, request.get("x-hub-signature-256") ?? "")) {
        response.sendStatus(401);
        return;
      }
      for (const { sender, text } of incomingTexts(body)) await service.receive(sender, text);
      response.sendStatus(200);
    }),
  );
  return router;
}
