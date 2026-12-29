import { createHash, randomBytes, randomInt } from "node:crypto";
import { hash, verify } from "argon2";
import type { Request, Response } from "express";
import type { SaasConfig } from "./saas-config.js";
import type { EmailService } from "./email-service.js";
import type { TenantRepository } from "./tenant-repository.js";
import type { UserRecord } from "./tenant-types.js";

const SESSION_COOKIE = "whatsapp_ai_session";
const OAUTH_STATE_COOKIE = "whatsapp_ai_oauth_state";

export class AuthService {
  constructor(
    private readonly repository: TenantRepository,
    private readonly config: SaasConfig,
    private readonly emailService: EmailService,
  ) {}

  async register(email: string, password: string, displayName: string) {
    assertStrongPassword(password);
    if (await this.repository.findUserByEmail(email)) {
      throw new AuthError(409, "Email sudah terdaftar");
    }

    if (!(await this.repository.isDisplayNameAvailable(displayName))) {
      throw new AuthError(409, "Username sudah digunakan");
    }
    const passwordHash = await hash(password, { memoryCost: 2 ** 16 });
    const user = await this.repository.createUser(email, displayName, passwordHash);
    try {
      await this.sendVerificationCode(user);
    } catch (error) {
      await this.repository.deleteUnverifiedUser(user.id);
      throw error;
    }
    return user;
  }

  async login(email: string, password: string) {
    const user = await this.repository.findUserByEmail(email);
    if (user?.isSuspended) {
      throw new AuthError(403, "Akun dinonaktifkan oleh administrator");
    }
    if (!user?.passwordHash || !(await verify(user.passwordHash, password))) {
      throw new AuthError(401, "Email atau password salah");
    }
    if (!user.emailVerified) {
      throw new AuthError(
        403,
        "Email belum diverifikasi. Masukkan kode yang dikirim ke email.",
      );
    }
    return user;
  }

  async resendVerification(email: string) {
    const user = await this.repository.findUserByEmail(email);
    if (!user || user.emailVerified) {
      return;
    }
    await this.sendVerificationCode(user);
  }

  async requestPasswordReset(email: string) {
    const user = await this.repository.findUserByEmail(email);
    if (!user || !user.emailVerified || user.isSuspended || !user.passwordHash) {
      return;
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const result = await this.repository.createPasswordReset(
      user.id,
      verificationHash(`${email}:password-reset`, code),
      new Date(Date.now() + this.config.EMAIL_OTP_MINUTES * 60 * 1000),
    );
    if (result.throttled) {
      throw new AuthError(
        429,
        `Tunggu ${result.retryAfter} detik sebelum meminta kode baru.`,
      );
    }
    try {
      await this.emailService.sendPasswordResetCode(
        user.email,
        user.displayName,
        code,
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes("RESEND_API_KEY")) {
        throw new AuthError(503, "Pengiriman email belum dikonfigurasi");
      }
      throw new AuthError(502, "Gagal mengirim kode reset. Coba lagi.");
    }
  }

  async resetPassword(email: string, code: string, password: string) {
    assertStrongPassword(password);
    const result = await this.repository.resetPassword(
      email,
      verificationHash(`${email}:password-reset`, code),
      await hash(password, { memoryCost: 2 ** 16 }),
    );
    if (result.status === "expired") {
      throw new AuthError(400, "Kode reset kedaluwarsa. Minta kode baru.");
    }
    if (result.status !== "reset") {
      throw new AuthError(400, "Kode reset tidak valid.");
    }
    return result.userId;
  }

  async verifyEmail(email: string, code: string) {
    const result = await this.repository.verifyEmailCode(
      email,
      verificationHash(email, code),
    );
    if (result.status === "expired") {
      throw new AuthError(400, "Kode kedaluwarsa. Minta kode baru.");
    }
    if (result.status === "invalid" || result.status === "missing") {
      throw new AuthError(400, "Kode verifikasi tidak valid.");
    }
    return result.user;
  }

  async establishSession(
    response: Response,
    user: UserRecord,
    request?: Request,
  ) {
    if (user.isSuspended) {
      throw new AuthError(403, "Akun dinonaktifkan oleh administrator");
    }
    if (!user.emailVerified) {
      throw new AuthError(403, "Email belum diverifikasi");
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Date.now() + this.config.SESSION_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.repository.createSession(
      user.id,
      tokenHash(token),
      expiresAt,
      request?.header("user-agent"),
      request?.ip,
    );
    response.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: this.config.COOKIE_SECURE,
      expires: expiresAt,
      path: "/",
    });
    return publicUser(user, this.isSuperAdmin(user));
  }

