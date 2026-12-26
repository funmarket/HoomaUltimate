import { z } from "zod";

const nodeEnvironmentSchema = z.enum(["development", "test", "production"]);
const mediaStorageScopeSchema = z.enum(["production", "staging", "development"]);
const portSchema = z.coerce.number().int().positive().max(65535);
const booleanEnvironmentSchema = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");
const telegramUserIdSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, "Telegram user ID must contain digits only")
  .optional();
const objectStorageShape = {
  OBJECT_STORAGE_ENDPOINT: z.string().url().optional(),
  OBJECT_STORAGE_REGION: z.string().min(1).optional(),
  OBJECT_STORAGE_BUCKET: z.string().min(1).optional(),
  OBJECT_STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
  OBJECT_STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  MEDIA_STORAGE_SCOPE: mediaStorageScopeSchema.optional(),
  OBJECT_STORAGE_URL_STYLE: z.enum(["path", "virtual"]).default("path"),
};

const objectStorageEnvironmentShape = {
  NODE_ENV: nodeEnvironmentSchema.default("development"),
  ...objectStorageShape,
};

const apiEnvironmentSchema = z
  .object({
    NODE_ENV: nodeEnvironmentSchema.default("development"),
    PORT: portSchema.optional(),
    API_PORT: portSchema.default(3000),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().url().optional(),
    API_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
    API_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(6000),
    API_RATE_LIMIT_AUTH_MAX_REQUESTS: z.coerce.number().int().positive().default(600),
    API_RATE_LIMIT_PASSWORD_RECOVERY_MAX_REQUESTS: z.coerce.number().int().positive().default(10),
    API_RATE_LIMIT_WHISTLE_READ_MAX_REQUESTS: z.coerce.number().int().positive().default(600),
    API_RATE_LIMIT_WHISTLE_WRITE_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
    API_RATE_LIMIT_DISCOVERY_MAX_REQUESTS: z.coerce.number().int().positive().default(600),
    // WhatsApp number verification for Ride drivers. Off unless all three are set.
    WHATSAPP_VERIFY_NUMBER: z
      .string()
      .regex(/^(\d{8,15})?$/)
      .optional(),
    WHATSAPP_APP_SECRET: z.string().optional(),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),
    API_RATE_LIMIT_LOCATION_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
    API_TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
    WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
    TELEGRAM_ORIGIN: z.string().url().default("http://localhost:5174"),
    SESSION_COOKIE_NAME: z.string().min(1).default("hooma_session"),
    SESSION_TTL_HOURS: z.coerce
      .number()
      .int()
      .positive()
      .max(24 * 365)
      .default(720),
    TELEGRAM_BOT_TOKEN: z.string().default(""),
    TELEGRAM_CONFIGURE_MENU: booleanEnvironmentSchema,
    TELEGRAM_INIT_DATA_MAX_AGE_SECONDS: z.coerce.number().int().positive().default(86400),
    RIDE_NOMINATIM_BASE_URL: z.string().url().default("https://nominatim.openstreetmap.org"),
    OPENROUTESERVICE_API_KEY: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._=+/-]{16,512}$/)
      .optional(),
    HOOMA_OSRM_GATEWAY_URL: z.string().url().optional(),
    HOOMA_OSRM_TOKEN: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32,256}$/)
      .optional(),
    PLATFORM_ADMIN_BOOTSTRAP_TELEGRAM_USER_ID: telegramUserIdSchema,
    ...objectStorageShape,
  })
  .superRefine((value, context) => {
    const hasOsrmGatewayUrl = Boolean(value.HOOMA_OSRM_GATEWAY_URL);
    const hasOsrmToken = Boolean(value.HOOMA_OSRM_TOKEN);
    if (hasOsrmGatewayUrl !== hasOsrmToken) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasOsrmGatewayUrl ? "HOOMA_OSRM_TOKEN" : "HOOMA_OSRM_GATEWAY_URL"],
        message: "HOOMA_OSRM_GATEWAY_URL and HOOMA_OSRM_TOKEN must be configured together",
      });
    }
    if (value.OPENROUTESERVICE_API_KEY && (hasOsrmGatewayUrl || hasOsrmToken)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OPENROUTESERVICE_API_KEY"],
        message: "Configure one routing provider: openrouteservice or the local OSRM gateway",
      });
    }
    if (hasOsrmGatewayUrl || hasOsrmToken) {
      if (value.NODE_ENV === "production") {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["HOOMA_OSRM_GATEWAY_URL"],
          message: "HOOMA OSRM gateway configuration is local-only",
        });
      }
      if (hasOsrmGatewayUrl) {
        const gateway = new URL(value.HOOMA_OSRM_GATEWAY_URL!);
        if (
          gateway.protocol !== "http:" ||
          gateway.hostname !== "127.0.0.1" ||
          !gateway.port ||
          gateway.username ||
          gateway.password ||
          (gateway.pathname !== "/" && gateway.pathname !== "") ||
          gateway.search ||
          gateway.hash
        ) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["HOOMA_OSRM_GATEWAY_URL"],
            message: "HOOMA OSRM gateway must use the authenticated local loopback endpoint",
          });
        }
      }
    }
    if (value.NODE_ENV === "production" && !value.RIDE_NOMINATIM_BASE_URL.startsWith("https://")) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["RIDE_NOMINATIM_BASE_URL"],
        message: "RIDE_NOMINATIM_BASE_URL must use HTTPS in production",
      });
    }
    if (value.NODE_ENV === "production" && !value.TELEGRAM_BOT_TOKEN) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TELEGRAM_BOT_TOKEN"],
        message: "TELEGRAM_BOT_TOKEN is required in production",
      });
    }
    if (value.NODE_ENV === "production" && !value.REDIS_URL) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REDIS_URL"],
        message: "REDIS_URL is required in production for Whistle transient state",
      });
    }
    if (value.NODE_ENV === "production" && !value.WEB_ORIGIN.startsWith("https://")) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEB_ORIGIN"],
        message: "WEB_ORIGIN must be an explicit HTTPS origin in production",
      });
    }
    if (value.NODE_ENV === "production" && value.TELEGRAM_ORIGIN !== value.WEB_ORIGIN) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TELEGRAM_ORIGIN"],
        message: "TELEGRAM_ORIGIN must match WEB_ORIGIN for the canonical production frontend",
      });
    }
    if (value.TELEGRAM_CONFIGURE_MENU && !value.TELEGRAM_BOT_TOKEN) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TELEGRAM_CONFIGURE_MENU"],
        message: "TELEGRAM_CONFIGURE_MENU requires TELEGRAM_BOT_TOKEN",
      });
    }
    validateCompleteObjectStorageConfig(value, context);
  });

