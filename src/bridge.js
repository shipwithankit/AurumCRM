// Runs in WhatsApp's own page context. Translates requests from the panel into WA-JS calls.
(() => {
  if (window.__lwcBridge) return;
  window.__lwcBridge = true;
  const TAG = "lwc";
  const lidCache = new Map();

  // isMainReady is set by a one-time event that can fire before WA-JS loads, so check the live state as well.
  const ready = () => {
    try { return !!(window.WPP && WPP.isReady && WPP.conn.isAuthenticated() && (WPP.isFullReady || WPP.conn.isMainReady() || WPP.conn.isMainLoaded())); } catch { return false; }
  };
  const ser = (w) => (w && (w._serialized || String(w))) || "";
  const isChat = (id) => /@(c\.us|lid|g\.us)$/.test(id);
  const isPerson = (id) => /@(c\.us|lid)$/.test(id);

  // WhatsApp now hides some numbers behind "@lid" ids; resolve them so one person is one CRM record.
  async function phoneOf(wid) {
    const id = ser(wid);
    if (/@c\.us$/.test(id)) return id.split("@")[0].split(":")[0];
    if (!/@lid$/.test(id)) return "";
    if (lidCache.has(id)) return lidCache.get(id);
    let phone = "";
    try {
      const e = await WPP.contact.getPnLidEntry(id);
      phone = e && e.phoneNumber ? String(e.phoneNumber.id || ser(e.phoneNumber)).split("@")[0].split(":")[0] : "";
    } catch {}
    if (phone) lidCache.set(id, phone);
    return phone;
  }
  function lastFromMe(chat) {
    try { const l = chat.msgs?.last?.() || chat.lastReceivedKey; return !!(l?.id?.fromMe ?? l?.fromMe); } catch { return true; }
  }
  async function info(chat) {
    const waId = ser(chat.id), c = chat.contact || {}, isGroup = /@g\.us$/.test(waId);
    const phone = isGroup ? "" : await phoneOf(chat.id);
    return {
      waId, key: phone ? phone + "@c.us" : waId, phone, isGroup,
      isMyContact: !!c.isMyContact || !!c.isAddressBookContact,
      name: c.name || chat.formattedTitle || c.verifiedName || c.pushname || chat.name || (phone ? "+" + phone : waId),
      unread: Math.max(0, chat.unreadCount || 0), last: chat.t || 0, archived: !!chat.archive, mine: lastFromMe(chat),
    };
  }
  async function target(id, phone) {
    if (WPP.chat.get(id)) return id;
    if (phone && WPP.chat.get(phone + "@c.us")) return phone + "@c.us";
    if (!isPerson(id) && !phone) return id;
    const q = await WPP.contact.queryExists(phone ? phone + "@c.us" : id);
    if (!q) throw new Error("This number is not on WhatsApp");
    return ser(q.lid || q.wid);
  }
  const textOf = (m) => (m.type === "chat" ? String(m.body || "") : String(m.caption || (m.type === "poll_creation" ? m.pollName || "" : "")));

  // Chats we are sending to right now, so our own automatic sends are not mistaken for you typing.
  const autoSending = new Map();
  async function withAuto(ids, fn) {
    ids = [...new Set(ids.filter(Boolean))];
    const add = (n) => ids.forEach((id) => autoSending.set(id, Math.max(0, (autoSending.get(id) || 0) + n)));
    add(1);
    try { return await fn(); } finally { setTimeout(() => add(-1), 6000); }
  }

  const ops = {
    ping: () => ({ ready: ready() }),
    active: async () => { const c = WPP.chat.getActiveChat(); return c && isChat(ser(c.id)) ? info(c) : null; },
    chats: async () => Promise.all((await WPP.chat.list()).filter((c) => isChat(ser(c.id))).map(info)),
    open: async ({ id, phone }) => { await WPP.chat.openChatBottom(await target(id, phone)); return true; },
    filter: async ({ type, ids }) => { await WPP.chat.setChatList(type, ids); return true; },
    exists: async ({ phone }) => {
      const q = await WPP.contact.queryExists(phone + "@c.us");
      return q ? { id: ser(q.wid), business: !!q.biz } : null;
    },
    labels: async () => (await WPP.labels.getAllLabels()).map((l) => ({ id: String(l.id), name: l.name, count: l.count || 0 })),
    labelChats: async ({ id }) => Promise.all((await WPP.chat.list({ withLabels: [id] })).filter((c) => isChat(ser(c.id))).map(info)),
    label: async ({ id, phone, label, remove }) => { await WPP.labels.addOrRemoveLabels(await target(id, phone), { labelId: label, type: remove ? "remove" : "add" }); return true; },
    groups: async () => Promise.all((await WPP.chat.list({ onlyGroups: true })).map(info)),
    groupAdd: async ({ group, id, phone }) => { await WPP.group.addParticipants(group, await target(id, phone)); return true; },
    markRead: async ({ id }) => { await WPP.chat.markIsRead(id); return true; },
    history: async ({ id, phone, count }) => {
      const list = await WPP.chat.getMessages(await target(id, phone), { count: count || 15 });
      return list.map((m) => ({ id: ser(m.id), fromMe: !!m.id?.fromMe, type: m.type, text: textOf(m).slice(0, 4000), t: m.t })).filter((m) => m.text || /ptt|audio|image|video|document|sticker/.test(m.type || ""));
    },
    media: async ({ msgId }) => {
      const blob = await WPP.chat.downloadMedia(msgId);
      if (blob.size > 20 * 1048576) throw new Error("This file is larger than 20 MB");
      return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res({ data: r.result, mime: blob.type }); r.onerror = () => rej(new Error("Could not read the file")); r.readAsDataURL(blob); });
    },
    status: async ({ kind, text, file, bg }) => {
      if (kind === "text") await WPP.status.sendTextStatus(text, { backgroundColor: bg || "#0b6b4f", font: 1 });
      else if (kind === "image") await WPP.status.sendImageStatus(file.data, { caption: text || "" });
      else await WPP.status.sendVideoStatus(file.data, { caption: text || "" });
      return true;
    },
    send: async ({ id, phone, msg, typing }) => {
      const to = await target(id, phone);
      const o = { waitForAck: true, markIsRead: false, linkPreview: false, detectMentioned: false, delay: typing || 0 };
      const m = msg;
      const r = await withAuto([to, id, ser(WPP.chat.get(to)?.id), phone && phone + "@c.us"], () => {
        switch (m.type) {
          case "media": return WPP.chat.sendFileMessage(to, m.file.data, { ...o, type: "auto-detect", filename: m.file.name, caption: m.text || "" });
          case "voice": return WPP.chat.sendFileMessage(to, m.file.data, { ...o, type: "audio", isPtt: true, filename: m.file.name });
          case "poll": return WPP.chat.sendCreatePollMessage(to, m.text, m.options, { ...o, selectableCount: m.multi ? 0 : 1 });
          case "contact": return WPP.chat.sendVCardContactMessage(to, { id: m.phone + "@c.us", name: m.name || m.phone }, o);
          case "location": return WPP.chat.sendLocationMessage(to, { ...o, lat: Number(m.lat), lng: Number(m.lng), name: m.name || "", address: m.text || "" });
          case "list": return WPP.chat.sendListMessage(to, { ...o, buttonText: m.button || "Choose", description: m.text, sections: [{ title: m.name || "Options", rows: m.options.map((t, i) => ({ rowId: "o" + i, title: t, description: "" })) }] });
          default: return WPP.chat.sendTextMessage(to, m.text, o);
        }
      });
      const res = r && r.sendMsgResult && r.sendMsgResult.messageSendResult;
      if (res && res !== "OK") throw new Error("WhatsApp reported: " + res);
      return { id: ser(r && r.id), to };
    },
  };

  const post = (m) => window.postMessage({ [TAG]: true, ...m }, location.origin);
  window.addEventListener("message", async (e) => {
    const m = e.data;
    if (e.source !== window || !m || !m[TAG] || m.dir !== "req") return;
    try {
      if (!Object.hasOwn(ops, m.op)) throw new Error("Unknown request");
      if (m.op !== "ping" && !ready()) throw new Error("WhatsApp is still loading");
      post({ dir: "res", id: m.id, value: await ops[m.op](m.args || {}) });
    } catch (err) {
      post({ dir: "res", id: m.id, error: String((err && err.message) || err) });
    }
  });

  const hook = setInterval(() => {
    if (!ready()) return;
    clearInterval(hook);
    post({ dir: "evt", name: "ready" });
    WPP.on("chat.active_chat", () => post({ dir: "evt", name: "active" }));
    WPP.on("chat.new_message", async (msg) => {
      try {
        if (!msg || !msg.id) return;
        const chat = msg.chat || WPP.chat.get(msg.id.remote);
        const cid = chat && ser(chat.id);
        if (!chat || !isChat(cid)) return;
        const data = { msgId: ser(msg.id), ts: (msg.t || 0) * 1000, info: await info(chat), type: msg.type, text: textOf(msg) };
        if (msg.id.fromMe) post({ dir: "evt", name: "outgoing", data: { ...data, auto: [cid, data.info.key].some((x) => autoSending.get(x) > 0) } });
        else post({ dir: "evt", name: "message", data });
      } catch {}
    });
    // A poll vote counts as a reply, so flow menus can use polls.
    WPP.on("chat.poll_response", async (p) => {
      try {
        const names = (p.selectedOptions || []).map((o) => o && o.name).filter(Boolean);
        const chat = WPP.chat.get(ser(p.chatId));
        if (!names.length || !chat || !isPerson(ser(chat.id))) return;
        if (isPerson(ser(p.sender)) && ser(p.sender) !== ser(chat.id) && ser(p.sender) === ser(WPP.conn.getMyUserId?.())) return;
        post({ dir: "evt", name: "message", data: { msgId: ser(p.msgId) + ":" + names.join("|"), ts: Date.now(), info: await info(chat), type: "poll", text: names[0] } });
      } catch {}
    });
  }, 1000);
})();