  async authenticate(request: Request) {
    const token = request.cookies?.[SESSION_COOKIE] as string | undefined;
    if (!token) return null;
    const hash = tokenHash(token);
    const user = await this.repository.findSessionUser(hash);
    if (user) {
      await this.repository.touchSession(
        hash,
        request.header("user-agent"),
        request.ip,
      );
    }
    return user;
  }

  currentSessionHash(request: Request) {
    const token = request.cookies?.[SESSION_COOKIE] as string | undefined;
    return token ? tokenHash(token) : "";
  }

  async logout(request: Request, response: Response) {
    const token = request.cookies?.[SESSION_COOKIE] as string | undefined;
    if (token) await this.repository.deleteSession(tokenHash(token));
    response.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  beginGoogleLogin(response: Response) {
    if (
      !this.config.GOOGLE_CLIENT_ID ||
      !this.config.GOOGLE_CLIENT_SECRET ||
      !this.config.GOOGLE_REDIRECT_URI
    ) {
      throw new AuthError(503, "Google OAuth belum dikonfigurasi");
    }
    const state = randomBytes(24).toString("base64url");
    response.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: this.config.COOKIE_SECURE,
      maxAge: 10 * 60 * 1000,
      path: "/",
    });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: this.config.GOOGLE_CLIENT_ID,
      redirect_uri: this.config.GOOGLE_REDIRECT_URI,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    }).toString();
    return url.toString();
  }

  async completeGoogleLogin(code: string, request: Request, response: Response) {
    const expectedState = request.cookies?.[OAUTH_STATE_COOKIE] as
      | string
      | undefined;
    const receivedState = String(request.query.state ?? "");
    response.clearCookie(OAUTH_STATE_COOKIE, { path: "/" });
    if (!expectedState || expectedState !== receivedState) {
      throw new AuthError(400, "OAuth state tidak valid");
    }

    if (
      !this.config.GOOGLE_CLIENT_ID ||
      !this.config.GOOGLE_CLIENT_SECRET ||
      !this.config.GOOGLE_REDIRECT_URI
    ) {
      throw new AuthError(503, "Google OAuth belum dikonfigurasi");
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.config.GOOGLE_CLIENT_ID,
        client_secret: this.config.GOOGLE_CLIENT_SECRET,
        redirect_uri: this.config.GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });
    const tokenPayload = (await tokenResponse.json()) as {
      access_token?: string;
      error_description?: string;
    };
    if (!tokenResponse.ok || !tokenPayload.access_token) {
      throw new AuthError(
        401,
        tokenPayload.error_description ?? "Google authentication failed",
      );
    }

    const profileResponse = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { authorization: `Bearer ${tokenPayload.access_token}` },
      },
    );
    const profile = (await profileResponse.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (
      !profileResponse.ok ||
      !profile.email ||
      profile.email_verified !== true ||
      !profile.sub
    ) {
      throw new AuthError(401, "Google account is missing a verified email");
    }
    return this.repository.upsertGoogleUser(
      profile.email,
      profile.name ?? profile.email,
      profile.sub,
    );
  }

  isSuperAdmin(user: UserRecord) {
    return Boolean(
      this.config.SUPER_ADMIN_EMAIL &&
        user.email.toLowerCase() === this.config.SUPER_ADMIN_EMAIL,
    );
  }

  async changePassword(user: UserRecord, currentPassword: string, newPassword: string) {
    if (!user.passwordHash || !(await verify(user.passwordHash, currentPassword))) {
      throw new AuthError(400, "Current password is incorrect");
    }
    assertStrongPassword(newPassword);
    await this.repository.updatePassword(
      user.id,
      await hash(newPassword, { memoryCost: 2 ** 16 }),
      true,
    );
  }

  async requestEmailChange(user: UserRecord, email: string) {
    const existing = await this.repository.findUserByEmail(email);
    if (existing && existing.id !== user.id) {
      throw new AuthError(409, "Email is already in use");
    }
    await this.repository.setPendingEmail(user.id, email);
    try {
      await this.sendEmailChangeCode({ ...user, pendingEmail: email });
    } catch (error) {
      await this.repository.setPendingEmail(user.id, "");
      if (error instanceof AuthError) throw error;
      throw new AuthError(502, "Failed to send verification email");
    }
  }

  async confirmEmailChange(user: UserRecord, code: string) {
    const result = await this.repository.confirmEmailChange(
      user.id,
      verificationHash(`${user.id}:email-change`, code),
    );
    if (result.status === "expired") throw new AuthError(400, "Verification code expired");
    if (result.status !== "verified") throw new AuthError(400, "Invalid verification code");
    await this.repository.revokeUserSessions(user.id);
  }

  private async sendVerificationCode(user: UserRecord) {
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const expiresAt = new Date(
      Date.now() + this.config.EMAIL_OTP_MINUTES * 60 * 1000,
    );
    const result = await this.repository.createEmailVerification(
      user.id,
      verificationHash(user.email, code),
      expiresAt,
    );
    if (result.throttled) {
      throw new AuthError(
        429,
        `Tunggu ${result.retryAfter} detik sebelum meminta kode baru.`,
      );
    }

    try {
      await this.emailService.sendVerificationCode(
        user.email,
        user.displayName,
        code,
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes("RESEND_API_KEY")) {
        throw new AuthError(503, "Pengiriman email belum dikonfigurasi");
      }
      throw new AuthError(502, "Gagal mengirim email verifikasi. Coba lagi.");
    }
  }

  private async sendEmailChangeCode(user: UserRecord) {
    if (!user.pendingEmail) return;
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const result = await this.repository.createEmailVerification(
      user.id,
      verificationHash(`${user.id}:email-change`, code),
      new Date(Date.now() + this.config.EMAIL_OTP_MINUTES * 60 * 1000),
    );
    if (result.throttled) {
      throw new AuthError(
        429,
        `Wait ${result.retryAfter} seconds before requesting another code.`,
      );
    }
    await this.emailService.sendEmailChangeCode(
      user.pendingEmail,
      user.displayName,
      code,
    );
  }
}

export function passwordStrength(password: string) {
  return {
    length: password.length >= 12,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9\s]/.test(password),
  };
}

function assertStrongPassword(password: string) {
  const rules = passwordStrength(password);
  if (!Object.values(rules).every(Boolean)) {
    throw new AuthError(
      400,
      "Password harus minimal 12 karakter dan memuat huruf besar, huruf kecil, angka, serta simbol",
    );
  }
}

export class AuthError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function publicUser(user: UserRecord, isSuperAdmin = false) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatar: user.avatar,
    pendingEmail: user.pendingEmail,
    isSuperAdmin,
    providers: {
      password: Boolean(user.passwordHash),
      google: Boolean(user.googleSub),
    },
  };
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function verificationHash(email: string, code: string) {
  return createHash("sha256")
    .update(`${email.toLowerCase()}:${code}`)
    .digest("hex");
}
