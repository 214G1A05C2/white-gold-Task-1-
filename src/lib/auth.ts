import crypto from "node:crypto";
import { ApiError } from "./errors";

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function getConfiguredApiKeys(): string[] {
  const raw = process.env.API_KEYS ?? process.env.API_KEY ?? "";
  return raw
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
}

/**
 * Verifies the x-api-key header using constant-time digest comparison.
 */
export function authenticateRequest(request: Request): void {
  const configuredKeys = getConfiguredApiKeys();
  if (configuredKeys.length === 0) {
    throw new ApiError(
      500,
      "SERVER_CONFIG_ERROR",
      "Server API key configuration is missing."
    );
  }

  const providedKey = request.headers.get("x-api-key")?.trim();
  if (!providedKey) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Missing or invalid x-api-key header."
    );
  }

  const providedDigest = sha256(providedKey);
  let matched = false;

  for (const validKey of configuredKeys) {
    const validDigest = sha256(validKey);
    if (crypto.timingSafeEqual(providedDigest, validDigest)) {
      matched = true;
    }
  }

  if (!matched) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Missing or invalid x-api-key header."
    );
  }
}
