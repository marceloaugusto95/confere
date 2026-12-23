import { sendCsv } from "@/lib/download";
import { entryRows } from "@/lib/export";
import { exportEntries } from "@/lib/queries";

export function GET(
  _request: Request,
  { params }: RouteContext<"/w/[slug]/entries.csv">,
): Promise<Response> {
  return sendCsv(params, "entries.csv", async (client, t) =>
    entryRows(await exportEntries(client), t),
  );
}
