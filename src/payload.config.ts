import path from "path";
import { fileURLToPath } from "url";
import { buildConfig } from "payload";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import sharp from "sharp";

import { Media } from "./collections/Media";
import { Users } from "./collections/Users";
import { migrations } from "./migrations";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

export default buildConfig({
  // Empty so Payload uses relative URLs (recommended for Next-integrated apps).
  // A non-empty serverURL is auto-pushed into `csrf`, and Payload's cookie CSRF
  // check then rejects admin RSC requests (which reach the app behind a proxy
  // without Origin/Sec-Fetch-Site headers) — breaking cookie login. The public
  // site URL for sitemap/robots/og comes from SERVER_URL at runtime (src/lib/site.ts).
  serverURL: "",
  admin: {
    user: Users.slug,
    theme: "light",
    components: {
      afterNavLinks: ["@/components/admin/ManualNavLink#ManualNavLink"],
      views: {
        manual: {
          Component: "@/components/admin/ManualView#ManualView",
          path: "/manual",
        },
      },
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [Media, Users],
  globals: [],
  upload: {
    limits: { fileSize: 20_000_000 },
    abortOnLimit: true,
    responseOnLimit: "File is larger than the 20MB limit — please upload a smaller file.",
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || "",
  typescript: {
    outputFile: path.resolve(dirname, "payload-types.ts"),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URI || "",
    },
    prodMigrations: migrations,
  }),
  sharp,
});
