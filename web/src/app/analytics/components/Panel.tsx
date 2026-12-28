import { useId } from 'react';

export function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
      <h2 id={id} className="text-base font-semibold text-gray-900">{title}</h2>
      {note && <p className="mt-0.5 text-sm text-gray-600">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
