import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { Icon, type IconName } from "./Icon"

function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ")
}

const buttonVariants = cva("ui-button", {
  variants: {
    variant: {
      default: "ui-button--primary",
      primary: "ui-button--primary",
      secondary: "ui-button--secondary",
      outline: "ui-button--outline",
      ghost: "ui-button--ghost",
      danger: "ui-button--danger",
      destructive: "ui-button--danger",
      success: "ui-button--success",
      link: "ui-button--ghost",
    },
    size: {
      xs: "ui-button--sm",
      sm: "ui-button--sm",
      md: "ui-button--md",
      default: "ui-button--md",
      lg: "ui-button--lg",
      icon: "ui-button--icon",
      "icon-xs": "ui-button--icon",
      "icon-sm": "ui-button--icon",
      "icon-lg": "ui-button--icon",
    },
    fullWidth: {
      true: "ui-button--full",
    },
  },
  defaultVariants: {
    variant: "primary",
    size: "md",
    fullWidth: false,
  },
})

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  leftIcon?: IconName
  rightIcon?: IconName
  loading?: boolean
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      asChild = false,
      children,
      className,
      disabled,
      fullWidth,
      leftIcon,
      loading,
      rightIcon,
      size,
      type = "button",
      variant,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot.Root : "button"
    const iconSize = size === "sm" || size === "xs" || size === "icon-xs"
      ? 15
      : size === "lg" || size === "icon-lg"
        ? 19
        : 17

    return (
      <Comp
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size, fullWidth }), className)}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading ? <Icon name="loader" size={iconSize} /> : leftIcon && <Icon name={leftIcon} size={iconSize} />}
        {children}
        {!loading && rightIcon && <Icon name={rightIcon} size={iconSize} />}
      </Comp>
    )
  },
)

Button.displayName = "Button"

export { Button, buttonVariants }
export default Button
