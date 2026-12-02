import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors";
import { validateStatusTransition } from "@/lib/status";

describe("validateStatusTransition", () => {
  it("allows valid forward workflow transitions", () => {
    expect(validateStatusTransition("new", "contacted")).toEqual({ changed: true });
    expect(validateStatusTransition("new", "qualified")).toEqual({ changed: true });
    expect(validateStatusTransition("new", "closed_lost")).toEqual({ changed: true });
    expect(validateStatusTransition("contacted", "qualified")).toEqual({ changed: true });
    expect(validateStatusTransition("contacted", "closed_won")).toEqual({ changed: true });
    expect(validateStatusTransition("qualified", "closed_won")).toEqual({ changed: true });
    expect(validateStatusTransition("qualified", "closed_lost")).toEqual({ changed: true });
  });

  it("treats same-status updates as idempotent no-ops", () => {
    expect(validateStatusTransition("contacted", "contacted")).toEqual({ changed: false });
    expect(validateStatusTransition("closed_won", "closed_won")).toEqual({ changed: false });
  });

  it("rejects skipping directly from new to closed_won or moving backward from terminal states", () => {
    expect(() => validateStatusTransition("new", "closed_won")).toThrow(ApiError);
    expect(() => validateStatusTransition("contacted", "new")).toThrow(ApiError);
    expect(() => validateStatusTransition("qualified", "contacted")).toThrow(ApiError);
    expect(() => validateStatusTransition("closed_won", "qualified")).toThrow(ApiError);
    expect(() => validateStatusTransition("closed_lost", "contacted")).toThrow(ApiError);

    try {
      validateStatusTransition("new", "closed_won");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).statusCode).toBe(422);
      expect((error as ApiError).code).toBe("INVALID_STATUS_TRANSITION");
    }
  });
});
