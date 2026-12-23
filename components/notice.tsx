import type { ReactNode } from "react";
import { Landing } from "@/components/landing";

type Props = { title: string; text: string; children?: ReactNode };

/** For when there is only one thing to say on the page. */
export function Notice({ title, text, children }: Props) {
  return (
    <div className="flex max-w-lg flex-col items-start gap-4 py-16 sm:py-24">
      <Landing
        as="h1"
        className="font-mono text-3xl font-semibold tracking-tight sm:text-4xl"
      >
        {title}
      </Landing>
      <p className="text-lg text-soft">{text}</p>
      {children}
    </div>
  );
}
