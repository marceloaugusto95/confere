import { randomBytes, randomInt } from "node:crypto";
import { asOwner } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { Report } from "@/lib/import";

/** The private area of a visitor. Whoever knows the slug can enter. */
export type Workspace = {
  id: number;
  slug: string;
  /** The whole sample comes from this number. */
  seed: number;
  expiresAt: Date;
  /** Empty until the statement is reconciled. */
  report: Report | null;
};

/** Each area takes about 2 MB, and the free database has 500. */
export const MAX_OPEN = 60;

const COLUMNS = `id, slug, seed, expires_at as "expiresAt", report`;

/** Goes back to the area of the visitor, or opens a new one. */
export async function enterWorkspace(
  slug: string | undefined,
): Promise<Workspace> {
  let area = (slug && (await findWorkspace(slug))) || (await openWorkspace());
  // Somebody who arrives at the same moment can take the place that was just made.
  while (!area && (await closeTheMostIdle())) area = await openWorkspace();
  if (!area) throw new DomainError("full");
  return area;
}

/** Finding an area also counts as using it. */
export async function findWorkspace(slug: string): Promise<Workspace | null> {
  // An address can have anything, also what Postgres does not accept as text.
  if (!/^[\w-]{1,64}$/.test(slug)) return null;
  const [area] = await asOwner<Workspace>(
    `with used as (
       update workspaces set last_used_at = now()
        where slug = $1 and last_used_at < now() - interval '5 minutes'
     )
     select ${COLUMNS} from workspaces where slug = $1 and expires_at > now()`,
    [slug],
  );
  return area ?? null;
}

async function openWorkspace(): Promise<Workspace | null> {
  const [area] = await asOwner<Workspace>(
    `insert into workspaces (slug, seed)
     select $1, $2
      where (select count(*) from workspaces where expires_at > now()) < $3
     returning ${COLUMNS}`,
    [newSlug(), randomInt(2 ** 31 - 1), MAX_OPEN],
  );
  return area ?? null;
}

async function closeTheMostIdle(): Promise<boolean> {
  const closed = await asOwner(
    `delete from workspaces
      where id = (
        select id from workspaces
         where last_used_at < now() - interval '1 hour' and expires_at > now()
         order by last_used_at
         limit 1
         for update skip locked
      )
     returning id`,
  );
  return closed.length > 0;
}

/**
 * Deletes a few areas that are over and gives their space back to the next ones.
 * There is no scheduled task: this runs after a new area is opened.
 */
export async function cleanUp(): Promise<void> {
  const deleted = await asOwner(
    `delete from workspaces
      where id in (
        select id from workspaces
         where expires_at <= now()
         order by expires_at
         limit 3
         for update skip locked
      )
     returning id`,
  );
  if (deleted.length === 0) return;
  await asOwner("vacuum entries, sales, events, workspaces");
}

/** 70 bits, in letters and digits that are hard to mix up. */
function newSlug(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(14), (byte) => alphabet[byte & 31]).join("");
}
