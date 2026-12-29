export const avatarPresets = [
  { id: "preset-aurora", name: "Aurora", colors: ["#22c55e", "#0f766e"], hair: "#111827" },
  { id: "preset-orbit", name: "Orbit", colors: ["#38bdf8", "#4f46e5"], hair: "#1e1b4b" },
  { id: "preset-sunset", name: "Sunset", colors: ["#fb923c", "#e11d48"], hair: "#431407" },
  { id: "preset-violet", name: "Violet", colors: ["#a78bfa", "#6d28d9"], hair: "#2e1065" },
  { id: "preset-mint", name: "Mint", colors: ["#34d399", "#0891b2"], hair: "#064e3b" },
  { id: "preset-rose", name: "Rose", colors: ["#fb7185", "#db2777"], hair: "#4c0519" },
  { id: "preset-sand", name: "Sand", colors: ["#fbbf24", "#b45309"], hair: "#422006" },
  { id: "preset-mono", name: "Mono", colors: ["#94a3b8", "#334155"], hair: "#0f172a" },
] as const;

export function presetAvatarUrl(id: string) {
  const preset = avatarPresets.find((item) => item.id === id);
  if (!preset) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${preset.colors[0]}"/><stop offset="1" stop-color="${preset.colors[1]}"/></linearGradient></defs>
    <rect width="128" height="128" rx="24" fill="url(#g)"/>
    <circle cx="64" cy="51" r="24" fill="#f4c7a1"/>
    <path d="M39 50c1-22 14-31 25-31 17 0 27 13 27 32-9-4-19-13-25-21-5 9-15 16-27 20Z" fill="${preset.hair}"/>
    <path d="M28 126c2-32 15-47 36-47s35 15 37 47Z" fill="#111827" opacity=".88"/>
    <circle cx="55" cy="52" r="2.2" fill="#111827"/><circle cx="73" cy="52" r="2.2" fill="#111827"/>
    <path d="M57 64c5 4 10 4 15 0" fill="none" stroke="#9f573b" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
