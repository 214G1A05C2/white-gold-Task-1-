import { ApiError } from "./errors";
import { encodeCursor } from "./pagination";
import { validateStatusTransition } from "./status";
import { getSupabaseClient } from "./supabase";
import type {
  CreateLeadInput,
  CreateLeadResult,
  Lead,
  LeadNote,
  LeadSource,
  LeadStatus,
  ListLeadsParams,
  PaginatedLeadsResult,
  UpdateLeadInput,
} from "./types";

export interface LeadsRepository {
  createOrMergeLead(input: CreateLeadInput): Promise<CreateLeadResult>;
  listLeads(params: ListLeadsParams): Promise<PaginatedLeadsResult>;
  getLeadById(id: string): Promise<Lead | null>;
  updateLead(id: string, input: UpdateLeadInput): Promise<Lead | null>;
}

interface LeadRow {
  id: string;
  name: string;
  phone_raw: string;
  phone_normalized: string;
  email: string | null;
  source: LeadSource;
  budget: number | string | null;
  looking_for: string | null;
  status: LeadStatus;
  submission_count: number;
  last_submitted_at: string;
  created_at: string;
  updated_at: string;
  lead_notes?: LeadNoteRow[] | null;
}

interface LeadNoteRow {
  id: string;
  content: string;
  created_at: string;
}

