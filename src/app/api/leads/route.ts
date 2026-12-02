import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { handleRouteError } from "@/lib/errors";
import { getLeadsRepository } from "@/lib/leads-repository";
import { parseCreateLeadBody, parseListLeadsQuery } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    authenticateRequest(request);
    const body = await request.json();
    const input = parseCreateLeadBody(body);
    const { lead, duplicate } = await getLeadsRepository().createOrMergeLead(input);

    return NextResponse.json(
      {
        data: lead,
        duplicate,
        message: duplicate
          ? "Duplicate lead matched by phone number; existing record updated and submission logged."
          : "Lead created successfully.",
      },
      { status: duplicate ? 200 : 201 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    authenticateRequest(request);
    const params = parseListLeadsQuery(request.nextUrl.searchParams);
    const result = await getLeadsRepository().listLeads(params);

    return NextResponse.json(
      {
        data: result.leads,
        pagination: {
          limit: params.limit,
          next_cursor: result.next_cursor,
          has_more: result.has_more,
          total: result.total,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
