import { NextRequest } from "next/server";
import { POST as registerEmailPost } from "@/app/api/auth/register/email/route";
import { POST as registerPhonePost } from "@/app/api/auth/register/phone/route";

export async function POST(req: NextRequest) {
  const cloned = req.clone();
  const body = await cloned.json().catch(() => ({}));
  if (body?.method === "phone" || (body?.phoneNumber && !body?.email)) {
    return registerPhonePost(req);
  }
  return registerEmailPost(req);
}
