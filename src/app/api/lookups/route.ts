import { NextResponse } from "next/server";
import { z } from "zod";
import { demoReadOnly, readBody, unauthorized } from "@/lib/api";
import { currentStaff } from "@/lib/auth";
import { isPublicDemo, setSetting } from "@/lib/db";
import { Lookups, LOOKUPS_SETTING } from "@/lib/lookups";

/** Replaces the business's lookups: what its chat may read from the business's own system. */
export async function PUT(request: Request) {
  const staff = await currentStaff();
  if (!staff) return unauthorized();
  // The demo login is public, and a lookup makes the server fetch an address.
  if (isPublicDemo(staff)) return demoReadOnly();
  const body = await readBody(request, z.object({ lookups: Lookups }));
  if ("error" in body) return body.error;
  await setSetting(staff.business_id, LOOKUPS_SETTING, JSON.stringify(body.data.lookups));
  return NextResponse.json({ lookups: body.data.lookups.length });
}
