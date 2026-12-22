import { forwardRef, type ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "navy";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover active:bg-primary-hover",
  secondary: "border border-line bg-white text-navy hover:bg-surface-muted active:bg-surface-muted",
  ghost: "text-navy hover:bg-surface-muted active:bg-surface-muted",
  danger: "border border-danger/30 bg-danger-bg text-danger hover:bg-danger hover:text-white",
  navy: "bg-navy text-white hover:bg-[var(--navy-hover)]",
};
const SIZE: Record<Size, string> = {
  sm: "h-9 gap-1.5 px-3 text-[13px]",
  md: "h-10 gap-2 px-4 text-sm",
  lg: "h-11 gap-2 px-5 text-[15px]",
};

/** One button for the whole app (HELM-DESIGN.md §7). Primary is ocean blue; use one per local context. */
export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-[var(--radius-control)] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 ${VARIANT[variant]} ${SIZE[size]} ${extra}`;
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }>(
  function Button({ variant = "primary", size = "md", className = "", type = "button", ...rest }, ref) {
    return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest} />;
  },
);

/** Square icon-only button. Always pass an accessible name via aria-label. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { "aria-label": string; size?: "sm" | "md" }>(
  function IconButton({ className = "", size = "md", type = "button", ...rest }, ref) {
    return (
      <button ref={ref} type={type}
        className={`grid shrink-0 place-items-center rounded-[var(--radius-control)] text-muted transition-colors hover:bg-surface-muted hover:text-navy disabled:opacity-50 ${size === "sm" ? "size-9" : "size-11"} ${className}`}
        {...rest} />
    );
  },
);
