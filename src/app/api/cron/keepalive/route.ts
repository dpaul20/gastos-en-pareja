import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export const dynamic = "force-dynamic";

// Supabase free-tier projects pause after a period without database activity,
// which removes their DNS record and takes the whole app down. A Vercel cron
// (see vercel.json) hits this route daily so the project never goes idle.
// It only runs the same read the anon key already allows publicly.
//
// Vercel serverless functions occasionally fail to resolve Supabase's DNS on
// cold starts. We retry up to 3 times with exponential backoff so a single
// transient ENOTFOUND doesn't silently skip the keepalive ping.
export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const MAX_ATTEMPTS = 3;
  let lastMessage = "";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) {
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }

    const { error } = await supabase
      .from("expense_categories")
      .select("id")
      .is("couple_id", null)
      .limit(1);

    if (!error) {
      return NextResponse.json({ ok: true, attempt });
    }

    lastMessage = error.message;
    console.warn(`Supabase keepalive attempt ${attempt}/${MAX_ATTEMPTS} failed:`, lastMessage);
  }

  console.error("Supabase keepalive failed after all retries:", lastMessage);
  return NextResponse.json({ ok: false }, { status: 502 });
}
