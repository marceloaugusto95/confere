import { toCsv, type Cell } from "@/lib/csv";
import { inWorkspace } from "@/lib/db";
import { type Dictionary, dictionaryOf } from "@/lib/i18n";
import type { Client } from "@/lib/queries";
import { readLang } from "@/lib/visit";
import { findWorkspace, type Workspace } from "@/lib/workspaces";

type File = { name: string; type: string; body: string };

/** Like the pages, the files of an area are for whoever has its address. */
export async function sendFile(
  params: Promise<{ slug: string }>,
  build: (area: Workspace) => File | Promise<File>,
): Promise<Response> {
  const area = await findWorkspace((await params).slug);
  if (!area) return new Response(null, { status: 404 });
  const { name, type, body } = await build(area);
  return new Response(body, {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "private, no-store",
    },
  });
}

/** A spreadsheet in the language of the visitor. It only needs the rights of someone who looks. */
export function sendCsv(
  params: Promise<{ slug: string }>,
  name: string,
  read: (client: Client, t: Dictionary) => Promise<Cell[][]>,
): Promise<Response> {
  return sendFile(params, async ({ id }) => {
    const lang = await readLang();
    const rows = await inWorkspace(
      { workspaceId: id, actor: "auditor" },
      (client) => read(client, dictionaryOf(lang)),
    );
    return { name, type: "text/csv; charset=utf-8", body: toCsv(rows, lang) };
  });
}
