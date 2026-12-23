import type { ReactNode } from "react";
import { Document, paperViewport } from "@/components/document";
import { HOME } from "@/lib/i18n";

export const viewport = paperViewport;

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return (
    <Document lang="en" addresses={HOME}>
      {children}
    </Document>
  );
}
