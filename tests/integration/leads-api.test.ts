import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as listLeads, POST as createLead } from "@/app/api/leads/route";
import { GET as getLead, PATCH as patchLead } from "@/app/api/leads/[id]/route";
import { setLeadsRepository } from "@/lib/leads-repository";
import { InMemoryLeadsRepository } from "../helpers/in-memory-leads-repository";

const TEST_API_KEY = "wng_test_secret_key_123";
const SECOND_API_KEY = "wng_test_secondary_key_456";

function makeRequest(
  url: string,
  options: {
    method?: string;
    apiKey?: string | null;
    body?: unknown;
    rawBody?: string;
  } = {}
): NextRequest {
  const headers = new Headers();
  if (options.apiKey !== null) {
    headers.set("x-api-key", options.apiKey ?? TEST_API_KEY);
  }

  let body: string | undefined;
  if (options.rawBody !== undefined) {
    headers.set("content-type", "application/json");
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.body);
  }

  return new NextRequest(url, {
    method: options.method ?? "GET",
    headers,
    body,
  });
}

describe("Leads API endpoints", () => {
  let repo: InMemoryLeadsRepository;
  const originalApiKeys = process.env.API_KEYS;

  beforeEach(() => {
    repo = new InMemoryLeadsRepository();
    setLeadsRepository(repo);
    process.env.API_KEYS = `${TEST_API_KEY}, ${SECOND_API_KEY}`;
  });

  afterEach(() => {
    if (originalApiKeys === undefined) {
      delete process.env.API_KEYS;
    } else {
      process.env.API_KEYS = originalApiKeys;
    }
  });

  describe("API key authentication", () => {
    it("rejects requests without an x-api-key header with 401", async () => {
      const res = await listLeads(
        makeRequest("http://localhost:3000/api/leads", { apiKey: null })
      );
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.error.code).toBe("UNAUTHORIZED");
    });

    it("rejects requests with an invalid x-api-key header with 401", async () => {
      const res = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          apiKey: "wrong-key",
          body: {
            name: "Priya Patel",
            phone: "905-555-0111",
            source: "website",
          },
        })
      );
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.error.code).toBe("UNAUTHORIZED");
    });

    it("fails closed with 500 when API_KEYS env var is not configured", async () => {
      delete process.env.API_KEYS;
      const res = await listLeads(makeRequest("http://localhost:3000/api/leads"));
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.error.code).toBe("SERVER_CONFIG_ERROR");
    });

    it("accepts any configured key from comma-separated API_KEYS", async () => {
      const res = await listLeads(
        makeRequest("http://localhost:3000/api/leads", { apiKey: SECOND_API_KEY })
      );
      expect(res.status).toBe(200);
    });
  });

  describe("POST /api/leads", () => {
    it("creates a lead with normalized phone, lowercased email, and initial status 'new'", async () => {
      const res = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "  Liam Tremblay  ",
            phone: "(416) 555-0199",
            email: "Liam.Tremblay@Example.CA",
            source: "website",
            budget: 925000,
            looking_for: "3-bed detached in Brampton",
            notes: "Requested weekend showing",
            status: "closed_won", // should be ignored; API controls initial status
          },
        })
      );
      const json = await res.json();

      expect(res.status).toBe(201);
      expect(json.duplicate).toBe(false);
      expect(json.data.name).toBe("Liam Tremblay");
      expect(json.data.phone).toBe("+14165550199");
      expect(json.data.phone_raw).toBe("(416) 555-0199");
      expect(json.data.email).toBe("liam.tremblay@example.ca");
      expect(json.data.status).toBe("new");
      expect(json.data.submission_count).toBe(1);
      expect(json.data.notes).toHaveLength(1);
      expect(json.data.notes[0].content).toBe("Requested weekend showing");
    });

    it("deduplicates submissions matching normalized phone, enriches missing fields, and logs a note", async () => {
      const firstRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "Maya Singh",
            phone: "905-555-0177",
            source: "phone",
            looking_for: "Townhouse in Mississauga",
          },
        })
      );
      const firstJson = await firstRes.json();
      expect(firstRes.status).toBe(201);

      const secondRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "Maya Singh",
            phone: "+1 (905) 555-0177",
            email: "maya@example.com",
            source: "facebook",
            budget: 850000,
            looking_for: "Semi-detached in Brampton",
            note: "Clicked Spring GTA Buyers ad",
          },
        })
      );
      const secondJson = await secondRes.json();

      expect(secondRes.status).toBe(200);
      expect(secondJson.duplicate).toBe(true);
      expect(secondJson.data.id).toBe(firstJson.data.id);
      expect(secondJson.data.submission_count).toBe(2);
      expect(secondJson.data.email).toBe("maya@example.com");
      expect(secondJson.data.budget).toBe(850000);
      // Preserves original looking_for rather than overwriting it
      expect(secondJson.data.looking_for).toBe("Townhouse in Mississauga");
      expect(secondJson.data.notes).toHaveLength(1);
      expect(secondJson.data.notes[0].content).toContain("Duplicate submission received via facebook");
      expect(secondJson.data.notes[0].content).toContain("Semi-detached in Brampton");
      expect(secondJson.data.notes[0].content).toContain("Clicked Spring GTA Buyers ad");
    });

    it("returns 400 for malformed JSON and invalid field payloads", async () => {
      const badJsonRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          rawBody: "{bad-json",
        })
      );
      expect(badJsonRes.status).toBe(400);
      expect((await badJsonRes.json()).error.code).toBe("INVALID_JSON");

      const badFieldsRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "",
            phone: "+44 20 7946 0958",
            email: "not-an-email",
            source: "tiktok",
            budget: -50000,
          },
        })
      );
      const badFieldsJson = await badFieldsRes.json();
      expect(badFieldsRes.status).toBe(400);
      expect(badFieldsJson.error.code).toBe("VALIDATION_ERROR");
      expect(badFieldsJson.error.details.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe("GET /api/leads", () => {
    it("filters by status and source and paginates deterministically using cursors", async () => {
      const payloads = [
        { name: "Lead 1", phone: "416-555-0101", source: "website" },
        { name: "Lead 2", phone: "416-555-0102", source: "instagram" },
        { name: "Lead 3", phone: "416-555-0103", source: "website" },
        { name: "Lead 4", phone: "416-555-0104", source: "referral" },
        { name: "Lead 5", phone: "416-555-0105", source: "website" },
      ];

      const createdIds: string[] = [];
      for (const payload of payloads) {
        const res = await createLead(
          makeRequest("http://localhost:3000/api/leads", {
            method: "POST",
            body: payload,
          })
        );
        createdIds.push((await res.json()).data.id);
      }

      // Move Lead 3 to 'contacted' so we can test combined status + source filters
      await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${createdIds[2]}`, {
          method: "PATCH",
          body: { status: "contacted" },
        }),
        { params: Promise.resolve({ id: createdIds[2] }) }
      );

      // Page 1 (limit=2)
      const page1Res = await listLeads(
        makeRequest("http://localhost:3000/api/leads?limit=2")
      );
      const page1 = await page1Res.json();
      expect(page1Res.status).toBe(200);
      expect(page1.data).toHaveLength(2);
      expect(page1.data.map((l: { name: string }) => l.name)).toEqual(["Lead 5", "Lead 4"]);
      expect(page1.pagination.has_more).toBe(true);
      expect(page1.pagination.total).toBe(5);
      expect(page1.pagination.next_cursor).toBeTruthy();

      // Page 2
      const page2Res = await listLeads(
        makeRequest(
          `http://localhost:3000/api/leads?limit=2&cursor=${page1.pagination.next_cursor}`
        )
      );
      const page2 = await page2Res.json();
      expect(page2.data.map((l: { name: string }) => l.name)).toEqual(["Lead 3", "Lead 2"]);
      expect(page2.pagination.has_more).toBe(true);
      expect(page2.pagination.total).toBe(5);

      // Page 3 (final)
      const page3Res = await listLeads(
        makeRequest(
          `http://localhost:3000/api/leads?limit=2&cursor=${page2.pagination.next_cursor}`
        )
      );
      const page3 = await page3Res.json();
      expect(page3.data.map((l: { name: string }) => l.name)).toEqual(["Lead 1"]);
      expect(page3.pagination.has_more).toBe(false);
      expect(page3.pagination.next_cursor).toBeNull();

      // Combined status + source filter
      const filteredRes = await listLeads(
        makeRequest("http://localhost:3000/api/leads?status=contacted&source=website")
      );
      const filtered = await filteredRes.json();
      expect(filtered.data).toHaveLength(1);
      expect(filtered.data[0].name).toBe("Lead 3");
    });

    it("rejects invalid query parameters and corrupted cursors with 400", async () => {
      const badFilterRes = await listLeads(
        makeRequest("http://localhost:3000/api/leads?status=unknown&limit=500")
      );
      expect(badFilterRes.status).toBe(400);

      const badCursorRes = await listLeads(
        makeRequest("http://localhost:3000/api/leads?cursor=not_valid_base64_json")
      );
      expect(badCursorRes.status).toBe(400);
      expect((await badCursorRes.json()).error.code).toBe("INVALID_CURSOR");
    });
  });

  describe("GET /api/leads/:id and PATCH /api/leads/:id", () => {
    it("retrieves a lead, appends notes over time, and advances through valid status transitions", async () => {
      const createdRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "Noah Campbell",
            phone: "647-555-0150",
            source: "referral",
          },
        })
      );
      const leadId = (await createdRes.json()).data.id as string;

      const patch1 = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${leadId}`, {
          method: "PATCH",
          body: { status: "contacted", note: "Called back, left voicemail" },
        }),
        { params: Promise.resolve({ id: leadId }) }
      );
      expect(patch1.status).toBe(200);
      expect((await patch1.json()).data.status).toBe("contacted");

      // Support adding another note without changing status (using 'notes' alias)
      const patch2 = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${leadId}`, {
          method: "PATCH",
          body: { notes: "Pre-approved for $950k CAD" },
        }),
        { params: Promise.resolve({ id: leadId }) }
      );
      expect(patch2.status).toBe(200);

      const patch3 = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${leadId}`, {
          method: "PATCH",
          body: { status: "qualified" },
        }),
        { params: Promise.resolve({ id: leadId }) }
      );
      expect(patch3.status).toBe(200);

      const fetchedRes = await getLead(
        makeRequest(`http://localhost:3000/api/leads/${leadId}`),
        { params: Promise.resolve({ id: leadId }) }
      );
      const fetched = await fetchedRes.json();

      expect(fetchedRes.status).toBe(200);
      expect(fetched.data.status).toBe("qualified");
      expect(fetched.data.notes.map((n: { content: string }) => n.content)).toEqual([
        "Called back, left voicemail",
        "Pre-approved for $950k CAD",
      ]);
    });

    it("rejects invalid status transitions with 422, missing leads with 404, and invalid IDs with 400", async () => {
      const createdRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "Chloe Martin",
            phone: "289-555-0180",
            source: "instagram",
          },
        })
      );
      const leadId = (await createdRes.json()).data.id as string;

      // Cannot jump directly from new -> closed_won
      const invalidTransitionRes = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${leadId}`, {
          method: "PATCH",
          body: { status: "closed_won", note: "Should not persist" },
        }),
        { params: Promise.resolve({ id: leadId }) }
      );
      const invalidTransitionJson = await invalidTransitionRes.json();
      expect(invalidTransitionRes.status).toBe(422);
      expect(invalidTransitionJson.error.code).toBe("INVALID_STATUS_TRANSITION");

      // Empty PATCH payload rejected
      const emptyPatchRes = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${leadId}`, {
          method: "PATCH",
          body: {},
        }),
        { params: Promise.resolve({ id: leadId }) }
      );
      expect(emptyPatchRes.status).toBe(400);

      // Invalid UUID
      const badIdRes = await getLead(
        makeRequest("http://localhost:3000/api/leads/not-a-uuid"),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badIdRes.status).toBe(400);
      expect((await badIdRes.json()).error.code).toBe("INVALID_ID");

      // Non-existent UUID
      const missingId = "00000000-0000-4000-8000-000000000000";
      const notFoundGetRes = await getLead(
        makeRequest(`http://localhost:3000/api/leads/${missingId}`),
        { params: Promise.resolve({ id: missingId }) }
      );
      expect(notFoundGetRes.status).toBe(404);

      const notFoundPatchRes = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${missingId}`, {
          method: "PATCH",
          body: { status: "contacted" },
        }),
        { params: Promise.resolve({ id: missingId }) }
      );
      expect(notFoundPatchRes.status).toBe(404);
    });

    it("handles idempotent same-status updates with notes, empty optional email, and terminal closed_lost locks", async () => {
      const createdRes = await createLead(
        makeRequest("http://localhost:3000/api/leads", {
          method: "POST",
          body: {
            name: "Evan Ross",
            phone: "437-555-0192",
            email: "   ",
            source: "facebook",
          },
        })
      );
      const created = await createdRes.json();
      expect(createdRes.status).toBe(201);
      expect(created.data.email).toBeNull();

      // Move to closed_lost
      const lostRes = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${created.data.id}`, {
          method: "PATCH",
          body: { status: "closed_lost", note: "Bought outside GTA" },
        }),
        { params: Promise.resolve({ id: created.data.id }) }
      );
      expect(lostRes.status).toBe(200);
      expect((await lostRes.json()).data.status).toBe("closed_lost");

      // Idempotent same-status update while adding another note succeeds
      const sameStatusRes = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${created.data.id}`, {
          method: "PATCH",
          body: { status: "closed_lost", note: "Confirmed lost via follow-up email" },
        }),
        { params: Promise.resolve({ id: created.data.id }) }
      );
      expect(sameStatusRes.status).toBe(200);
      expect((await sameStatusRes.json()).data.notes).toHaveLength(2);

      // Reopening from terminal closed_lost is rejected
      const reopenRes = await patchLead(
        makeRequest(`http://localhost:3000/api/leads/${created.data.id}`, {
          method: "PATCH",
          body: { status: "contacted" },
        }),
        { params: Promise.resolve({ id: created.data.id }) }
      );
      expect(reopenRes.status).toBe(422);
      expect((await reopenRes.json()).error.code).toBe("INVALID_STATUS_TRANSITION");
    });

    it("breaks ties deterministically with id when multiple leads share the exact same created_at timestamp", async () => {
      const sharedTs = "2026-12-01T15:00:00.000Z";
      repo.seed({
        id: "00000000-0000-4000-8000-000000000001",
        name: "Tie A",
        phone: "+14165550111",
        phone_raw: "416-555-0111",
        email: null,
        source: "website",
        budget: null,
        looking_for: null,
        status: "new",
        submission_count: 1,
        last_submitted_at: sharedTs,
        notes: [],
        created_at: sharedTs,
        updated_at: sharedTs,
      });
      repo.seed({
        id: "00000000-0000-4000-8000-000000000002",
        name: "Tie B",
        phone: "+14165550112",
        phone_raw: "416-555-0112",
        email: null,
        source: "website",
        budget: null,
        looking_for: null,
        status: "new",
        submission_count: 1,
        last_submitted_at: sharedTs,
        notes: [],
        created_at: sharedTs,
        updated_at: sharedTs,
      });

      const p1 = await (
        await listLeads(makeRequest("http://localhost:3000/api/leads?limit=1"))
      ).json();
      expect(p1.data[0].name).toBe("Tie B");
      expect(p1.pagination.has_more).toBe(true);

      const p2 = await (
        await listLeads(
          makeRequest(`http://localhost:3000/api/leads?limit=1&cursor=${p1.pagination.next_cursor}`)
        )
      ).json();
      expect(p2.data[0].name).toBe("Tie A");
      expect(p2.pagination.has_more).toBe(false);
    });
  });
});
