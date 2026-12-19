import { AccountMenuWhistleIcon } from "@hooma/ui/shell";
import type { ComponentPropsWithRef, ReactNode } from "react";

type WhistleActionProps = Omit<ComponentPropsWithRef<"button">, "children"> & {
  readonly label: string;
  readonly trailing?: ReactNode;
};

export function WhistleAction({ label, trailing, className = "", ...props }: WhistleActionProps) {
  return (
    <button {...props} className={`whistle-action ${className}`.trim()}>
      <span className="whistle-action__signal" aria-hidden="true">
        <AccountMenuWhistleIcon />
      </span>
      <span className="whistle-action__label">{label}</span>
      {trailing ? <span className="whistle-action__trailing">{trailing}</span> : null}
    </button>
  );
}
