import type { Metadata } from "next";
import { OpenCase } from "@/components/area/case";
import { Frame } from "@/components/area/frame";
import { News } from "@/components/area/news";
import { PageLink } from "@/components/area/page-link";
import { QueueList } from "@/components/area/queue";
import { Title } from "@/components/area/title";
import { Stamp } from "@/components/stamp";
import { type Filters, readFilters, toQuery } from "@/lib/filters";
import {
  type Case,
  type Client,
  getCase,
  getEntry,
  getQueue,
} from "@/lib/queries";
import { look, readReconciled, readVisit } from "@/lib/visit";

type Props = PageProps<"/w/[slug]/[role]/review">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await readVisit(params);
  return { title: t.review.title };
}

export default async function ReviewPage({ params, searchParams }: Props) {
  const visit = await readReconciled(params);
  const filters = readFilters(await searchParams);
  const { reason, problem } = filters;
  const { counts, queue, open, done } = await look(visit, async (client) => {
    const queue = await getQueue(client, reason);
    return {
      queue,
      open: await openCase(client, filters, queue.cases[0]?.line),
      done: filters.done ? await getEntry(client, filters.done) : null,
    };
  });

  const { t, base } = visit;
  const line = open?.entry.line ?? null;
  const isEmpty = queue.total === 0;
  return (
    <Frame
      visit={visit}
      page="review"
      counts={counts}
      path={`/review${toQuery({ reason, line })}`}
    >
      <Title moment={open ? null : `empty ${reason}`} lead={t.review.lead}>
        {t.review.title}
      </Title>
      <News visit={visit} problem={problem} done={done} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-14 lg:grid-cols-[minmax(0,1fr)_19rem]">
        {open ? (
          <OpenCase visit={visit} open={open} filters={filters} />
        ) : (
          <div className="space-y-6">
            <p className="text-lg">
              {isEmpty ? t.review.empty : t.review.emptyReason}{" "}
              {!isEmpty && (
                <PageLink
                  href={`${base}/review`}
                  className="relative font-semibold text-stamp underline underline-offset-4 hover:text-press"
                >
                  {t.review.seeAll}
                </PageLink>
              )}
            </p>
            {isEmpty && <Stamp className="text-4xl" />}
          </div>
        )}
        {!isEmpty && (
          <QueueList visit={visit} queue={queue} reason={reason} line={line} />
        )}
      </div>
    </Frame>
  );
}

/** The case in the address, or the next one when somebody has already settled it. */
async function openCase(
  client: Client,
  { line, q }: Filters,
  next: number | undefined,
): Promise<Case | null> {
  const wanted = line ? await getCase(client, line, q) : null;
  return wanted ?? (next ? getCase(client, next, "") : null);
}
