import { PrismaClient } from "@prisma/client";
import { hashPassword } from "/home/z/projects/VElurex/repo/src/lib/password";
const db = new PrismaClient();
const url = process.env.DATABASE_URL ?? "";
if (!url.includes("127.0.0.1:5432") && !url.includes("localhost:5432")) { console.error("not local"); process.exit(1); }
async function main() {
  await db.platformUser.upsert({
    where: { email: "platform@test.com" },
    update: { role: "software_owner", active: true, mustChangePassword: false },
    create: { name: "Velurex Platform Owner", email: "platform@test.com", passwordHash: hashPassword("Platform@1234"), role: "software_owner", active: true },
  });
  console.log("platform user ready — platform@test.com / Platform@1234");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
