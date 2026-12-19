/* Personal vaults in the page: the same "iv1" format as invest/vault.py, using only the browser's Web Crypto.

   A profile's private key is unlocked with the member's passphrase on their own device and kept in memory as a
   non-extractable key; it is never sent anywhere. Files are sealed to public keys, so anything can add to a vault
   but only its owner can read it. See invest/vault.py for the format. */
(function () {
  'use strict';
  const ALG = 'P256-HKDF-SHA256-AES256GCM';
  const S = crypto.subtle;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const AAD = enc.encode('investing-vault v1'), WRAP_INFO = enc.encode('investing-vault v1 wrap');
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  const ROUNDS = 600000;

  function b64e(buf) {
    const b = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const cat = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const gcm = (iv) => ({ name: 'AES-GCM', iv, additionalData: AAD });

  async function kid(spki) {
    const h = new Uint8Array(await S.digest('SHA-256', b64d(spki)));
    return Array.from(h.slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
  }
  const importPub = (spki) => S.importKey('spki', b64d(spki), EC, true, []);

  async function passKey(pass, salt, rounds, usage) {
    const base = await S.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return S.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usage);
  }
  async function wrapKey(epk, rcpt, shared) {
    const ikm = await S.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: cat(b64d(epk), b64d(rcpt)), info: WRAP_INFO }, ikm,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  /* A new profile, made on this device. Returns the profile (safe to share: its private key is locked with the
     passphrase) and the recovery key, which the member keeps offline and never uploads. */
  async function newProfile(id, nickname, pass, rounds) {
    rounds = rounds || ROUNDS;
    if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(id || '')) throw new Error('A profile id is 2-31 lowercase letters, digits or dashes.');
    const kp = await S.generateKey(EC, true, ['deriveBits']);
    const pkcs8 = await S.exportKey('pkcs8', kp.privateKey);
    const salt = rand(16), iv = rand(12);
    const ct = await S.encrypt(gcm(iv), await passKey(pass, salt, rounds, ['encrypt']), pkcs8);
    const rk = await S.generateKey(EC, true, ['deriveBits']);
    const profile = {
      v: 1, id, nickname, created: new Date().toISOString(),
      public_key: b64e(await S.exportKey('spki', kp.publicKey)),
      recovery_public_key: b64e(await S.exportKey('spki', rk.publicKey)),
      key: { kdf: 'PBKDF2-SHA256', iter: rounds, salt: b64e(salt), iv: b64e(iv), ct: b64e(ct) }
    };
    return { profile, recovery: b64e(await S.exportKey('pkcs8', rk.privateKey)) };
  }

  /* Unlock a profile with its passphrase; throws on a wrong one. The key stays in memory and can't be exported. */
  async function unlock(profile, pass) {
    const k = profile.key;
    const raw = await S.decrypt(gcm(b64d(k.iv)), await passKey(pass, b64d(k.salt), k.iter, ['decrypt']), b64d(k.ct));
    return { priv: await S.importKey('pkcs8', raw, EC, false, ['deriveBits']), pub: profile.public_key, id: profile.id };
  }
  /* Unlock with the offline recovery key instead of the passphrase. */
  async function unlockRecovery(profile, recoveryB64) {
    return { priv: await S.importKey('pkcs8', b64d(recoveryB64.trim()), EC, false, ['deriveBits']), pub: profile.recovery_public_key, id: profile.id };
  }

  /* Seal data (bytes, text or anything JSON) to one or more public keys. */
  async function seal(data, to) {
    const bytes = data instanceof Uint8Array ? data : enc.encode(typeof data === 'string' ? data : JSON.stringify(data));
    const dkRaw = rand(32), iv = rand(12);
    const dk = await S.importKey('raw', dkRaw, 'AES-GCM', false, ['encrypt']);
    const env = { v: 1, alg: ALG, r: [], iv: b64e(iv), ct: b64e(await S.encrypt(gcm(iv), dk, bytes)) };
    for (const spki of [].concat(to).filter(Boolean)) {
      const eph = await S.generateKey(EC, true, ['deriveBits']);
      const epk = b64e(await S.exportKey('spki', eph.publicKey));
      const shared = await S.deriveBits({ name: 'ECDH', public: await importPub(spki) }, eph.privateKey, 256);
      const wiv = rand(12);
      const wk = await S.encrypt(gcm(wiv), await wrapKey(epk, spki, shared), dkRaw);
      env.r.push({ kid: await kid(spki), epk, iv: b64e(wiv), wk: b64e(wk) });
    }
    if (!env.r.length) throw new Error('Seal to at least one public key.');
    return env;
  }

  /* Open a sealed file with an unlocked key; throws if it isn't sealed to that key. */
  async function openBytes(env, key) {
    if (!env || env.v !== 1 || env.alg !== ALG || !Array.isArray(env.r)) throw new Error('Not a vault file this version can open.');
    const mine = await kid(key.pub);
    const own = env.r.filter((s) => s.kid === mine);
    for (const s of own.length ? own : env.r) {
      try {
        const shared = await S.deriveBits({ name: 'ECDH', public: await importPub(s.epk) }, key.priv, 256);
        const dkRaw = await S.decrypt(gcm(b64d(s.iv)), await wrapKey(s.epk, key.pub, shared), b64d(s.wk));
        const dk = await S.importKey('raw', dkRaw, 'AES-GCM', false, ['decrypt']);
        return new Uint8Array(await S.decrypt(gcm(b64d(env.iv)), dk, b64d(env.ct)));
      } catch (e) { /* not this stanza */ }
    }
    throw new Error("This file isn't sealed to your key.");
  }
  const openText = async (env, key) => dec.decode(await openBytes(env, key));
  const openJSON = async (env, key) => JSON.parse(await openText(env, key));

  window.vault = { ALG, ROUNDS, kid, newProfile, unlock, unlockRecovery, seal, openBytes, openText, openJSON };
})();