function mapLeadRow(row: LeadRow): Lead {
  const notes: LeadNote[] = (row.lead_notes ?? [])
    .map((n) => ({
      id: n.id,
      content: n.content,
      created_at: n.created_at,
    }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  return {
    id: row.id,
    name: row.name,
    phone: row.phone_normalized,
    phone_raw: row.phone_raw,
    email: row.email,
    source: row.source,
    budget: row.budget === null ? null : Number(row.budget),
    looking_for: row.looking_for,
    status: row.status,
    submission_count: row.submission_count,
    last_submitted_at: row.last_submitted_at,
    notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function formatCursorTimestamp(isoTimestamp: string): string {
  return isoTimestamp.replace(/\+00:00$/, "Z");
}

const LEAD_SELECT_FIELDS =
  "id, name, phone_raw, phone_normalized, email, source, budget, looking_for, status, submission_count, last_submitted_at, created_at, updated_at, lead_notes(id, content, created_at)";

interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

function throwDatabaseError(
  operation: string,
  error: PostgrestLikeError | null,
  clientMessage: string
): never {
  console.error("Supabase database error:", {
    operation,
    code: error?.code ?? null,
    message: error?.message ?? null,
    details: error?.details ?? null,
    hint: error?.hint ?? null,
  });
  throw new ApiError(500, "DATABASE_ERROR", clientMessage);
}

export class SupabaseLeadsRepository implements LeadsRepository {
  async createOrMergeLead(input: CreateLeadInput): Promise<CreateLeadResult> {
    const supabase = getSupabaseClient();

    const existing = await this.findByNormalizedPhone(input.phone);
    if (existing) {
      return this.mergeDuplicateLead(existing, input);
    }

    const { data: inserted, error: insertError } = await supabase
      .from("leads")
      .insert({
        name: input.name,
        phone_raw: input.phone_raw,
        phone_normalized: input.phone,
        email: input.email,
        source: input.source,
        budget: input.budget,
        looking_for: input.looking_for,
        status: "new",
        submission_count: 1,
      })
      .select("id")
      .single();

    if (insertError) {
      // Handle race condition when two concurrent requests submit the same phone number
      if (insertError.code === "23505") {
        const concurrentExisting = await this.findByNormalizedPhone(input.phone);
        if (concurrentExisting) {
          return this.mergeDuplicateLead(concurrentExisting, input);
        }
      }
      throwDatabaseError("createOrMergeLead.insert", insertError, "Failed to create lead.");
    }

    if (input.note) {
      const { error: noteError } = await supabase.from("lead_notes").insert({
        lead_id: inserted.id,
        content: input.note,
      });
      if (noteError) {
        throwDatabaseError(
          "createOrMergeLead.insertNote",
          noteError,
          "Lead created, but failed to save initial note."
        );
      }
    }

    const created = await this.getLeadById(inserted.id);
    if (!created) {
      throw new ApiError(500, "DATABASE_ERROR", "Failed to load created lead.");
    }

    return { lead: created, duplicate: false };
  }

  private async findByNormalizedPhone(phoneNormalized: string): Promise<Lead | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("leads")
      .select(LEAD_SELECT_FIELDS)
      .eq("phone_normalized", phoneNormalized)
      .maybeSingle();

    if (error) {
      throwDatabaseError("findByNormalizedPhone", error, "Failed to check existing leads.");
    }

    return data ? mapLeadRow(data as LeadRow) : null;
  }

  private async mergeDuplicateLead(
    existing: Lead,
    input: CreateLeadInput
  ): Promise<CreateLeadResult> {
    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();

    const patch: Record<string, unknown> = {
      submission_count: existing.submission_count + 1,
      last_submitted_at: nowIso,
      phone_raw: input.phone_raw,
    };

    // Enrich missing fields without overwriting already-captured data
    if (!existing.email && input.email) {
      patch.email = input.email;
    }
    if (existing.budget === null && input.budget !== null) {
      patch.budget = input.budget;
    }
    if (!existing.looking_for && input.looking_for) {
      patch.looking_for = input.looking_for;
    }

    const { error: updateError } = await supabase
      .from("leads")
      .update(patch)
      .eq("id", existing.id);

    if (updateError) {
      throwDatabaseError("mergeDuplicateLead.update", updateError, "Failed to update existing lead.");
    }

    const details: string[] = [`Duplicate submission received via ${input.source}`];
    if (input.looking_for && existing.looking_for && input.looking_for !== existing.looking_for) {
      details.push(`looking_for: "${input.looking_for}"`);
    }
    if (input.note) {
      details.push(`note: "${input.note}"`);
    }

    const { error: noteError } = await supabase.from("lead_notes").insert({
      lead_id: existing.id,
      content: details.join(" | ").slice(0, 2000),
    });

    if (noteError) {
      throwDatabaseError(
        "mergeDuplicateLead.insertNote",
        noteError,
        "Failed to record duplicate submission note."
      );
    }

    const updated = await this.getLeadById(existing.id);
    if (!updated) {
      throw new ApiError(500, "DATABASE_ERROR", "Failed to load updated lead.");
    }

    return { lead: updated, duplicate: true };
  }

  async listLeads(params: ListLeadsParams): Promise<PaginatedLeadsResult> {
    const supabase = getSupabaseClient();

    let dataQuery = supabase
      .from("leads")
      .select(LEAD_SELECT_FIELDS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(params.limit + 1);

    let countQuery = supabase
      .from("leads")
      .select("id", { count: "exact", head: true });

    if (params.status) {
      dataQuery = dataQuery.eq("status", params.status);
      countQuery = countQuery.eq("status", params.status);
    }
    if (params.source) {
      dataQuery = dataQuery.eq("source", params.source);
      countQuery = countQuery.eq("source", params.source);
    }
    if (params.cursor) {
      const ts = formatCursorTimestamp(params.cursor.created_at);
      dataQuery = dataQuery.or(
        `created_at.lt.${ts},and(created_at.eq.${ts},id.lt.${params.cursor.id})`
      );
    }

    const [dataResult, countResult] = await Promise.all([dataQuery, countQuery]);

    if (dataResult.error || countResult.error) {
      throwDatabaseError(
        "listLeads",
        dataResult.error ?? countResult.error,
        "Failed to fetch leads."
      );
    }

    const rows = (dataResult.data ?? []) as LeadRow[];
    const hasMore = rows.length > params.limit;
    const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
    const leads = pageRows.map(mapLeadRow);

    const lastLead = leads.at(-1);
    const nextCursor =
      hasMore && lastLead
        ? encodeCursor({
            created_at: formatCursorTimestamp(lastLead.created_at),
            id: lastLead.id,
          })
        : null;

    return {
      leads,
      next_cursor: nextCursor,
      has_more: hasMore,
      total: countResult.count ?? leads.length,
    };
  }

  async getLeadById(id: string): Promise<Lead | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("leads")
      .select(LEAD_SELECT_FIELDS)
      .eq("id", id)
      .maybeSingle();

    if (error) {
      throwDatabaseError("getLeadById", error, "Failed to fetch lead.");
    }

    return data ? mapLeadRow(data as LeadRow) : null;
  }

  async updateLead(id: string, input: UpdateLeadInput): Promise<Lead | null> {
    const supabase = getSupabaseClient();
    const existing = await this.getLeadById(id);
    if (!existing) {
      return null;
    }

    let statusChanged = false;
    if (input.status !== undefined) {
      const transition = validateStatusTransition(existing.status, input.status);
      statusChanged = transition.changed;
    }

    if (statusChanged && input.status) {
      const { error: updateError } = await supabase
        .from("leads")
        .update({ status: input.status })
        .eq("id", id);

      if (updateError) {
        throwDatabaseError("updateLead.status", updateError, "Failed to update lead status.");
      }
    }

    if (input.note) {
      const { error: noteError } = await supabase.from("lead_notes").insert({
        lead_id: id,
        content: input.note,
      });

      if (noteError) {
        throwDatabaseError("updateLead.insertNote", noteError, "Failed to add lead note.");
      }

      // Touch updated_at even when only adding a note
      if (!statusChanged) {
        const { error: touchError } = await supabase
          .from("leads")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", id);

        if (touchError) {
          throwDatabaseError(
            "updateLead.touchUpdatedAt",
            touchError,
            "Failed to update lead timestamp."
          );
        }
      }
    }

    return this.getLeadById(id);
  }
}

let activeRepository: LeadsRepository = new SupabaseLeadsRepository();

export function getLeadsRepository(): LeadsRepository {
  return activeRepository;
}

export function setLeadsRepository(repo: LeadsRepository): void {
  activeRepository = repo;
}
