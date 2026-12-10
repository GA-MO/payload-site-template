import type { CollectionBeforeChangeHook, CollectionConfig, ImageUploadFormatOptions } from "payload";

// Payload's folder view lists documents only inside a folder — the root shows
// folders and nothing else — and uploads made from a field drawer never carry one.
const INBOX_FOLDER = "Inbox";

const fileNewUploadsIntoInbox: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== "create" || data.folder) return data;

  const existing = await req.payload.find({
    collection: "payload-folders",
    where: { and: [{ name: { equals: INBOX_FOLDER } }, { folder: { exists: false } }] },
    limit: 1,
    depth: 0,
    req,
  });

  const inbox =
    existing.docs[0] ??
    (await req.payload.create({
      collection: "payload-folders",
      data: { name: INBOX_FOLDER, folderType: ["media"] },
      req,
    }));

  return { ...data, folder: inbox.id };
};

const webp85: ImageUploadFormatOptions = { format: "webp", options: { quality: 85 } };

export const Media: CollectionConfig = {
  slug: "media",
  // Payload's grid/card view for uploads lives only in the folder views.
  folders: true,
  admin: {
    group: "System",
  },
  access: {
    read: () => true,
  },
  hooks: {
    beforeChange: [fileNewUploadsIntoInbox],
  },
  fields: [
    {
      name: "alt",
      type: "text",
      required: true,
    },
  ],
  upload: {
    // GIF is already covered by image/*. Sharp-based resize/format only run on
    // image MIME types; video uploads are stored as-is.
    mimeTypes: ["image/*", "video/*"],
    resizeOptions: { width: 2560, height: 2560, fit: "inside", withoutEnlargement: true },
    formatOptions: webp85,
    imageSizes: [
      { name: "thumbnail", width: 400, height: 300, position: "centre", formatOptions: webp85 },
      { name: "card", width: 1024, height: undefined, position: "centre", formatOptions: webp85 },
      { name: "feature", width: 2560, height: undefined, position: "centre", formatOptions: webp85 },
    ],
    adminThumbnail: "thumbnail",
    // Payload's file route sends no Cache-Control. Not `immutable`: a size with
    // both dimensions fixed (thumbnail, `<name>-400x300`) keeps its filename when
    // an editor re-crops and the file is rewritten in place.
    modifyResponseHeaders: ({ headers }) => {
      headers.set("Cache-Control", "public, max-age=604800");
      return headers;
    },
  },
};
