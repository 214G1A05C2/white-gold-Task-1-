export const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "closed_won",
  "closed_lost",
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_SOURCES = [
  "website",
  "instagram",
  "facebook",
  "phone",
  "referral",
] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];

export interface LeadNote {
  id: string;
  content: string;
  created_at: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  phone_raw: string;
  email: string | null;
  source: LeadSource;
  budget: number | null;
  looking_for: string | null;
  status: LeadStatus;
  submission_count: number;
  last_submitted_at: string;
  notes: LeadNote[];
  created_at: string;
  updated_at: string;
}

export interface CreateLeadInput {
  name: string;
  phone: string;
  phone_raw: string;
  email: string | null;
  source: LeadSource;
  budget: number | null;
  looking_for: string | null;
  note: string | null;
}

export interface CreateLeadResult {
  lead: Lead;
  duplicate: boolean;
}

export interface ListLeadsParams {
  status?: LeadStatus;
  source?: LeadSource;
  limit: number;
  cursor?: {
    created_at: string;
    id: string;
  };
}

export interface PaginatedLeadsResult {
  leads: Lead[];
  next_cursor: string | null;
  has_more: boolean;
  total: number;
}

export interface UpdateLeadInput {
  status?: LeadStatus;
  note?: string;
}
