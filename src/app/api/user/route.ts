import sql from "@/lib/db";
import { User } from "@/lib/types";
import { auth } from "@clerk/nextjs";
import { nanoid } from "nanoid";

export const runtime = "edge";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const username = searchParams.get("username");
  const { userId: currentUserId } = auth();

  // Username kontrolü
  if (
    !username ||
    username === "null" ||
    username === "undefined" ||
    username.trim() === ""
  ) {
    return new Response(JSON.stringify({ error: "Invalid username" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let user: User | null = null;

  try {
    // Önce username ile ara, bulamazsan ID ile ara
    let userResult = await sql(
      `SELECT users.id, users.image, users.bio, users.username, users.name,
              COALESCE(COUNT(follower_relation.following), 0) AS followers,
              COALESCE((SELECT COUNT(*) FROM follower_relation WHERE follower = $2 AND following = users.id), 0) AS followedbyuser,
              COALESCE((SELECT COUNT(*) FROM follower_relation WHERE following = $2 AND follower = users.id), 0) AS followsuser
       FROM users
       LEFT JOIN follower_relation
         ON follower_relation.following = users.id
       WHERE users.username = $1
       GROUP BY users.id, users.image, users.bio, users.username, users.name`,
      [username, currentUserId],
    );

    // Eğer username ile bulamazsan, ID ile ara
    if (!userResult || userResult.length === 0) {
      userResult = await sql(
        `SELECT users.id, users.image, users.bio, users.username, users.name,
                COALESCE(COUNT(follower_relation.following), 0) AS followers,
                COALESCE((SELECT COUNT(*) FROM follower_relation WHERE follower = $2 AND following = users.id), 0) AS followedbyuser,
                COALESCE((SELECT COUNT(*) FROM follower_relation WHERE following = $2 AND follower = users.id), 0) AS followsuser
         FROM users
         LEFT JOIN follower_relation
           ON follower_relation.following = users.id
         WHERE users.id = $1
         GROUP BY users.id, users.image, users.bio, users.username, users.name`,
        [username, currentUserId],
      );
    }

    if (userResult && userResult.length > 0) {
      user = userResult[0] as User;
    }
  } catch (error) {
    console.error("Database error:", error);
    return new Response(JSON.stringify({ error: "Database error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!user) {
    return new Response(JSON.stringify({ error: "User not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify(user), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      data: {
        id: string;
        first_name: string;
        last_name: string;
        email_addresses: [{ email_address: string }];
        image_url: string;
        username: string;
      };
    };

    let username = body.data.username;
    const name = [];

    body.data.first_name && name.push(body.data.first_name);
    body.data.last_name && name.push(body.data.last_name);

    if (!name.length) {
      name.push(body.data.email_addresses[0].email_address.split("@")[0]);
    }

    if (!username) {
      username = (
        body.data.email_addresses[0].email_address.split("@")[0] + nanoid(4)
      ).toLowerCase();
    }

    // Username'in geçerli olduğundan emin ol
    username = username.toLowerCase().replace(/[^a-z0-9_]/g, "");

    // Aynı username varsa, sonuna random sayı ekle
    const existingUser = await sql("SELECT id FROM users WHERE username = $1", [
      username,
    ]);
    if (existingUser.length > 0) {
      username = username + nanoid(4);
    }

    await sql(
      `INSERT INTO "users" (id, name, email, image, username)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         email = EXCLUDED.email,
         image = EXCLUDED.image,
         username = COALESCE(NULLIF(users.username, ''), EXCLUDED.username)`,
      [
        body.data.id,
        name.join(" "),
        body.data.email_addresses[0].email_address,
        body.data.image_url,
        username,
      ],
    );

    return new Response("OK", { status: 201 });
  } catch (error) {
    console.error("User creation error:", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}
