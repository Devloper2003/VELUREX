/**
 * Velurex HMS — Owner access fix (idempotent, safe to re-run).
 * Run: bun prisma/fix-owner-access.ts
 *
 * Ensures sujeet@velurexhms.in exists as an ACTIVE software_owner with a
 * known password and no forced-reset / 2FA blockers, then verifies the
 * stored hash with the same verifyPassword() the login route uses.
 *
 * Security: the password is NEVER stored in this file. Set it via the
 * OWNER_PASSWORD environment variable; if unset, a strong random password
 * is generated and printed once — save it immediately.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword, verifyPassword } from "../src/lib/password";
import "../src/lib/env"; // canonical .env

const db = new PrismaClient();

const OWNER = {
  name: "Sujeet Sharma",
  email: "sujeet@velurexhms.in",
};

async function main() {
  const password = process.env.OWNER_PASSWORD?.trim() || randomBytes(12).toString("base64url");
  const source = process.env.OWNER_PASSWORD?.trim() ? "OWNER_PASSWORD env" : "auto-generated (save it now)";

  const data = {
    name: OWNER.name,
    email: OWNER.email,
    passwordHash: hashPassword(password),
    role: "software_owner",
    active: true,
    isDemo: false,
    mustChangePassword: false, // instant access — no forced reset screen
    totpEnabled: false,
    totpSecret: null as string | null,
    totpRecoveryCodes: null as string | null,
  };

  const owner = await db.platformUser.upsert({
    where: { email: OWNER.email },
    update: data,
    create: data,
  });

  // Verify with the exact function the login route uses
  const ok = verifyPassword(password, owner.passwordHash);
  const check = await db.platformUser.findUnique({ where: { email: OWNER.email } });

  console.log("──────────────────────────────────────────────");
  console.log(`Email              : ${check?.email}`);
  console.log(`Role               : ${check?.role}`);
  console.log(`Active             : ${check?.active}`);
  console.log(`mustChangePassword : ${check?.mustChangePassword}`);
  console.log(`totpEnabled        : ${check?.totpEnabled}`);
  console.log(`Password verify    : ${ok ? "OK" : "FAILED"}`);
  console.log(`Password           : ${password}`);
  console.log(`Password source    : ${source}`);
  console.log("──────────────────────────────────────────────");
  if (!ok) process.exit(1);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
