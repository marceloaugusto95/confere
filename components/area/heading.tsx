"use client";

import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  id?: string;
  level?: "h1" | "h2";
  /** What is being shown. When it changes, the button that had the focus is gone. */
  moment: string | number | null;
  className?: string;
  children: ReactNode;
};

/** Receives the focus when another thing takes its place on the page, so the keyboard goes on from there. */
export function Heading({
  id,
  level: Tag = "h1",
  moment,
  className,
  children,
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(moment);

  useEffect(() => {
    if (shown.current === moment) return;
    shown.current = moment;
    heading.current?.focus({ preventScroll: true });
  }, [moment]);

  return (
    <Tag id={id} ref={heading} tabIndex={-1} className={className}>
      {children}
    </Tag>
  );
}
