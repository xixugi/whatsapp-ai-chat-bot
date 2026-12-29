export function SectionTitle({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-primary">
          {eyebrow}
        </p>
        <h2 className="card-title mt-1 text-2xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}
