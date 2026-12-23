"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "@/components/button";

type Props = Omit<ButtonProps, "isBusy" | "type"> & {
  /** Takes the place of the label while the server answers. */
  busy: ReactNode;
};

/** Sends the form around it, once. Without JavaScript, it is a common button. */
export function Submit({ busy, children, name, value, ...rest }: Props) {
  const { pending, data } = useFormStatus();
  // A form can have several buttons, and only the one that was pressed says so.
  const isMine = pending && (!name || data.get(name) === value);
  return (
    <Button
      {...rest}
      type="submit"
      name={name}
      value={value}
      isBusy={isMine}
      aria-disabled={pending || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      {isMine ? busy : children}
    </Button>
  );
}
