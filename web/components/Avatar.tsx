import { initials } from "../lib/format.js";
import { presetAvatarUrl } from "../lib/avatars.js";

export function Avatar({
  name,
  avatar,
  className = "w-10",
}: {
  name: string;
  avatar?: string | null;
  className?: string;
}) {
  const source = avatar?.startsWith("preset-")
    ? presetAvatarUrl(avatar)
    : avatar?.startsWith("data:image/")
      ? avatar
      : undefined;

  return (
    <div className={`avatar ${source ? "" : "placeholder"}`}>
      <div className={`${className} rounded-box bg-accent/10 text-accent`}>
        {source ? (
          <img alt={`${name} avatar`} src={source} />
        ) : (
          <span className="text-xs font-bold">{initials(name)}</span>
        )}
      </div>
    </div>
  );
}
