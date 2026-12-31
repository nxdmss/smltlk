import { createCipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, sign } from "node:crypto";

// RFC 8291 §3 + RFC 8188: a single final aes128gcm record. The signing key
// is never used for encryption. Each message has a new ECDH key and salt.
export function encryptPush({ p256dh, auth }, message, sender, salt = randomBytes(16)) {
  const receiver = Buffer.from(p256dh, "base64url");
  if (!sender) {
    sender = createECDH("prime256v1");
    sender.generateKeys();
  }
  const key = sender.getPublicKey();
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), receiver, key]);
  const secret = hkdfSync("sha256", sender.computeSecret(receiver), Buffer.from(auth, "base64url"), info, 32);
  const derive = (label, length) => hkdfSync("sha256", secret, salt, "Content-Encoding: " + label + "\0", length);
  const cipher = createCipheriv("aes-128-gcm", derive("aes128gcm", 16), derive("nonce", 12));
  const header = Buffer.alloc(5);
  header.writeUInt32BE(4096);
  header[4] = key.length;
  return Buffer.concat([salt, header, key, cipher.update(message + "\x02", "utf8"), cipher.final(), cipher.getAuthTag()]);
}

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");

// RFC 8292. Reuse an authorization per origin, including across a large publication.
export function vapid(privateKey, contact) {
  const { x, y } = createPublicKey(privateKey).export({ format: "jwk" });
  const publicKey = Buffer.concat([Buffer.of(4), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]).toString("base64url");
  const cache = new Map();
  function authorization(endpoint) {
    const aud = new URL(endpoint).origin;
    const now = Math.floor(Date.now() / 1000);
    const cached = cache.get(aud);
    if (cached && cached.exp > now + 600) return cached.value;
    const exp = now + 12 * 3600;
    const token = encode({ typ: "JWT", alg: "ES256" }) + "." + encode({ aud, exp, sub: contact });
    const signature = sign("sha256", Buffer.from(token), { key: privateKey, dsaEncoding: "ieee-p1363" });
    const value = "vapid t=" + token + "." + signature.toString("base64url") + ", k=" + publicKey;
    cache.set(aud, { exp, value });
    return value;
  }
  return { publicKey, authorization };
}

const gateway = "http://smalltalk-push:8787";
export async function relayReady() {
  try {
    const r = await fetch(gateway + "/ready", { redirect: "error", signal: AbortSignal.timeout(1800) });
    return r.status === 204;
  } catch {
    return false;
  }
}
export async function deliver(device, payload, signer) {
  const response = await fetch(gateway + "/deliver", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12500),
    headers: {
      "x-endpoint": device.endpoint,
      "x-test": payload.test ? "1" : "0",
      authorization: signer.authorization(device.endpoint),
    },
    body: encryptPush(device, JSON.stringify(payload)),
  });
  return response.status;
}
