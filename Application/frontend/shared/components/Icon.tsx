/** An icon is a CSS mask, as in the design build: `.ic.i-<name>` carries the
 *  shape and `currentColor` paints it, so an icon inherits the colour of
 *  whatever it sits in without a second stylesheet rule per context. */
export type IconName =
  | "updown"
  | "target"
  | "bulb"
  | "book"
  | "chat"
  | "clipboard"
  | "bell"
  | "search"
  | "file"
  | "record"
  | "x"
  | "send"
  | "grid"
  | "logout"
  | "extract"
  | "sync"
  | "prev"
  | "next";

export function Icon({ name, flip }: { name: IconName; flip?: boolean }) {
  return (
    <span className={`ic i-${name}${flip ? " flip" : ""}`} aria-hidden="true" />
  );
}
