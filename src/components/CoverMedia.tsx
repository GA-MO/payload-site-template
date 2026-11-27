import Image from "next/image";
import { cn } from "@/lib/cn";
import { MEDIA_BLUR, toMediaPath } from "@/lib/media";
import type { Media } from "@/payload-types";

type Props = {
  media: Media;
  className?: string;
  alt?: string;
  preferSize?: "thumbnail" | "card" | "feature";
};

export function CoverMedia({ media, className, alt, preferSize = "card" }: Props) {
  const isVideo = media.mimeType?.startsWith("video/") ?? false;

  if (isVideo) {
    if (!media.url) return null;
    return (
      <video
        src={media.url}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }

  const sized = media.sizes?.[preferSize];
  const url = sized?.url ?? media.url;
  const width = sized?.width ?? media.width;
  const height = sized?.height ?? media.height;
  if (!url || !width || !height) return null;

  return (
    <Image
      src={toMediaPath(url)}
      alt={alt ?? media.alt ?? ""}
      width={width}
      height={height}
      placeholder="blur"
      blurDataURL={MEDIA_BLUR}
      className={cn("h-full w-full object-cover", className)}
    />
  );
}
