import { hash, verify } from '@node-rs/argon2';

// argon2id with the library defaults (OWASP-recommended parameters).
export const hashPassword = (plain: string) => hash(plain);

export async function verifyPassword(stored: string | null | undefined, plain: string) {
  if (!stored) return false;
  try {
    return await verify(stored, plain);
  } catch {
    return false; // malformed hash
  }
}
