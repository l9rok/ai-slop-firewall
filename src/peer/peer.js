(function () {
  "use strict";

  const S = globalThis.AISlopStorage;
  const C = globalThis.AISlopCrypto;
  const U = globalThis.AISlopUtils;

  let identity = null;
  let trusted = [];
  let labels = {};
  let outbox = [];
  let peerSettings = { autoApply: true, shareFeedback: true };

  const $ = function (id) { return document.getElementById(id); };

  function toast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  function renderIdentity() {
    if (!identity) return;
    $("name").value = identity.name || "";
    $("peerId").textContent = identity.id;
    $("peerCode").value = C.encodePeerCode(identity);
  }

  function renderTrusted() {
    const wrap = $("trustedList");
    wrap.innerHTML = "";
    if (!trusted.length) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "Пока никого. Добавьте код пира выше.";
      wrap.appendChild(empty);
      return;
    }
    trusted.forEach(function (peer) {
      const row = document.createElement("div");
      row.className = "peer-item";
      const main = document.createElement("div");
      const name = document.createElement("b");
      name.textContent = peer.name || "Пир";
      const id = document.createElement("span");
      id.textContent = peer.id;
      main.appendChild(name);
      main.appendChild(id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.textContent = "Удалить";
      btn.addEventListener("click", function () {
        if (!confirm("Удалить пира " + (peer.name || peer.id) + " и его метки?")) return;
        removeTrusted(peer.id);
      });
      row.appendChild(main);
      row.appendChild(btn);
      wrap.appendChild(row);
    });
  }

  function renderStats() {
    $("statOutbox").textContent = String(outbox.length);
    $("statReceived").textContent = String(Object.keys(labels).length);
    $("statPeers").textContent = String(trusted.length);
  }

  function renderSettings() {
    $("autoApply").checked = peerSettings.autoApply !== false;
    $("shareFeedback").checked = peerSettings.shareFeedback !== false;
  }

  function renderAll() {
    renderIdentity();
    renderTrusted();
    renderStats();
    renderSettings();
  }

  async function load() {
    identity = await S.getPeerIdentity();
    if (!identity) {
      identity = await C.generateIdentity("User");
      await S.savePeerIdentity(identity);
    }
    trusted = await S.getPeerTrusted();
    labels = await S.getPeerLabels();
    outbox = await S.getPeerOutbox();
    peerSettings = await S.getPeerSettings();
    renderAll();
  }

  async function saveName() {
    if (!identity) return;
    identity.name = String($("name").value || "").trim().slice(0, 60) || identity.name;
    await S.savePeerIdentity(identity);
    renderIdentity();
    toast("Имя сохранено");
  }

  async function verifyPeerIdentity(peer) {
    if (!peer || !peer.id || !peer.publicKeyJwk) throw new Error("Неполный профиль пира");
    const expected = (await C.sha256Hex(JSON.stringify(peer.publicKeyJwk))).slice(0, 16);
    if (expected !== peer.id) throw new Error("Peer ID не совпадает с ключом");
  }

  async function addTrusted() {
    try {
      const peer = C.decodePeerCode($("trustedCode").value);
      await verifyPeerIdentity(peer);
      if (trusted.some(function (item) { return item.id === peer.id; })) {
        toast("Этот пир уже в списке");
        return;
      }
      if (!confirm("Доверять пиру «" + peer.name + "»?\nЕго подписанные метки будут применяться автоматически.")) return;
      trusted.push({ id: peer.id, name: peer.name, publicKeyJwk: peer.publicKeyJwk, addedAt: Date.now() });
      await S.savePeerTrusted(trusted);
      $("trustedCode").value = "";
      renderTrusted();
      renderStats();
      toast("Пир добавлен");
    } catch (err) {
      toast(String(err.message || err));
    }
  }

  async function removeTrusted(peerId) {
    trusted = trusted.filter(function (peer) { return peer.id !== peerId; });
    await S.savePeerTrusted(trusted);
    Object.keys(labels).forEach(function (key) {
      if (labels[key].peerId === peerId) delete labels[key];
    });
    await S.savePeerLabels(labels);
    renderTrusted();
    renderStats();
    toast("Пир удалён");
  }

  async function exportBundle() {
    try {
      outbox = await S.getPeerOutbox();
      if (!outbox.length) {
        toast("Нет ваших меток. Нажмите «Это AI / Это человек» в панели расширения.");
        return;
      }
      const signed = [];
      for (const item of outbox) {
        const payload = {
          fingerprint: item.fingerprint,
          site: item.site,
          label: item.label,
          score: item.score,
          ts: item.ts,
          author: item.author || ""
        };
        const signature = await C.signPayload(identity, payload);
        signed.push(Object.assign({}, payload, { signature: signature }));
      }
      const bundle = {
        format: "ai-slop-peer-bundle",
        version: 1,
        peer: { id: identity.id, name: identity.name, publicKeyJwk: identity.publicKeyJwk },
        labels: signed,
        exportedAt: new Date().toISOString()
      };
      U.downloadJSON("ai-slop-peer-labels.json", bundle);
      $("bundleCode").value = C.encodeBundle(bundle);
      toast("Bundle готов: файл скачан, код в поле");
    } catch (err) {
      toast(String(err.message || err));
    }
  }

  async function importBundle(bundle) {
    if (!bundle || bundle.format !== "ai-slop-peer-bundle" || !bundle.peer || !Array.isArray(bundle.labels)) {
      throw new Error("Неверный формат bundle");
    }
    const peer = bundle.peer;
    await verifyPeerIdentity(peer);
    const valid = [];
    for (const item of bundle.labels) {
      if (!item || !item.signature) continue;
      const ok = await C.verifyPayload(peer.publicKeyJwk, item, item.signature);
      if (ok) valid.push(item);
    }
    if (!valid.length) throw new Error("В bundle нет валидных подписанных меток");
    if (!confirm("Доверять пиру «" + (peer.name || peer.id) + "»?\nБудет применено меток: " + valid.length)) return;

    if (!trusted.some(function (item) { return item.id === peer.id; })) {
      trusted.push({ id: peer.id, name: peer.name, publicKeyJwk: peer.publicKeyJwk, addedAt: Date.now() });
      await S.savePeerTrusted(trusted);
    }
    labels = await S.getPeerLabels();
    valid.forEach(function (item) {
      const key = item.site + ":" + item.fingerprint;
      const existing = labels[key] || null;
      let votes = existing && Array.isArray(existing.votes) ? existing.votes.slice() : [];
      if (!votes.length && existing && existing.peerId && existing.label) {
        votes = [{ peerId: existing.peerId, peerName: existing.peerName, label: existing.label, score: existing.score, ts: existing.ts, author: existing.author || "" }];
      }
      const vote = {
        peerId: peer.id,
        peerName: peer.name || peer.id,
        label: item.label === "ai" ? "ai" : "human",
        score: item.score,
        ts: item.ts,
        author: item.author || ""
      };
      const index = votes.findIndex(function (v) { return v.peerId === peer.id; });
      if (index >= 0) votes[index] = vote;
      else votes.push(vote);
      const consensus = U.peerConsensus({ votes: votes });
      labels[key] = {
        label: consensus.label || vote.label,
        score: item.score,
        peerId: vote.peerId,
        peerName: vote.peerName,
        ts: votes.reduce(function (max, v) { return Math.max(max, Number(v.ts) || 0); }, 0),
        author: vote.author || "",
        votes: votes,
        conflict: consensus.conflict,
        aiWeight: consensus.aiWeight,
        humanWeight: consensus.humanWeight
      };
    });
    await S.savePeerLabels(labels);
    renderTrusted();
    renderStats();
    toast("Применено меток: " + valid.length);
  }

  async function applyCode() {
    try {
      const bundle = C.decodeBundle($("bundleCode").value);
      await importBundle(bundle);
    } catch (err) {
      toast(String(err.message || err));
    }
  }

  async function importFile(file) {
    try {
      const data = await U.readJSONFile(file);
      await importBundle(data);
    } catch (err) {
      toast(String(err.message || err));
    }
  }

  async function copyPeer() {
    const ok = await C.copyText($("peerCode").value);
    toast(ok ? "Код пира скопирован" : "Не удалось скопировать");
  }

  async function copyBundle() {
    if (!$("bundleCode").value) {
      toast("Сначала нажмите «Скачать bundle»");
      return;
    }
    const ok = await C.copyText($("bundleCode").value);
    toast(ok ? "Код меток скопирован" : "Не удалось скопировать");
  }

  async function savePeerSettings() {
    peerSettings = await S.savePeerSettings({
      autoApply: $("autoApply").checked,
      shareFeedback: $("shareFeedback").checked
    });
    toast("Настройки P2P сохранены");
  }

  function bind() {
    $("saveName").addEventListener("click", saveName);
    $("copyPeer").addEventListener("click", copyPeer);
    $("addTrusted").addEventListener("click", addTrusted);
    $("exportBundle").addEventListener("click", exportBundle);
    $("copyBundle").addEventListener("click", copyBundle);
    $("applyCode").addEventListener("click", applyCode);
    $("importFileBtn").addEventListener("click", function () { $("importFile").click(); });
    $("importFile").addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      if (file) importFile(file);
      event.target.value = "";
    });
    $("autoApply").addEventListener("change", savePeerSettings);
    $("shareFeedback").addEventListener("change", savePeerSettings);
    $("openOptions").addEventListener("click", function () { S.openOptions(); });
  }

  bind();
  load().catch(function (err) {
    toast(String(err.message || err));
  });
})();
