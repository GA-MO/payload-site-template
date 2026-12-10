import path from "path";
import { fileURLToPath } from "url";
import { buildConfig } from "payload";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { nodemailerAdapter } from "@payloadcms/email-nodemailer";
import { seoPlugin } from "@payloadcms/plugin-seo";
import sharp from "sharp";

import { Media } from "./collections/Media";
import { Users } from "./collections/Users";
import { HomePage } from "./globals/HomePage";
import { PAGE_DESCRIPTIONS, pageDescription } from "./lib/page-description";
import { SITE_TITLE } from "./lib/site";
import { smtpSettings } from "./lib/smtp";
import { migrations } from "./migrations";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);
const smtp = smtpSettings(process.env);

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
  globals: [HomePage],
  upload: {
    limits: { fileSize: 20_000_000 },
    abortOnLimit: true,
    responseOnLimit: "File is larger than the 20MB limit — please upload a smaller file.",
  },
  editor: lexicalEditor(),
  // skipVerify: the adapter otherwise dials SMTP at boot, so an unreachable host
  // would stop the app starting. A bad credential surfaces on send instead.
  email: smtp
    ? nodemailerAdapter({
        defaultFromAddress: smtp.from,
        defaultFromName: SITE_TITLE,
        skipVerify: true,
        transportOptions: { host: smtp.host, port: smtp.port, secure: smtp.secure, auth: smtp.auth },
      })
    : undefined,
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
  plugins: [
    seoPlugin({
      globals: Object.keys(PAGE_DESCRIPTIONS),
      uploadsCollection: "media",
      tabbedUI: true,
      generateDescription: ({ globalSlug }) => pageDescription(globalSlug),
    }),
  ],
  sharp,
});
