import { createHmac, timingSafeEqual } from "crypto";
import type { Request } from "express";

/**
 * Limitation de débit en mémoire par IP (décision DECISIONS #12).
 * Windows glissants simples.
 */
type Bucket = { timestamps: number[] };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= max) {
    buckets.set(key, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  if (buckets.size > 10_000) {
    // purge grossière
    for (const [k, v] of buckets) {
      if (v.timestamps.every((t) => now - t > windowMs)) buckets.delete(k);
    }
  }
  return true;
}

export function clientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) return fwd.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

/** Signature HMAC pour les webhooks sortants (n8n) et vérification FedaPay entrante. */
export function hmacSign(secret: string, body: string, timestamp: number): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function hmacVerify(secret: string, body: string, timestamp: string, signature: string): boolean {
  try {
    const expected = hmacSign(secret, body, parseInt(timestamp, 10));
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(signature, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
