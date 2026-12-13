import { hash } from "bcryptjs";
import type { PoolClient } from "pg";
import { pool } from "../config/db";

interface SeedUser {
  username: string;
  email: string;
  fullName: string;
  roleCode: string;
  password: string;
}

async function seedUser(client: PoolClient, user: SeedUser): Promise<void> {
  if (user.password.length < 12) {
    throw new Error(`${user.username} seed password must be at least 12 characters`);
  }

  const role = await client.query<{ id: number }>(
    "SELECT id FROM roles WHERE code = $1",
    [user.roleCode],
  );
  if (!role.rows[0]) {
    throw new Error(
      `Role "${user.roleCode}" was not found. Run be/migrations/001_rbac_core.sql and be/migrations/002_module_savings.sql first.`,
    );
  }

  const passwordHash = await hash(user.password, 12);
  const savedUser = await client.query<{ id: number }>(
    `INSERT INTO users (username, email, password_hash, full_name, is_active)
     VALUES ($1, $2, $3, $4, TRUE)
     ON CONFLICT (username) DO UPDATE
       SET email = EXCLUDED.email,
           password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           is_active = TRUE,
           updated_at = NOW()
     RETURNING id`,
    [user.username, user.email, passwordHash, user.fullName],
  );
  const savedUserId = savedUser.rows[0]?.id;
  if (!savedUserId) {
    throw new Error(`Failed to save seeded user "${user.username}"`);
  }
  await client.query(
    `INSERT INTO user_roles (user_id, role_id)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [savedUserId, role.rows[0].id],
  );
}

async function seedUsers(): Promise<void> {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const bendaharaPassword = process.env.SEED_BENDAHARA_PASSWORD;
  if (!adminPassword || !bendaharaPassword) {
    throw new Error(
      "Set SEED_ADMIN_PASSWORD and SEED_BENDAHARA_PASSWORD in the backend .env file before seeding",
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await seedUser(client, {
      username: "admin",
      email: "admin@school.local",
      fullName: "Administrator Sekolah",
      roleCode: "superadmin",
      password: adminPassword,
    });
    await seedUser(client, {
      username: "bendahara",
      email: "bendahara@school.local",
      fullName: "Bendahara Sekolah",
      roleCode: "bendahara",
      password: bendaharaPassword,
    });
    await client.query("COMMIT");
    console.log("Seeded users: admin (superadmin), bendahara (bendahara)");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seedUsers().catch((error: unknown) => {
  console.error("Failed to seed test users:", error);
  process.exitCode = 1;
});
