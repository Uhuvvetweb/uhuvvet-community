import sql from "@/lib/db";
import { NextResponse, type NextRequest } from "next/server";
import webpush, { type PushSubscription } from "web-push";

webpush.setVapidDetails(
  "https://vibe.ambe.dev",
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY as string,
  process.env.VAPID_PRIVATE_KEY as string,
);

export async function POST(request: NextRequest) {
  const { subscription, userid } = (await request.json()) as {
    subscription: PushSubscription;
    userid: string;
  };

  if (!subscription || !userid) {
    return NextResponse.json(
      { error: "Missing subscription or userid" },
      { status: 400 },
    );
  }

  try {
    const existingUser = await sql("SELECT id FROM users WHERE id = $1", [
      userid,
    ]);

    if (existingUser.length === 0) {
      // Create a basic user record if it doesn't exist
      await sql(
        "INSERT INTO users (id, name, username) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING",
        [userid, "User", `user_${userid.slice(-8)}`],
      );
    }

    await sql(
      "INSERT INTO subscriptions (subscription, userid) VALUES ($1, $2) ON CONFLICT (userid) DO UPDATE SET subscription = excluded.subscription",
      [JSON.stringify(subscription), userid],
    );

    return NextResponse.json("OK");
  } catch (error) {
    console.error("Push subscription error:", error);
    return NextResponse.json(
      { error: "Failed to save subscription" },
      { status: 500 },
    );
  }
}
