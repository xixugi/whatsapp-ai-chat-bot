import type { SaasConfig } from "./saas-config.js";

export class EmailService {
  constructor(private readonly config: SaasConfig) {}

  async sendVerificationCode(email: string, displayName: string, code: string) {
    return this.sendOtpEmail(
      email,
      displayName,
      code,
      "Verifikasi email kamu",
      "masukkan kode berikut untuk menyelesaikan pendaftaran akun Wabot",
      `Kode verifikasi Wabot kamu adalah`,
    );
  }

  async sendPasswordResetCode(email: string, displayName: string, code: string) {
    return this.sendOtpEmail(
      email,
      displayName,
      code,
      "Reset password Wabot",
      "gunakan kode berikut untuk membuat password baru",
      "Kode reset password Wabot kamu adalah",
    );
  }

  async sendEmailChangeCode(email: string, displayName: string, code: string) {
    return this.sendOtpEmail(
      email,
      displayName,
      code,
      "Confirm your new email",
      "use this code to confirm the new email address for your Wabot account",
      "Your Wabot email-change code is",
    );
  }

  private async sendOtpEmail(
    email: string,
    displayName: string,
    code: string,
    title: string,
    instruction: string,
    textIntro: string,
  ) {
    if (!this.config.RESEND_API_KEY) {
      throw new Error("RESEND_API_KEY belum dikonfigurasi");
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.config.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: this.config.EMAIL_FROM,
        to: email,
        subject: `${code} — ${title}`,
        text: `Halo ${displayName},\n\n${textIntro} ${code}.\nKode berlaku selama ${this.config.EMAIL_OTP_MINUTES} menit.\n\nJika kamu tidak meminta tindakan ini, abaikan email ini dan ganti password akun.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;background:#090d16;padding:40px 20px;color:#f9fafb">
            <div style="max-width:520px;margin:0 auto;background:#131b2e;border:1px solid #24314a;border-radius:12px;padding:32px">
              <div style="font-size:18px;font-weight:700;margin-bottom:28px">Wabot</div>
              <h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">${title}</h1>
              <p style="color:#94a3b8;font-size:14px;line-height:1.7;margin:0 0 24px">Halo ${escapeHtml(displayName)}, ${instruction}.</p>
              <div style="border:1px solid #29443a;border-radius:10px;background:#0d2118;color:#22c55e;font-size:32px;font-family:monospace;font-weight:700;letter-spacing:8px;text-align:center;padding:18px 10px">${code}</div>
              <p style="color:#94a3b8;font-size:12px;margin:20px 0 0">Kode berlaku selama ${this.config.EMAIL_OTP_MINUTES} menit. Jangan bagikan kode ini kepada siapa pun.</p>
            </div>
          </div>`,
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("Resend delivery failed", response.status, detail);
      throw new Error("Email verifikasi gagal dikirim");
    }
  }
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character]!,
  );
}
