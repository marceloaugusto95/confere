"use client";

import Form from "next/form";
import { type ComponentProps, useEffect, useRef } from "react";

type Props = ComponentProps<typeof Form> & {
  /** What the page shows, by the name of each field. */
  shown: Record<string, string>;
};

/**
 * A search that goes to the address of the page. The page changes without the form
 * starting again, so the fields have to follow it when the visitor goes back.
 */
export function SearchForm({ shown, ...rest }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const last = useRef(shown);
  useEffect(() => {
    // The first page brings the fields filled in, and somebody may already be typing.
    if (last.current === shown) return;
    last.current = shown;
    for (const [name, value] of Object.entries(shown)) {
      const field = form.current?.elements.namedItem(name);
      if (field && "value" in field) field.value = value;
    }
  }, [shown]);
  return (
    <Form
      {...rest}
      ref={form}
      prefetch={false}
      role="search"
      className="flex flex-wrap items-end gap-3"
    />
  );
}
