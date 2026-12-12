/* Ed25519-free, server-free peer identity: ECDSA P-256 via Web Crypto. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopCrypto = globalThis.AISlopCrypto || {});

  function bytesToB64(bytes) {
    const arr = new Uint8Array(bytes);
    let bin = "";
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }

  function b64ToBytes(value) {
    const bin = atob(String(value || ""));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function b64urlEncodeString(value) {
    return bytesToB64(new TextEncoder().encode(String(value)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
  }

  function b64urlDecodeString(value) {
    const clean = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
    return new TextDecoder().decode(b64ToBytes(padded));
  }

  NS.sha256Hex = async function (text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
    return Array.from(new Uint8Array(digest)).map(function (b) {
      return b.toString(16).padStart(2, "0");
    }).join("");
  };

  NS.generateIdentity = async function (name) {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );
    const publicKeyJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const privateKeyJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const id = (await NS.sha256Hex(JSON.stringify(publicKeyJwk))).slice(0, 16);
    return {
      id: id,
      name: name || "User " + id.slice(0, 4),
      publicKeyJwk: publicKeyJwk,
      privateKeyJwk: privateKeyJwk,
      createdAt: Date.now()
    };
  };

  NS.canonical = function (payload) {
    return JSON.stringify([
      String(payload.fingerprint || ""),
      String(payload.site || ""),
      String(payload.label || ""),
      Number(payload.score || 0),
      Number(payload.ts || 0),
      String(payload.author || "")
    ]);
  };

  NS.signPayload = async function (identity, payload) {
    const key = await crypto.subtle.importKey(
      "jwk",
      identity.privateKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    );
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      new TextEncoder().encode(NS.canonical(payload))
    );
    return bytesToB64(signature);
  };

  NS.verifyPayload = async function (publicKeyJwk, payload, signature) {
    try {
      const key = await crypto.subtle.importKey(
        "jwk",
        publicKeyJwk,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"]
      );
      return await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        key,
        b64ToBytes(signature),
        new TextEncoder().encode(NS.canonical(payload))
      );
    } catch (_) {
      return false;
    }
  };

  NS.encodePeerCode = function (peer) {
    return "ASF-PEER-1." + b64urlEncodeString(JSON.stringify({
      id: peer.id,
      name: peer.name,
      publicKeyJwk: peer.publicKeyJwk
    }));
  };

  NS.decodePeerCode = function (code) {
    const value = String(code || "").trim();
    if (value.indexOf("ASF-PEER-1.") !== 0) throw new Error("Неверный код пира");
    const parsed = JSON.parse(b64urlDecodeString(value.slice("ASF-PEER-1.".length)));
    if (!parsed || !parsed.id || !parsed.name || !parsed.publicKeyJwk) throw new Error("Неполный код пира");
    return parsed;
  };

  NS.encodeBundle = function (bundle) {
    return "ASF-LABELS-1." + b64urlEncodeString(JSON.stringify(bundle));
  };

  NS.decodeBundle = function (code) {
    const value = String(code || "").trim();
    if (value.indexOf("ASF-LABELS-1.") !== 0) throw new Error("Неверный код меток");
    const parsed = JSON.parse(b64urlDecodeString(value.slice("ASF-LABELS-1.".length)));
    if (!parsed || parsed.format !== "ai-slop-peer-bundle" || !parsed.peer || !Array.isArray(parsed.labels)) {
      throw new Error("Неверный формат меток");
    }
    return parsed;
  };

  NS.copyText = async function (text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
      } catch (__) {
        return false;
      }
    }
  };
})();
