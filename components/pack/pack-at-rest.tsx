import { forwardRef, type ComponentPropsWithoutRef } from "react";

/** The sealed pack at rest, as a picture. */
export const PackAtRest = forwardRef<
  HTMLImageElement,
  Omit<ComponentPropsWithoutRef<"img">, "src" | "srcSet" | "alt">
>(function PackAtRest(props, ref) {
  return (
    <picture className="contents">
      <source type="image/avif" srcSet="/pack-rest@2x.avif" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={ref} src="/pack-rest.webp" alt="" {...props} />
    </picture>
  );
});
