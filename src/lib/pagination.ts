import { z } from "zod";
import { ApiError } from "./errors";

const cursorSchema = z.object({
  created_at: z.string().datetime({ offset: true }),
  id: z.string().uuid(),
});

export interface LeadCursor {
  created_at: string;
  id: string;
}

export function encodeCursor(cursor: LeadCursor): string {
  const payload = JSON.stringify({
    created_at: cursor.created_at,
    id: cursor.id,
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

export function decodeCursor(token: string): LeadCursor {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded);
    const result = cursorSchema.safeParse(parsed);
    if (!result.success) {
      throw new ApiError(400, "INVALID_CURSOR", "Invalid pagination cursor.");
    }
    return result.data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(400, "INVALID_CURSOR", "Invalid pagination cursor.");
  }
}
