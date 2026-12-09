import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

const ENVELOPE_VERSION = "v1";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export interface DecryptedGithubToken {
  token: string;
  keyId: string;
}

function getEncryptionKey(keyId: string): Buffer {
  const encoded = env.GITHUB_TOKEN_ENCRYPTION_KEYS?.[keyId];
  if (!encoded) {
    throw new HttpError(
      503,
      "TOKEN_ENCRYPTION_KEY_UNAVAILABLE",
      "A required GitHub token encryption key is not configured.",
    );
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new HttpError(
      503,
      "TOKEN_ENCRYPTION_KEY_INVALID",
      "GitHub token encryption is not configured correctly.",
    );
  }

  return key;
}

function getActiveKeyId(): string {
  const keyId = env.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
  if (!keyId || !env.GITHUB_TOKEN_ENCRYPTION_KEYS?.[keyId]) {
    throw new HttpError(
      503,
      "TOKEN_ENCRYPTION_NOT_CONFIGURED",
      "GitHub token encryption is not configured on this server.",
    );
  }
  return keyId;
}

function associatedData(userId: string): Buffer {
  return Buffer.from(`${userId}:github-app-token:${ENVELOPE_VERSION}`, "utf8");
}

export function encryptGithubToken(userId: string, token: string): string {
  const keyId = getActiveKeyId();
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(keyId), nonce);
  cipher.setAAD(associatedData(userId));
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    ENVELOPE_VERSION,
    keyId,
    nonce.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptGithubToken(
  userId: string,
  envelope: string,
): DecryptedGithubToken {
  const [version, keyId, encodedNonce, encodedTag, encodedCiphertext, extra] =
    envelope.split(".");
  if (
    version !== ENVELOPE_VERSION ||
    !keyId ||
    !encodedNonce ||
    !encodedTag ||
    !encodedCiphertext ||
    extra !== undefined
  ) {
    throw new HttpError(
      503,
      "TOKEN_CIPHERTEXT_INVALID",
      "Stored GitHub authorization data is invalid. Reconnect your GitHub App.",
    );
  }

  try {
    const nonce = Buffer.from(encodedNonce, "base64url");
    const tag = Buffer.from(encodedTag, "base64url");
    const ciphertext = Buffer.from(encodedCiphertext, "base64url");
    if (nonce.length !== NONCE_BYTES || tag.length !== TAG_BYTES) {
      throw new Error("Invalid encrypted token envelope.");
    }

    const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(keyId), nonce);
    decipher.setAAD(associatedData(userId));
    decipher.setAuthTag(tag);

    return {
      token: Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]).toString("utf8"),
      keyId,
    };
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(
      503,
      "TOKEN_DECRYPTION_FAILED",
      "Stored GitHub authorization could not be decrypted. Reconnect your GitHub App.",
    );
  }
}
