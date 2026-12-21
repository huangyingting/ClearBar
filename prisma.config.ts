import { defineConfig, env } from 'prisma/config';

// The Prisma CLI is used only to generate the client and to introspect
// (npm run prisma:pull). Migrations are the application's own (server/db/migrations.ts).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: env('DATABASE_URL') },
});
