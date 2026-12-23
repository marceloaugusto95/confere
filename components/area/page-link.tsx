"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

/** The next page only appears when the server answers. Until then, the link shows that it was heard. */
export function PageLink({ children, ...rest }: ComponentProps<typeof Link>) {
  return (
    <Link prefetch={false} {...rest}>
      <Waiting />
      {children}
    </Link>
  );
}

function Waiting() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`absolute inset-x-0 bottom-0 h-1 bg-stamp transition-opacity delay-100 ${pending ? "animate-pulse opacity-100" : "opacity-0"}`}
    />
  );
}
