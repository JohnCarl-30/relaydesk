import { NextResponse } from "next/server";
import { z } from "zod";
import { emitTicketEvent } from "@/inngest/emit";
import { staffReplied } from "@/inngest/events";
import { readBody } from "@/lib/api";
import { getBusiness, latestStaffMessage, replyToTicket } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { notifyCustomerReply } from "@/lib/notify";

/** A reply is saved, shown in the widget and emailed, so it has a length a person would write. */
const Reply = z.string().trim().min(1, "write a reply first").max(10_000);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const staff = await currentStaff();
  if (!staff) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const body = await readBody(request, z.object({ body: Reply }));
  if ("error" in body) return body.error;
  const text = body.data.body;
  const ticket = replyToTicket(staff.business_id, id, text, staff.name);
  if (!ticket) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  // No await since replyToTicket, so this is the reply it just saved.
  const messageId = latestStaffMessage(ticket.conversation_id)!.id;
  const businessName = getBusiness(staff.business_id)?.name ?? staff.business_id;
  emitTicketEvent(
    () => staffReplied.create({ businessId: staff.business_id, ticketId: ticket.id, messageId }),
    () => notifyCustomerReply({ businessId: staff.business_id, businessName, ticket, body: text }),
  );
  return NextResponse.json({ ticket });
}
