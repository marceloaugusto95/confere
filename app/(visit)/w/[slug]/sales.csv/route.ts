import { sendCsv } from "@/lib/download";
import { saleRows } from "@/lib/export";
import { exportSales } from "@/lib/queries";

export function GET(
  _request: Request,
  { params }: RouteContext<"/w/[slug]/sales.csv">,
): Promise<Response> {
  return sendCsv(params, "sales.csv", async (client, t) =>
    saleRows(await exportSales(client), t),
  );
}
