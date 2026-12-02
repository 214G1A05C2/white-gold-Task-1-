import { z } from "zod";
import { ApiError } from "./errors";
import { decodeCursor } from "./pagination";
import { normalizeCanadianPhone } from "./phone";
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  type CreateLeadInput,
  type ListLeadsParams,
  type UpdateLeadInput,
} from "./types";

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null) return null;
      if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed.length === 0 ? null : trimmed;
      }
      return val;
    },
    z.string().max(maxLength).nullable()
  );

const createLeadSchema = z
  .object({
    name: z
      .string({ required_error: "Name is required." })
      .trim()
      .min(1, "Name cannot be empty.")
      .max(200, "Name must be at most 200 characters."),
    phone: z
      .string({ required_error: "Phone is required." })
      .trim()
      .min(1, "Phone cannot be empty."),
    email: z.preprocess(
      (val) => {
        if (val === undefined || val === null) return null;
        if (typeof val === "string") {
          const trimmed = val.trim().toLowerCase();
          return trimmed.length === 0 ? null : trimmed;
        }
        return val;
      },
      z.string().email("Email must be a valid email address.").max(254).nullable()
    ),
    source: z.enum(LEAD_SOURCES, {
      errorMap: () => ({
        message: `Source must be one of: ${LEAD_SOURCES.join(", ")}.`,
      }),
    }),
    budget: z.preprocess(
      (val) => (val === undefined || val === null || val === "" ? null : val),
      z
        .number({ invalid_type_error: "Budget must be a number in CAD." })
        .finite("Budget must be a finite number.")
        .positive("Budget must be greater than 0.")
        .max(1_000_000_000, "Budget exceeds maximum allowed value.")
        .nullable()
    ),
    looking_for: optionalTrimmedString(1000),
    notes: optionalTrimmedString(2000),
    note: optionalTrimmedString(2000),
  })
  .superRefine((data, ctx) => {
    const normalized = normalizeCanadianPhone(data.phone);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message:
          "Invalid Canadian phone number. Expected a 10-digit North American number (e.g. (416) 555-0199 or +14165550199).",
      });
    }
  });

export function parseCreateLeadBody(body: unknown): CreateLeadInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request body must be a JSON object.");
  }

  const parsed = createLeadSchema.parse(body);
  const normalizedPhone = normalizeCanadianPhone(parsed.phone)!;

  return {
    name: parsed.name,
    phone: normalizedPhone,
    phone_raw: parsed.phone,
    email: parsed.email,
    source: parsed.source,
    budget: parsed.budget,
    looking_for: parsed.looking_for,
    note: parsed.note ?? parsed.notes,
  };
}

const listLeadsQuerySchema = z.object({
  status: z
    .enum(LEAD_STATUSES, {
      errorMap: () => ({
        message: `Status filter must be one of: ${LEAD_STATUSES.join(", ")}.`,
      }),
    })
    .optional(),
  source: z
    .enum(LEAD_SOURCES, {
      errorMap: () => ({
        message: `Source filter must be one of: ${LEAD_SOURCES.join(", ")}.`,
      }),
    })
    .optional(),
  limit: z.preprocess(
    (val) => (val === undefined || val === null || val === "" ? 20 : Number(val)),
    z
      .number({ invalid_type_error: "Limit must be an integer between 1 and 100." })
      .int("Limit must be an integer between 1 and 100.")
      .min(1, "Limit must be at least 1.")
      .max(100, "Limit cannot exceed 100.")
  ),
  cursor: z.string().trim().min(1).optional(),
});

export function parseListLeadsQuery(searchParams: URLSearchParams): ListLeadsParams {
  const raw = {
    status: searchParams.get("status") ?? undefined,
    source: searchParams.get("source") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
    cursor: searchParams.get("cursor") ?? undefined,
  };

  const parsed = listLeadsQuerySchema.parse(raw);
  const cursor = parsed.cursor ? decodeCursor(parsed.cursor) : undefined;

  return {
    status: parsed.status,
    source: parsed.source,
    limit: parsed.limit,
    cursor,
  };
}

const patchLeadSchema = z
  .object({
    status: z
      .enum(LEAD_STATUSES, {
        errorMap: () => ({
          message: `Status must be one of: ${LEAD_STATUSES.join(", ")}.`,
        }),
      })
      .optional(),
    note: z
      .string({ invalid_type_error: "Note must be a string." })
      .trim()
      .min(1, "Note cannot be empty.")
      .max(2000, "Note must be at most 2000 characters.")
      .optional(),
    notes: z
      .string({ invalid_type_error: "Notes must be a string." })
      .trim()
      .min(1, "Notes cannot be empty.")
      .max(2000, "Notes must be at most 2000 characters.")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === undefined && data.note === undefined && data.notes === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: "Provide at least one of 'status' or 'note' to update.",
      });
    }
  });

export function parsePatchLeadBody(body: unknown): UpdateLeadInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request body must be a JSON object.");
  }

  const parsed = patchLeadSchema.parse(body);
  return {
    status: parsed.status,
    note: parsed.note ?? parsed.notes,
  };
}

const uuidSchema = z.string().uuid("Lead ID must be a valid UUID.");

export function parseLeadId(id: string): string {
  const result = uuidSchema.safeParse(id);
  if (!result.success) {
    throw new ApiError(400, "INVALID_ID", "Lead ID must be a valid UUID.");
  }
  return result.data;
}
