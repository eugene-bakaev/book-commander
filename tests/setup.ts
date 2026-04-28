import { execSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";

beforeAll(() => {
  execSync("pnpm dotenv -e .env.test -- prisma migrate deploy", { stdio: "inherit" });
});

beforeEach(async () => {
  await prisma.$transaction([
    prisma.bookingProcedure.deleteMany(),
    prisma.booking.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.procedure.deleteMany(),
    prisma.session.deleteMany(),
    prisma.account.deleteMany(),
    prisma.workspaceMembership.deleteMany(),
    prisma.user.deleteMany(),
    prisma.workspace.deleteMany(),
    prisma.verificationToken.deleteMany(),
  ]);
});

afterAll(async () => {
  await prisma.$disconnect();
});
