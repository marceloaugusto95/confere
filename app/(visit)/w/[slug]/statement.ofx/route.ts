import { sendFile } from "@/lib/download";
import { buildSample } from "@/lib/sample/build";

/** The same file that was reconciled, built again from the seed of the area. */
export function GET(
  _request: Request,
  { params }: RouteContext<"/w/[slug]/statement.ofx">,
): Promise<Response> {
  return sendFile(params, ({ seed }) => ({
    name: "statement.ofx",
    type: "application/x-ofx",
    body: buildSample(seed).statement,
  }));
}
