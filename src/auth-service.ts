import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "argon2";
import type { Request, Response } from "express";
import type { SaasConfig } from "./saas-config.js";
import type { TenantRepository } from "./tenant-repository.js";
import type { UserRecord } from "./tenant-types.js";

const SESSION_COOKIE = "whatsapp_ai_session";
const OAUTH_STATE_COOKIE = "whatsapp_ai_oauth_state";

export class AuthService {
  constructor(
    private readonly repository: TenantRepository,
    private readonly config: SaasConfig,
  ) {}

  async register(email: string, password: string, displayName: string) {
    if (password.length < 10) {
      throw new AuthError(400, "Password minimal 10 karakter");
    }
    if (await this.repository.findUserByEmail(email)) {
      throw new AuthError(409, "Email sudah terdaftar");
    }
    const passwordHash = await hash(password, { memoryCost: 2 ** 16 });
    return this.repository.createUser(email, displayName, passwordHash);
  }

  async login(email: string, password: string) {
    const user = await this.repository.findUserByEmail(email);
    if (user?.isSuspended) {
      throw new AuthError(403, "Akun dinonaktifkan oleh administrator");
    }
    if (!user?.passwordHash || !(await verify(user.passwordHash, password))) {
      throw new AuthError(401, "Email atau password salah");
    }
    return user;
  }

  async establishSession(response: Response, user: UserRecord) {
    if (user.isSuspended) {
      throw new AuthError(403, "Akun dinonaktifkan oleh administrator");
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Date.now() + this.config.SESSION_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.repository.createSession(user.id, tokenHash(token), expiresAt);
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
    return this.repository.findSessionUser(tokenHash(token));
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
