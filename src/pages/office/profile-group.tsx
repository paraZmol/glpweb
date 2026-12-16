import type { ReactNode } from 'react';

// Native buttons inside a disabled fieldset are off, but only look it if something says so.
const DISABLED_LOOK =
  '[&:disabled_button]:pointer-events-none [&:disabled_button]:opacity-60 [&:disabled_output]:opacity-60';

type GroupProps = { title: string; disabled: boolean; children: ReactNode };

export function Group({ title, disabled, children }: GroupProps) {
  return (
    <fieldset disabled={disabled} className={`flex min-w-0 flex-col gap-5 ${DISABLED_LOOK}`}>
      <legend className="mb-4 font-heading text-lg font-bold">{title}</legend>
      {children}
    </fieldset>
  );
}
