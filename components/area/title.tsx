import { Heading } from "@/components/area/heading";

type Props = {
  moment?: string | number | null;
  lead?: string;
  children: string;
};

export function Title({ moment = null, lead, children }: Props) {
  return (
    <div className="mb-6">
      <Heading
        moment={moment}
        className="font-mono text-3xl font-semibold tracking-tight sm:text-4xl"
      >
        {children}
      </Heading>
      {lead && <p className="mt-2 max-w-[46rem] text-soft">{lead}</p>}
    </div>
  );
}
