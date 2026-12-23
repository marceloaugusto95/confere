import { redirect } from "next/navigation";
import { addressOf, readVisit } from "@/lib/visit";

/** The address of an area without a person. Most of the work is done by the analyst. */
export default async function AreaPage({ params }: PageProps<"/w/[slug]">) {
  const { slug } = await params;
  await readVisit(Promise.resolve({ slug, role: "analyst" }));
  redirect(addressOf(slug, "analyst"));
}
