import logoUrl from "../assets/wabot-logo.jpeg";

export function BrandLogo({
  className = "size-10",
}: {
  className?: string;
}) {
  return (
    <span className={`avatar ${className}`}>
      <span className="h-full w-full overflow-hidden rounded-xl bg-base-200">
        <img
          alt=""
          aria-hidden="true"
          className="h-full w-full object-cover object-center"
          src={logoUrl}
        />
      </span>
    </span>
  );
}
