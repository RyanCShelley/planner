import type { ComponentPropsWithoutRef } from "react";

type Props = Pick<ComponentPropsWithoutRef<"input">, "aria-label" | "checked" | "disabled" | "onChange">;

export function TaskCheckbox(props: Props) {
  return (
    <span className="relative grid size-11 shrink-0 place-items-center">
      <input {...props} type="checkbox"
        className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-default" />
      <span aria-hidden="true"
        className="pointer-events-none grid size-5 place-items-center rounded-md border border-muted text-sm text-transparent peer-checked:border-button peer-checked:bg-button peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-button peer-disabled:opacity-50">
        ✓
      </span>
    </span>
  );
}
