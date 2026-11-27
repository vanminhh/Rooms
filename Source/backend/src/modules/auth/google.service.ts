import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { ErrorCode } from '../../common/errors/error-code.js';

export interface GoogleIdentity {
  sub: string;
  email: string; // trimmed, lower case
  name: string | null;
}

const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

// AUTH-19, D-50. Never logs the token: the library's error texts quote it.
@Injectable()
export class GoogleService {
  // One client keeps Google's keys cached between calls. Tests replace only its key download (the network edge).
  readonly client = new OAuth2Client();

  async verify(idToken: string): Promise<GoogleIdentity> {
    // Read per call, so a test or a restart with a new .env takes effect (like JWT_SECRET).
    const audience = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!audience) throw new ServiceUnavailableException(ErrorCode.GOOGLE_UNAVAILABLE);
    let certs;
    try {
      ({ certs } = await this.client.getFederatedSignonCertsAsync());
    } catch {
      throw new ServiceUnavailableException(ErrorCode.GOOGLE_UNAVAILABLE);
    }
    let payload;
    try {
      // Signature, aud, iss, iat and exp; the certs come from the call above (cached by the client).
      payload = (await this.client.verifySignedJwtWithCertsAsync(idToken, certs, audience, GOOGLE_ISSUERS)).getPayload();
    } catch {
      throw new UnauthorizedException(ErrorCode.GOOGLE_TOKEN_INVALID);
    }
    const email = payload?.email?.trim().toLowerCase();
    if (!payload?.sub || !email || payload.email_verified !== true) {
      throw new UnauthorizedException(ErrorCode.GOOGLE_TOKEN_INVALID);
    }
    const name = payload.name?.trim().slice(0, 100) || null;
    return { sub: payload.sub, email, name };
  }
}
