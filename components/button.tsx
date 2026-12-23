import type { ComponentProps } from "react";

const LOOKS = {
  primary: "bg-stamp text-paper hover:bg-press",
  quiet:
    "border border-stamp bg-paper text-stamp hover:bg-stamp hover:text-paper",
};

export type ButtonProps = ComponentProps<"button"> & {
  look?: keyof typeof LOOKS;
  isBusy?: boolean;
};

export function Button({
  look = "primary",
  isBusy = false,
  className = "",
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      aria-busy={isBusy || undefined}
      className={`min-h-11 rounded-sm px-4 py-2 font-semibold transition-colors ${isBusy ? "cursor-progress" : "cursor-pointer"} ${LOOKS[look]} ${className}`}
      {...rest}
    />
  );
}
