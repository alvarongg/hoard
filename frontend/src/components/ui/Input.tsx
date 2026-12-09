import { forwardRef, useId } from "react";
import { formatDate } from "../../lib/format";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, className = "", id: externalId, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = externalId ?? generatedId;
  const errorId = `${inputId}-error`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-medium text-content">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        className={`rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent ${
          error ? "border-danger" : "border-border-strong"
        } ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...props}
      />
      {props.type === "date" && typeof props.value === "string" && props.value && (
        <span aria-hidden="true" className="text-xs text-content-muted">
          {formatDate(props.value)}
        </span>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger-fg" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});
