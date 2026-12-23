import { Landing } from "@/components/landing";

type Props = {
  /** The part of a list that is on the page. */
  moment?: number;
  lead?: string;
  children: string;
};

export function Title({ moment, lead, children }: Props) {
  return (
    <div className="mb-6">
      <Landing
        as="h1"
        moment={moment}
        className="font-mono text-3xl font-semibold tracking-tight sm:text-4xl"
      >
        {children}
      </Landing>
      {lead && <p className="mt-2 max-w-[46rem] text-soft">{lead}</p>}
    </div>
  );
}
