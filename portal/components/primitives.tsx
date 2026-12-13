import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * The page shell. One width for every page, so the grid never breaks.
 */
export function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-[1400px]", className)} {...props} />;
}

/**
 * The measure: the width of a line of prose. Two widths and no more — a
 * narrow one for a note, the standard one for a paragraph.
 */
export function Measure({
  size = "prose",
  as: Tag = "p",
  className,
  children,
}: {
  size?: "prose" | "narrow";
  as?: React.ElementType;
  className?: string;
  children?: React.ReactNode;
}) {
  const Component = Tag as React.ElementType;
  return (
    <Component className={cn(size === "narrow" ? "max-w-xs" : "max-w-prose", className)}>
      {children}
    </Component>
  );
}
