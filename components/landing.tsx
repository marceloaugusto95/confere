"use client";

import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  as: "h1" | "h2" | "p";
  id?: string;
  /** What is being shown. When it changes, the reading goes on from here. */
  moment?: number | string | null;
  /** Something that just happened, to be read as soon as it appears. */
  isNews?: boolean;
  className?: string;
  children: ReactNode;
};

/** The first one that wants the focus has it. The browser takes care of the first page. */
let isTaken = true;

/**
 * Receives the focus when what had it is gone, or when something else takes its
 * place here, so the keyboard and the screen reader go on from this point.
 */
export function Landing({
  as: Tag,
  id,
  moment,
  isNews = false,
  className,
  children,
}: Props) {
  const place = useRef<HTMLHeadingElement & HTMLParagraphElement>(null);
  const shown = useRef(isNews ? undefined : moment);

  // After every change of the page, because it may also take the focus away without changing this part.
  useEffect(() => {
    const isOther = shown.current !== moment;
    shown.current = moment;
    if (!isTaken && (isOther || document.activeElement === document.body)) {
      isTaken = true;
      place.current?.focus({ preventScroll: true });
    }
    queueMicrotask(() => {
      isTaken = false;
    });
  });

  return (
    <Tag id={id} ref={place} tabIndex={-1} className={className}>
      {children}
    </Tag>
  );
}
