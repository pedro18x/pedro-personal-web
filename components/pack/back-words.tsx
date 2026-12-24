import { ArrowLeft } from "lucide-react";

/** "Back to the cards" once the pack has been opened (the layout marks that before the first paint), "to the pack" until then. */
export function BackWords() {
  return (
    <>
      <ArrowLeft size={15} aria-hidden="true" />
      <span>
        Back
        <span className="max-sm:sr-only">
          {" to the "}
          <span className="hidden [html[data-pack-out]_&]:inline">cards</span>
          <span className="[html[data-pack-out]_&]:hidden">pack</span>
        </span>
      </span>
    </>
  );
}
