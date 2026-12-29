export interface SafetyReview {
  blocked: boolean;
  reason?: string;
  category?: "payment" | "address" | "commitment" | "health" | "complaint";
}

const rules: Array<{
  category: NonNullable<SafetyReview["category"]>;
  pattern: RegExp;
}> = [
  {
    category: "payment",
    pattern: /\b(transfer|bayar|pembayaran|rekening|kartu kredit|pin\b|otp\b|nominal|invoice)\b/i,
  },
  {
    category: "address",
    pattern: /\b(alamat(?: rumah)? lengkap|lokasi rumah|kode akses|password|kata sandi)\b/i,
  },
  {
    category: "commitment",
    pattern: /\b(janji|kontrak|tanda tangan|setuju|konfirmasi pesanan|booking|dp)\b/i,
  },
  {
    category: "health",
    pattern: /\b(diagnosis|obat|dosis|gejala|darurat medis|alergi)\b/i,
  },
  {
    category: "complaint",
    pattern: /\b(komplain|refund|lapor polisi|pengacara|saya kecewa|penipuan)\b/i,
  },
];

export function reviewSensitiveMessage(text: string): SafetyReview {
  const matched = rules.find((rule) => rule.pattern.test(text));
  if (!matched) return { blocked: false };
  return {
    blocked: true,
    category: matched.category,
    reason: matched.category,
  };
}
