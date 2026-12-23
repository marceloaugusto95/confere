import type { Decision } from "@/lib/queries";

/** What the manager is answering: the entry, and the last event that this page knows of. */
export function AnswerTo({
  decision: { line, lastEvent },
}: {
  decision: Pick<Decision, "line" | "lastEvent">;
}) {
  return (
    <>
      <input type="hidden" name="line" value={line} />
      <input type="hidden" name="seen" value={lastEvent} />
    </>
  );
}
