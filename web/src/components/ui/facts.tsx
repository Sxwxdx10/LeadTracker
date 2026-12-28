interface FactsProps {
  facts: [label: string, value: React.ReactNode][];
}

/** Labels and values, one per line. What is not known takes no space. */
export function Facts({ facts }: FactsProps) {
  return (
    <dl className="space-y-3">
      {facts.filter(([, value]) => value).map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 text-sm">
          <dt className="flex-shrink-0 text-gray-600">{label}</dt>
          <dd className="min-w-0 break-words text-right font-medium text-gray-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
