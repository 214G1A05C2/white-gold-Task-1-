import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorResponse(
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status: statusCode }
  );
}

export function handleRouteError(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return errorResponse(error.statusCode, error.code, error.message, error.details);
  }

  if (error instanceof ZodError) {
    const issues = error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "body",
      message: issue.message,
    }));

    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "Request validation failed.",
      issues
    );
  }

  if (error instanceof SyntaxError) {
    return errorResponse(
      400,
      "INVALID_JSON",
      "Request body must be valid JSON."
    );
  }

  console.error("Unhandled API error:", error);
  return errorResponse(
    500,
    "INTERNAL_ERROR",
    "An unexpected internal error occurred."
  );
}
