export function initials(value: string) {
  return (
    value
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "W"
  );
}

export function firstName(value: string) {
  return value.trim().split(/\s+/)[0] ?? value;
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Terjadi kesalahan";
}
