import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { ApiError, handleRouteError } from "@/lib/errors";
import { getLeadsRepository } from "@/lib/leads-repository";
import { parseLeadId, parsePatchLeadBody } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    authenticateRequest(request);
    const { id } = await context.params;
    const leadId = parseLeadId(id);

    const lead = await getLeadsRepository().getLeadById(leadId);
    if (!lead) {
      throw new ApiError(404, "NOT_FOUND", `Lead '${leadId}' was not found.`);
    }

    return NextResponse.json({ data: lead }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    authenticateRequest(request);
    const { id } = await context.params;
    const leadId = parseLeadId(id);

    const body = await request.json();
    const input = parsePatchLeadBody(body);

    const updated = await getLeadsRepository().updateLead(leadId, input);
    if (!updated) {
      throw new ApiError(404, "NOT_FOUND", `Lead '${leadId}' was not found.`);
    }

    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
