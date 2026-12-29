export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <div className="avatar placeholder animate-bounce motion-reduce:animate-none">
        <div className="w-12 rounded-box bg-base-200 text-base-content/40">↗</div>
      </div>
      <strong>{title}</strong>
      <p className="max-w-md text-sm text-base-content/55">{detail}</p>
      {action}
    </div>
  );
}
