import { Icon } from "./Icon.js";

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
    <div className="flex min-h-72 flex-col items-center justify-center gap-3 px-5 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-box border border-base-300 bg-base-200 text-base-content/45">
        <Icon name="phone" />
      </span>
      <strong className="text-sm">{title}</strong>
      <p className="max-w-xs text-xs leading-6 text-base-content/55">{detail}</p>
      {action}
    </div>
  );
}
