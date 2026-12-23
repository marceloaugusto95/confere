import type { Metadata } from "next";
import { Frame } from "@/components/area/frame";
import { Result } from "@/components/area/result";
import { Start } from "@/components/area/start";
import { getOverview } from "@/lib/queries";
import { look, readVisit } from "@/lib/visit";

type Props = PageProps<"/w/[slug]/[role]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await readVisit(params);
  return { title: t.area.nav.overview };
}

export default async function OverviewPage({ params }: Props) {
  const visit = await readVisit(params);
  const { report } = visit.area;
  if (!report) return <Start visit={visit} />;

  const { counts, overview } = await look(visit, async (client) => ({
    overview: await getOverview(client),
  }));
  return (
    <Frame visit={visit} page="overview" counts={counts}>
      <Result visit={visit} report={report} overview={overview} />
    </Frame>
  );
}
