/**
 * TEST DATA for verifying owner-console user isolation (local DB only).
 * Run:   bun prisma/seed-console-test.ts          (seed 3 test companies)
 *        bun prisma/seed-console-test.ts --clean  (remove them again)
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import "../src/lib/env"; // canonical .env

const db = new PrismaClient();

/* Test-only throwaway password for the FAKE accounts this seeder creates in a
 * LOCAL database — never used by real tenants. No fixed password lives in the
 * repo: override via VLX_TEST_PASSWORD, otherwise a random one is generated
 * for this run and printed once. */
const TEST_PASSWORD =
  process.env.VLX_TEST_PASSWORD?.trim() ||
  `Vlx@Test${Math.random().toString(36).slice(2, 8)}A1`;

interface TestStaff { name: string; email: string; role: string; phone: string; temp?: boolean }
interface TestCompany { name: string; city: string; staff: TestStaff[] }

const COMPANIES: TestCompany[] = [
  {
    name: "Velurex HQ (test)",
    city: "Noida",
    staff: [
      { name: "Velurex Admin", email: "hq-admin@test.velurexhms.in", role: "hotel_admin", phone: "+91 90000 00001" },
      { name: "Velurex Desk", email: "hq-desk@test.velurexhms.in", role: "front_desk", phone: "+91 90000 00002" },
    ],
  },
  {
    name: "RK Residency (test)",
    city: "Vrindavan",
    staff: [
      { name: "Anil Sharma", email: "rk-admin@test.velurexhms.in", role: "hotel_admin", phone: "+91 90000 00003" },
      { name: "RK Housekeeper", email: "rk-house@test.velurexhms.in", role: "housekeeping", phone: "+91 90000 00004" },
      { name: "RK Reception", email: "rk-front@test.velurexhms.in", role: "front_desk", phone: "+91 90000 00005", temp: true },
    ],
  },
  {
    name: "Harsh Palace (test)",
    city: "Jaipur",
    staff: [
      { name: "Harsh Admin", email: "hp-admin@test.velurexhms.in", role: "hotel_admin", phone: "+91 90000 00006" },
    ],
  },
];

async function clean() {
  const props = await db.property.findMany({
    where: { name: { in: COMPANIES.map((c) => c.name) } },
    select: { id: true },
  });
  const ids = props.map((p) => p.id);
  await db.staff.deleteMany({ where: { propertyId: { in: ids } } });
  const removed = await db.property.deleteMany({ where: { id: { in: ids } } });
  console.log(`Cleaned ${removed.count} test businesses + their staff.`);
}

async function seed() {
  await clean();
  for (const c of COMPANIES) {
    const prop = await db.property.create({
      data: {
        name: c.name,
        city: c.city,
        subscriptionStatus: "trial",
        trialEndsAt: new Date(Date.now() + 30 * 86400000),
      },
    });
    for (const s of c.staff) {
      await db.staff.create({
        data: {
          propertyId: prop.id,
          name: s.name,
          email: s.email,
          phone: s.phone,
          role: s.role,
          passwordHash: hashPassword(TEST_PASSWORD),
          mustChangePassword: s.temp === true,
        },
      });
    }
    console.log(`${c.name} (${c.city}): ${c.staff.length} staff`);
  }
  console.log("Seed done — login as sujeet@velurexhms.in to verify the console.");
  console.log(`Throwaway test password for the fake accounts above: ${TEST_PASSWORD}`);
}

(process.argv[2] === "--clean" ? clean() : seed())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
