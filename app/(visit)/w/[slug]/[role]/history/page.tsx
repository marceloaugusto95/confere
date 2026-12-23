import type { Metadata } from "next";
import { Events } from "@/components/area/events";
import { Frame } from "@/components/area/frame";
import { Pagination } from "@/components/area/pagination";
import { Title } from "@/components/area/title";
import { readFilters, toQuery } from "@/lib/filters";
import { listEvents } from "@/lib/queries";
import { look, readReconciled, readVisit } from "@/lib/visit";

type Props = PageProps<"/w/[slug]/[role]/history">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await readVisit(params);
  return { title: t.history.title };
}

export default async function HistoryPage({ params, searchParams }: Props) {
  const visit = await readReconciled(params);
  const { page } = readFilters(await searchParams);
  const { counts, list } = await look(visit, async (client) => ({
    list: await listEvents(client, page),
  }));

  const { t, base } = visit;
  return (
    <Frame visit={visit} page="history" counts={counts}>
      <Title moment={list.page} lead={t.history.lead}>
        {t.history.title}
      </Title>
      <Events visit={visit} events={list.items} />
      <Pagination
        visit={visit}
        list={list}
        addressOf={(page) => `${base}/history${toQuery({ page })}`}
      />
    </Frame>
  );
}