const objectStorageEnvironmentSchema = z
  .object(objectStorageEnvironmentShape)
  .superRefine((value, context) => {
    validateCompleteObjectStorageConfig(value, context);
  });

export type ApiConfig = z.infer<typeof apiEnvironmentSchema>;
export type ObjectStorageConfig = z.infer<typeof objectStorageEnvironmentSchema>;

export function loadApiConfig(environment: NodeJS.ProcessEnv = process.env): ApiConfig {
  return apiEnvironmentSchema.parse(environment);
}

export function loadObjectStorageConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ObjectStorageConfig {
  return objectStorageEnvironmentSchema.parse(environment);
}

function validateCompleteObjectStorageConfig(
  value: ObjectStorageConfig | ApiConfig,
  context: z.RefinementCtx,
): void {
  const storageValues = [
    value.OBJECT_STORAGE_ENDPOINT,
    value.OBJECT_STORAGE_REGION,
    value.OBJECT_STORAGE_BUCKET,
    value.OBJECT_STORAGE_ACCESS_KEY_ID,
    value.OBJECT_STORAGE_SECRET_ACCESS_KEY,
  ];
  const configured = storageValues.filter(Boolean).length;
  if (configured === storageValues.length && !value.MEDIA_STORAGE_SCOPE) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["MEDIA_STORAGE_SCOPE"],
      message: "MEDIA_STORAGE_SCOPE is required when object storage is configured",
    });
  }
  if (value.NODE_ENV === "production" && configured === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["OBJECT_STORAGE_ENDPOINT"],
      message: "OBJECT_STORAGE_* configuration is required in production",
    });
  }
  if (configured > 0 && configured < storageValues.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["OBJECT_STORAGE_ENDPOINT"],
      message: "Object storage configuration must be provided as a complete set",
    });
  }
}
