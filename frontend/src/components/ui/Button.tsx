// External libraries
import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

// Shared constants

// Shared types

// Hooks

// Services

// Components

// Styles
import { cn } from '../../utils/cn';
import { buttonHasVisibleText } from '../../utils/a11y';

// --- Button variants ---

const buttonVariants = cva(
  'theme-button inline-flex items-center justify-center whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'theme-button-primary bg-primary text-on-primary hover:bg-primary-hover',
        destructive: 'bg-error text-on-primary hover:brightness-95',
        outline: 'theme-button-glass border border-border bg-transparent hover:bg-surface-secondary hover:text-text',
        secondary: 'theme-button-glass bg-surface text-text hover:bg-surface-secondary',
        ghost: 'hover:bg-surface-secondary hover:text-text',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4',
        lg: 'h-12 px-6 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  }
);

// --- Spinner sub-component for loading state ---

const ButtonSpinner: React.FC = () => (
  <svg
    className="mr-2 h-4 w-4 animate-spin"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
  </svg>
);

// --- Props ---

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  asChild?: boolean;
}

// --- Component ---

export const Button: React.FC<ButtonProps> = ({
  className,
  variant,
  size,
  loading = false,
  disabled,
  children,
  title,
  'aria-label': ariaLabel,
  ...props
}) => {
  const resolvedAriaLabel =
    ariaLabel ?? (!buttonHasVisibleText(children) && title ? String(title) : undefined);

  return (
    <button
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      title={title}
      aria-label={resolvedAriaLabel}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <ButtonSpinner />}
      {children}
    </button>
  );
};

export default Button;
