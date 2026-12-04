import type { ImgHTMLAttributes } from "react";

const rideHistoryArtwork = {
  src: "/rides/icons/my-rides-160.webp",
  srcSet: "/rides/icons/my-rides-160.webp 160w, /rides/icons/my-rides-256.webp 256w",
} as const;

type RideIconProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "alt" | "src" | "srcSet">;

export function RideHistoryIcon({ sizes = "54px", ...props }: RideIconProps) {
  return (
    <img
      alt=""
      aria-hidden="true"
      decoding="async"
      draggable="false"
      loading="eager"
      sizes={sizes}
      src={rideHistoryArtwork.src}
      srcSet={rideHistoryArtwork.srcSet}
      {...props}
    />
  );
}
