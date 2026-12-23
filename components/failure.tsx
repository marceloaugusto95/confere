"use client";

import { createContext, type ReactNode, useContext } from "react";
import { Button } from "@/components/button";
import { Notice } from "@/components/notice";

type Text = { title: string; text: string; retry: string };

/** Error pages run in the browser. This spares them the texts of the whole site. */
const Context = createContext<Text | null>(null);

export function FailureText({
  value,
  children,
}: {
  value: Text;
  children: ReactNode;
}) {
  return <Context value={value}>{children}</Context>;
}

export function Failure({ retry }: { retry: () => void }) {
  const t = useContext(Context)!;
  return (
    <Notice title={t.title} text={t.text}>
      <Button onClick={() => retry()}>{t.retry}</Button>
    </Notice>
  );
}
