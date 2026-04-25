import path from "node:path";
import { defineConfig } from "prisma/config";
import { configDotenv } from "dotenv";

// Load .env.local when running Prisma CLI
configDotenv({ path: path.resolve(process.cwd(), ".env.local") });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
});
