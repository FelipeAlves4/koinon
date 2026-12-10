import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva("button", { variants: { variant: { default: "button-primary", secondary: "button-secondary", ghost: "button-ghost", danger: "button-danger" }, size: { default: "button-md", sm: "button-sm", icon: "button-icon" } }, defaultVariants: { variant: "default", size: "default" } });

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & {
  asChild?: boolean;
  /** Shows a spinner, keeps the label (so the width does not change) and blocks repeated clicks. */
  loading?: boolean;
};

export function Button({ className, variant, size, asChild = false, loading = false, disabled, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  // Icon-only buttons must carry an accessible name; flag the omission in development.
  if (process.env.NODE_ENV !== "production" && size === "icon" && !props["aria-label"] && !props["aria-labelledby"] && !props.title) {
    console.warn("Button size=\"icon\" needs aria-label.");
  }
  return <Comp className={cn(buttonVariants({ variant, size }), className)}
    {...(loading ? { "data-loading": "true", "aria-busy": true } : {})}
    disabled={disabled || loading} {...props} />;
}
