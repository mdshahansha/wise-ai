import { Search } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export function FormField({ label, error, hint, children }: {
  label: string; error?: string; hint?: string; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error || hint ? msgId : undefined })}
      {error ? <span id={msgId} className="field-error" role="alert">{error}</span> : hint ? <span id={msgId} className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function SearchInput(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <div className="search">
      <Search size={16} aria-hidden />
      <input className="input" type="search" aria-label={label} placeholder={label} {...rest} />
    </div>
  );
}
