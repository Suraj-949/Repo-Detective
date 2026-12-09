import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

/**
 * Encrypts per-user OpenRouter keys with the same AES-256-GCM key ring used for
 * GitHub App tokens, but with a distinct associated-data purpose so a
 * ciphertext from one use can never be decrypted as the other.
 */
const ENVELOPE_VERSION = "v1";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const PURPOSE = "openrouter-api-key";

function getEncryptionKey(keyId: string): Buffer {
  const encoded = env.GITHUB_TOKEN_ENCRYPTION_KEYS?.[keyId];
  if (!encoded) {
    throw new HttpError(
      503,
      "AI_KEY_ENCRYPTION_UNAVAILABLE",
      "AI key storage is not configured on this server.",
    );
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new HttpError(
      503,
      "AI_KEY_ENCRYPTION_INVALID",
      "AI key storage is not configured correctly.",
    );
  }

  return key;
}

function getActiveKeyId(): string {
  const keyId = env.GITHUB_TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
  if (!keyId || !env.GITHUB_TOKEN_ENCRYPTION_KEYS?.[keyId]) {
    throw new HttpError(
      503,
      "AI_KEY_ENCRYPTION_NOT_CONFIGURED",
      "AI key storage is not configured on this server.",
    );
  }
  return keyId;
}

function associatedData(userId: string): Buffer {
  return Buffer.from(`${PURPOSE}:${userId}:${ENVELOPE_VERSION}`, "utf8");
}

export function encryptOpenRouterKey(userId: string, apiKey: string): string {
  const keyId = getActiveKeyId();
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(keyId), nonce);
  cipher.setAAD(associatedData(userId));
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    ENVELOPE_VERSION,
    keyId,
    nonce.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptOpenRouterKey(userId: string, envelope: string): string {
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
      "AI_KEY_CIPHERTEXT_INVALID",
      "Stored AI key data is invalid. Add your OpenRouter key again.",
    );
  }

  try {
    const nonce = Buffer.from(encodedNonce, "base64url");
    const tag = Buffer.from(encodedTag, "base64url");
    const ciphertext = Buffer.from(encodedCiphertext, "base64url");

    if (nonce.length !== NONCE_BYTES || tag.length !== TAG_BYTES) {
      throw new Error("Invalid encrypted AI key envelope.");
    }

    const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(keyId), nonce);
    decipher.setAAD(associatedData(userId));
    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(
      503,
      "AI_KEY_DECRYPTION_FAILED",
      "Stored AI key data could not be decrypted. Add your OpenRouter key again.",
    );
  }
}
