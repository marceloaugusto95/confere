import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Document, paperViewport } from "@/components/document";
import { dictionaryOf } from "@/lib/i18n";
import { readLang } from "@/lib/visit";

export const viewport = paperViewport;

/** These pages belong to one visitor and last a day, so search engines have no use for them. */
export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = dictionaryOf(await readLang()).site;
  return {
    title: { default: title, template: "%s · Confere" },
    description,
    robots: { index: false, follow: false },
  };
}

export default async function VisitLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <Document lang={await readLang()}>{children}</Document>;
}
