import crypto from "node:crypto";
import { encodeCursor } from "@/lib/pagination";
import { validateStatusTransition } from "@/lib/status";
import type { LeadsRepository } from "@/lib/leads-repository";
import type {
  CreateLeadInput,
  CreateLeadResult,
  Lead,
  ListLeadsParams,
  PaginatedLeadsResult,
  UpdateLeadInput,
} from "@/lib/types";

export class InMemoryLeadsRepository implements LeadsRepository {
  private leads: Lead[] = [];
  private tick = 0;

  private nextTimestamp(): string {
    this.tick += 1;
    const baseMs = Date.UTC(2026, 11, 1, 12, 0, 0, 0);
    return new Date(baseMs + this.tick * 1000).toISOString();
  }

  seed(lead: Lead): void {
    this.leads.push(structuredClone(lead));
  }

  async createOrMergeLead(input: CreateLeadInput): Promise<CreateLeadResult> {
    const existingIndex = this.leads.findIndex((l) => l.phone === input.phone);
    const now = this.nextTimestamp();

    if (existingIndex !== -1) {
      const existing = this.leads[existingIndex];
      const details: string[] = [`Duplicate submission received via ${input.source}`];
      if (input.looking_for && existing.looking_for && input.looking_for !== existing.looking_for) {
        details.push(`looking_for: "${input.looking_for}"`);
      }
      if (input.note) {
        details.push(`note: "${input.note}"`);
      }

      const updated: Lead = {
        ...existing,
        phone_raw: input.phone_raw,
        email: existing.email ?? input.email,
        budget: existing.budget ?? input.budget,
        looking_for: existing.looking_for ?? input.looking_for,
        submission_count: existing.submission_count + 1,
        last_submitted_at: now,
        updated_at: now,
        notes: [
          ...existing.notes,
          {
            id: crypto.randomUUID(),
            content: details.join(" | ").slice(0, 2000),
            created_at: now,
          },
        ],
      };

      this.leads[existingIndex] = updated;
      return { lead: structuredClone(updated), duplicate: true };
    }

    const newLead: Lead = {
      id: crypto.randomUUID(),
      name: input.name,
      phone: input.phone,
      phone_raw: input.phone_raw,
      email: input.email,
      source: input.source,
      budget: input.budget,
      looking_for: input.looking_for,
      status: "new",
      submission_count: 1,
      last_submitted_at: now,
      notes: input.note
        ? [
            {
              id: crypto.randomUUID(),
              content: input.note,
              created_at: now,
            },
          ]
        : [],
      created_at: now,
      updated_at: now,
    };

    this.leads.push(newLead);
    return { lead: structuredClone(newLead), duplicate: false };
  }

  async listLeads(params: ListLeadsParams): Promise<PaginatedLeadsResult> {
    const filtered = this.leads
      .filter((lead) => {
        if (params.status && lead.status !== params.status) return false;
        if (params.source && lead.source !== params.source) return false;
        return true;
      })
      .sort((a, b) => {
        const cmp = b.created_at.localeCompare(a.created_at);
        return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
      });

    const total = filtered.length;

    const afterCursor = params.cursor
      ? filtered.filter((lead) => {
          const cmp = lead.created_at.localeCompare(params.cursor!.created_at);
          return cmp < 0 || (cmp === 0 && lead.id.localeCompare(params.cursor!.id) < 0);
        })
      : filtered;

    const hasMore = afterCursor.length > params.limit;
    const pageLeads = afterCursor.slice(0, params.limit).map((l) => structuredClone(l));
    const lastLead = pageLeads.at(-1);

    return {
      leads: pageLeads,
      next_cursor:
        hasMore && lastLead
          ? encodeCursor({ created_at: lastLead.created_at, id: lastLead.id })
          : null,
      has_more: hasMore,
      total,
    };
  }

  async getLeadById(id: string): Promise<Lead | null> {
    const found = this.leads.find((l) => l.id === id);
    return found ? structuredClone(found) : null;
  }

  async updateLead(id: string, input: UpdateLeadInput): Promise<Lead | null> {
    const idx = this.leads.findIndex((l) => l.id === id);
    if (idx === -1) return null;

    const existing = this.leads[idx];
    let nextStatus = existing.status;
    let changed = false;

    if (input.status !== undefined) {
      const transition = validateStatusTransition(existing.status, input.status);
      changed = transition.changed;
      nextStatus = input.status;
    }

    const now = this.nextTimestamp();
    const notes = [...existing.notes];
    if (input.note) {
      notes.push({
        id: crypto.randomUUID(),
        content: input.note,
        created_at: now,
      });
    }

    const updated: Lead = {
      ...existing,
      status: nextStatus,
      notes,
      updated_at: changed || input.note ? now : existing.updated_at,
    };

    this.leads[idx] = updated;
    return structuredClone(updated);
  }
}
