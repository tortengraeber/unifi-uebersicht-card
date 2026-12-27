/*
 * UniFi-Übersicht: Dashboard-Karte für Home Assistant
 * Findet alle Entitäten der offiziellen UniFi-Network-Integration selbst.
 * MIT License
 *
 * type: custom:unifi-uebersicht-card
 * title: Netzwerk            # optional
 * wan_port: 5                # optional, sonst automatisch
 * vlans: { 1: Heimnetz, 2: Gast }   # optional, Namen für VLANs
 * names: { "aa:bb:cc:dd:ee:ff": Drucker }  # optional, eigene Gerätenamen
 * swap_client_rates: false   # optional, falls Down/Up bei Clients vertauscht ist
 */
(() => {
  const VERSION = "1.1.0";
  const MAC = "[0-9a-f]{2}(?::[0-9a-f]{2}){5}";
  const RE_PREFIXED = new RegExp(`^(.+?)-(${MAC})(?:_(\\d+))?$`, "i");
  const RE_MAC = new RegExp(`^${MAC}$`, "i");
  const CLIENT_KEYS = new Set(["rx", "tx", "uptime", "wired_speed", "block"]);
  const PORT_KEYS = new Set(["port_rx", "port_tx", "port_link_speed", "poe_power", "poe", "port"]);
  const RE_GATEWAY = /^(UCG|UDM|UDR|UDW|UX|UXG|USG|UGW|EFG)|Gateway|Dream/i;
  const RE_AP = /^(U[67]|UAP|UAL|UWB|U2|E7)|Access Point/i;
  const HOUR = 3600e3;
  const MOVES = ["touchstart", "touchmove", "scroll"];
  const TO_MBIT = {
    "bit/s": 1e-6,
    "kbit/s": 1e-3,
    "Mbit/s": 1,
    "Gbit/s": 1e3,
    "B/s": 8e-6,
    "kB/s": 8e-3,
    "MB/s": 8,
    "GB/s": 8e3,
    "KiB/s": (8 * 1024) / 1e6,
    "MiB/s": (8 * 1048576) / 1e6,
    "GiB/s": (8 * 1073741824) / 1e6,
  };

  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const icon = (n) => `<ha-icon icon="mdi:${n}"></ha-icon>`;
  const nf = (v, d = 0) => v.toLocaleString("de", { maximumFractionDigits: d, minimumFractionDigits: d });
  const usable = (s) => !!s && s.state !== "unavailable" && s.state !== "unknown";
  const rateText = (m) => {
    if (m == null) return "–";
    if (m >= 1000) return `${nf(m / 1000, 1)} Gbit/s`;
    if (m >= 10) return `${nf(m)} Mbit/s`;
    if (m >= 0.1) return `${nf(m, 1)} Mbit/s`;
    return `${nf(m * 1000)} kbit/s`;
  };
  const speedText = (m) => (m >= 1000 ? `${nf(m / 1000, m % 1000 ? 1 : 0)}G` : `${nf(m)}M`);
  const byName = (a, b) => a.name.localeCompare(b.name, "de", { numeric: true, sensitivity: "base" });
  const ipKey = (ip) =>
    String(ip || "")
      .split(".")
      .map((p) => p.padStart(3, "0"))
      .join(".");

  /* Gleicht vorhandene Elemente an, statt sie neu zu erzeugen. Sonst springt die Seite auf iOS beim Scrollen. */
  const patch = (from, to) => {
    const a = [...from.childNodes],
      b = [...to.childNodes];
    b.forEach((n, i) => {
      const o = a[i];
      if (!o) return void from.appendChild(n);
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) return void o.replaceWith(n);
      if (n.nodeType !== 1) {
        if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
        return;
      }
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of [...n.attributes])
        if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      if (o.localName !== "ha-icon") patch(o, n);
    });
    a.slice(b.length).forEach((n) => n.remove());
  };

  const CSS = `
  :host{display:block;container-type:inline-size;--ok:var(--success-color,#2e9e5b);--bad:var(--error-color,#d33);
    --warn:var(--warning-color,#d98200);--acc:var(--primary-color,#0a84d6);--mut:var(--secondary-text-color,#666);
    --line:var(--divider-color,#ddd);--soft:color-mix(in srgb,var(--primary-text-color,#111) 5%,transparent)}
  ha-card{padding:20px;color:var(--primary-text-color);font-size:14px;line-height:1.4;font-variant-numeric:tabular-nums}
  *{box-sizing:border-box}
  ha-icon{--mdc-icon-size:18px;width:var(--mdc-icon-size);height:var(--mdc-icon-size);display:inline-flex;flex:none}
  h2,h3,p{margin:0}
  h2{font-size:22px;font-weight:500;line-height:1.25}
  h3{font-size:16px;font-weight:500;margin:28px 0 10px}
  button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;text-align:left;cursor:pointer}
  button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
  .mut{color:var(--mut)} .ok{color:var(--ok)} .bad{color:var(--bad)} .warn{color:var(--warn)}
  .top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:24px;align-items:end}
  .state{display:flex;gap:8px;align-items:center;margin-top:4px}
  .rates{display:flex;gap:28px;margin-top:18px;flex-wrap:wrap}
  .rate b{display:block;font-size:26px;font-weight:500;line-height:1.15;white-space:nowrap}
  .rate span{display:flex;align-items:center;gap:4px;color:var(--mut)}
  .rate.d ha-icon{color:var(--acc)} .rate.u ha-icon{color:var(--warn)}
  .chart svg{display:block;width:100%;height:96px;overflow:visible}
  .chart .ax{display:flex;justify-content:space-between;color:var(--mut);font-size:12px;margin-top:4px}
  .dev{border-top:1px solid var(--line);padding:14px 0;margin-left:calc(var(--lvl)*28px);position:relative}
  .dev[data-l]:not([data-l="0"])::before{content:"";position:absolute;left:-17px;top:0;height:27px;width:11px;
    border-left:2px solid var(--line);border-bottom:2px solid var(--line);border-bottom-left-radius:6px}
  .dh{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  .dn{display:flex;align-items:center;gap:10px;min-width:220px;flex:1}
  .dn>ha-icon{--mdc-icon-size:24px}
  .dn b{font-weight:500;font-size:15px;display:block;overflow-wrap:anywhere}
  .stats{display:flex;gap:18px;flex-wrap:wrap}
  .stats button span{display:block;font-size:12px;color:var(--mut)}
  .ports{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
  .port{width:74px;border-radius:6px;padding:6px 8px;background:var(--soft);font-size:12px;line-height:1.35;min-height:58px;
    display:flex;flex-direction:column;border-bottom:3px solid transparent}
  .port .n{display:flex;justify-content:space-between;color:var(--mut)}
  .port .n ha-icon{--mdc-icon-size:13px;color:var(--warn)}
  .port .s{font-size:14px;font-weight:500}
  .port.up{border-bottom-color:var(--ok);background:color-mix(in srgb,var(--ok) 12%,transparent)}
  .port.down{color:var(--mut)} .port.down .s{font-weight:400}
  .port.wan{border-bottom-color:var(--acc);background:color-mix(in srgb,var(--acc) 13%,transparent)}
  .port:hover,.row:hover,.wl:hover{filter:brightness(.96)}
  .wls{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
  .wl{display:flex;align-items:center;gap:10px;background:var(--soft);border-radius:8px;padding:10px 12px}
  .wl div{flex:1;min-width:0} .wl b{font-weight:500;display:block;overflow-wrap:anywhere}
  .wl .c{font-size:20px;font-weight:500}
  .tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:6px}
  .tools input{flex:1;min-width:180px;font:inherit;color:inherit;background:var(--soft);border:1px solid var(--line);
    border-radius:8px;padding:8px 12px;height:40px}
  .seg{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
  .seg button{padding:0 14px;height:38px} .seg button+button{border-left:1px solid var(--line)}
  .seg button[aria-pressed=true]{background:color-mix(in srgb,var(--acc) 16%,transparent);font-weight:500}
  .grp{display:flex;gap:8px;align-items:center;font-weight:500;padding:16px 0 6px}
  .grp .mut{font-weight:400}
  .row{display:grid;grid-template-columns:22px minmax(0,2fr) 120px minmax(0,1.2fr) minmax(0,1fr) 190px;gap:12px;
    width:100%;align-items:center;padding:8px 0;border-top:1px solid var(--line);min-height:40px}
  .norate .row{grid-template-columns:22px minmax(0,2fr) 120px minmax(0,1.2fr) minmax(0,1fr)}
  .row>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .row .r{display:flex;justify-content:flex-end;gap:12px}
  .row .r span{min-width:84px;text-align:right}
  .row.off{color:var(--mut)}
  .sub{display:none}
  summary{cursor:pointer;padding:16px 0 8px;font-weight:500}
  .hint{margin-top:28px;border-radius:8px;background:var(--soft);padding:14px 16px}
  .hint p+p{margin-top:4px}
  .wlp{margin-top:8px} .wlp .chart{margin-top:12px}
  .clp{margin:4px 0 14px} .clp .chart{margin-top:12px} .clp .seg{margin-top:12px;width:max-content;max-width:100%}
  .facts{display:flex;flex-wrap:wrap;gap:8px 24px;margin-top:10px} .facts span span{display:block;font-size:12px;color:var(--mut)}
  .bar{position:relative;height:12px;border-radius:4px;overflow:hidden;background:var(--line);margin-top:6px}
  .bar i{position:absolute;top:0;bottom:0;background:var(--ok)}
  .act{display:flex;gap:10px;margin-top:12px;flex-wrap:wrap}
  .btn{min-height:40px;padding:8px 16px;border-radius:8px;border:1px solid var(--line);font-weight:500}
  .btn.pri{background:var(--acc);border-color:var(--acc);color:var(--text-primary-color,#fff)}
  .btn[disabled]{opacity:.6;cursor:default}
  @container (max-width:720px){
    ha-card{padding:16px}
    .top{grid-template-columns:minmax(0,1fr)}
    .rates{display:grid;grid-template-columns:repeat(3,auto);justify-content:space-between;gap:12px} .rate b{font-size:20px}
    .dev{margin-left:calc(var(--lvl)*18px)} .dev[data-l]:not([data-l="0"])::before{left:-12px;width:8px}
    .port{width:calc(25% - 5px);min-width:66px}
    .row,.norate .row{grid-template-columns:22px minmax(0,1fr) auto}
    .row .w{display:none} .row .r{flex-direction:column;gap:0} .row .r span{min-width:0}
    .norate .row .r{display:none}
    .sub{display:block;font-size:12px;color:var(--mut);overflow:hidden;text-overflow:ellipsis}
  }`;

  class UnifiUebersichtCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._group = "conn";
      this._query = "";
      this._history = {};
      this._html = {};
      this._onMove = () => {
        this._moved = Date.now();
      };
    }

    static getStubConfig() {
      return { title: "Netzwerk" };
    }
    static getConfigForm() {
      return {
        schema: [
          { name: "title", selector: { text: {} } },
          { name: "wan_port", selector: { number: { min: 1, max: 60, mode: "box" } } },
          { name: "swap_client_rates", selector: { boolean: {} } },
          { name: "vlans", selector: { object: {} } },
          { name: "names", selector: { object: {} } },
        ],
        computeLabel: (s) =>
          ({
            title: "Titel",
            wan_port: "WAN-Port (leer = automatisch)",
            swap_client_rates: "Download/Upload bei Clients tauschen",
            vlans: "VLAN-Namen (Nummer: Name)",
            names: "Gerätenamen (MAC: Name)",
          })[s.name],
      };
    }

    setConfig(config) {
      this._config = config || {};
      this._names = Object.fromEntries(
        Object.entries(this._config.names || {}).map(([k, v]) => [k.toLowerCase(), v]),
      );
      this._html = {};
      this._schedule();
    }
    getCardSize() {
      return 14;
    }
    getGridOptions() {
      return { columns: "full", min_columns: 6 };
    }

    set hass(hass) {
      const old = this._hass;
      this._hass = hass;
      if (!this._index && !this._loading) return void this._load();
      if (old && old.entities !== hass.entities) {
        clearTimeout(this._reload);
        this._reload = setTimeout(() => this._load(), 1500);
      }
      if (this._index && (!old || this._index.ids.some((id) => old.states[id] !== hass.states[id])))
        this._schedule();
    }

    disconnectedCallback() {
      for (const ev of MOVES) window.removeEventListener(ev, this._onMove, { capture: true });
      clearTimeout(this._timer);
      clearTimeout(this._reload);
      this._timer = null;
    }
    connectedCallback() {
      this._schedule();
      for (const ev of MOVES) window.addEventListener(ev, this._onMove, { passive: true, capture: true });
    }

    _schedule() {
      if (this._timer || !this._hass) return;
      const run = () => {
        /* Während des Scrollens nichts verändern, danach nachholen */
        if (this._html.top && Date.now() - (this._moved || 0) < 600) this._timer = setTimeout(run, 300);
        else {
          this._timer = null;
          this._render();
        }
      };
      this._timer = setTimeout(run, this._html.top ? 700 : 0);
    }

    async _load() {
      this._loading = true;
      try {
        const list = await this._hass.callWS({ type: "config/entity_registry/list" });
        this._error = null;
        this._buildIndex(list.filter((e) => e.platform === "unifi"));
        this._loadHistory();
      } catch (err) {
        this._error = err?.message || String(err);
        this._index = this._index || {
          ids: [],
          devs: new Map(),
          clients: new Map(),
          wlans: new Map(),
          disabled: [],
        };
      }
      this._loading = false;
      this._schedule();
    }

    /* Ordnet Registry-Einträge anhand der unique_id Geräten, Ports, Clients und WLANs zu. */
    _buildIndex(entries) {
      const ix = { ids: [], devs: new Map(), clients: new Map(), wlans: new Map(), disabled: [] };
      const get = (map, key, make) => {
        if (!map.has(key)) map.set(key, make());
        return map.get(key);
      };
      const dev = (mac) => get(ix.devs, mac, () => ({ mac, e: {}, ports: new Map(), lat: [], gw: false }));
      const client = (mac) => get(ix.clients, mac, () => ({ mac, e: {} }));
      for (const r of entries) {
        const uid = String(r.unique_id);
        const domain = r.entity_id.split(".")[0];
        const on = !r.disabled_by;
        let wanted = false;
        if (domain === "device_tracker") {
          if (RE_MAC.test(uid)) {
            const d = dev(uid.toLowerCase());
            d.device_id = r.device_id || d.device_id;
            if (on) d.e.tracker = r.entity_id;
          } else {
            const m = uid.match(RE_PREFIXED);
            if (!m) continue;
            wanted = true;
            if (on) client(m[2].toLowerCase()).e.tracker = r.entity_id;
          }
        } else if (uid.startsWith("wlan_clients-") || uid.startsWith("wlan-")) {
          const id = uid.slice(uid.indexOf("-") + 1);
          const w = get(ix.wlans, id, () => ({ id, e: {} }));
          w.device_id = r.device_id || w.device_id;
          if (on) w.e[domain === "switch" ? "switch" : "clients"] = r.entity_id;
        } else {
          const m = uid.match(RE_PREFIXED);
          if (!m) continue;
          const key = m[1].toLowerCase(),
            mac = m[2].toLowerCase(),
            idx = m[3];
          if (CLIENT_KEYS.has(key)) {
            if (on) client(mac).e[key] = r.entity_id;
          } else if (PORT_KEYS.has(key) && idx) {
            const d = dev(mac);
            /* Ports können eigene Untergeräte sein: ihr Name darf nicht zum Gerätenamen werden */
            const portReg = this._hass.devices?.[r.device_id] || {};
            d.port_parent = portReg.via_device_id || r.device_id || d.port_parent;
            const p = get(d.ports, +idx, () => ({ idx: +idx, e: {}, label: "" }));
            if (portReg.via_device_id) p.name = portReg.name_by_user || portReg.name || "";
            const label = `${r.original_name || ""} ${p.name || ""}`;
            if (/wan|internet/i.test(label)) p.wanName = true;
            if (on) p.e[key] = r.entity_id;
            wanted = domain === "sensor";
          } else if (/_latency$/.test(key)) {
            const d = dev(mac);
            d.gw = true;
            d.device_id = r.device_id || d.device_id;
            if (on) d.lat.push(r.entity_id);
            wanted = /(^|_)wan_|_wan$/.test(key.replace(/_latency$/, ""));
          } else if (!idx && (domain === "sensor" || domain === "update")) {
            const d = dev(mac);
            d.device_id = r.device_id || d.device_id;
            const name = domain === "update" ? "update" : key;
            if (on && !(name === "update" && d.e.update && key !== "device_update")) d.e[name] = r.entity_id;
            wanted = key === "device_clients";
          }
        }
        if (on) ix.ids.push(r.entity_id);
        else if (wanted && r.disabled_by === "integration")
          ix.disabled.push({ id: r.entity_id, client: domain === "device_tracker" });
      }
      this._index = ix;
    }

    _st(id) {
      return id ? this._hass.states[id] : undefined;
    }
    _num(id) {
      const s = this._st(id);
      if (!usable(s)) return null;
      const n = parseFloat(s.state);
      return Number.isFinite(n) ? n : null;
    }
    _mbit(id) {
      const n = this._num(id);
      return n == null ? null : n * (TO_MBIT[this._st(id).attributes.unit_of_measurement] ?? 1);
    }
    _uptime(id) {
      const s = this._st(id);
      if (!usable(s)) return null;
      const ms = Date.now() - Date.parse(s.state);
      if (!(ms >= 0)) return null;
      const h = Math.floor(ms / HOUR);
      return h >= 48 ? `${Math.floor(h / 24)} Tage` : h >= 1 ? `${h} Std.` : `${Math.floor(ms / 6e4)} Min.`;
    }
    _vlan(v) {
      if (v == null || v === "") return null;
      const n = (this._config.vlans || {})[v];
      return n ? `${n} (VLAN ${v})` : `VLAN ${v}`;
    }

    _model() {
      const ix = this._index,
        H = this._hass;
      const devs = [...ix.devs.values()].map((d) => {
        const reg = H.devices?.[d.device_id || d.port_parent] || {};
        const st = this._st(d.e.device_state),
          tr = this._st(d.e.tracker);
        const model = reg.model || "";
        let online = null,
          text = "Status unbekannt";
        if (usable(st)) {
          online = /^connected$/i.test(st.state);
          text = online ? "Online" : H.formatEntityState ? H.formatEntityState(st) : st.state;
        } else if (usable(tr)) {
          online = tr.state === "home";
          text = online ? "Online" : "Offline";
        } else if (st || tr) {
          online = false;
          text = "Nicht erreichbar";
        }
        const up = this._st(d.e.device_uplink_mac);
        return {
          ...d,
          name: reg.name_by_user || reg.name || d.mac,
          model,
          online,
          text,
          gw: d.gw || RE_GATEWAY.test(model),
          ap: RE_AP.test(model),
          uplink: usable(up) ? up.state.toLowerCase() : null,
          children: [],
          wifi: 0,
        };
      });
      const map = new Map(devs.map((d) => [d.mac, d]));

      const clients = [];
      for (const c of ix.clients.values()) {
        const t = this._st(c.e.tracker);
        if (!t || map.has(c.mac)) continue;
        const a = t.attributes,
          online = t.state === "home";
        const bl = this._st(c.e.block);
        let down = this._mbit(c.e.tx),
          up = this._mbit(c.e.rx);
        if (this._config.swap_client_rates) [down, up] = [up, down];
        const ap = a.ap_mac ? map.get(String(a.ap_mac).toLowerCase()) : null;
        const wifi = !!a.essid;
        if (online && wifi && ap) ap.wifi++;
        clients.push({
          mac: c.mac,
          id: c.e.tracker,
          online,
          wifi,
          down,
          up,
          ssid: a.essid,
          ap,
          name: this._names[c.mac] || a.friendly_name || a.name || a.host_name || c.mac,
          ip: a.ip || "",
          vlan: a.vlan,
          guest: a.is_guest === true,
          blocked: bl?.state === "off",
        });
      }

      const roots = [];
      const gw = devs.find((d) => d.gw);
      for (const d of devs) {
        let p = d.uplink ? map.get(d.uplink) : null;
        if (!p && gw && d !== gw) p = gw;
        if (p && p !== d && d !== gw) {
          d.parent = p;
          p.children.push(d);
        } else roots.push(d);
      }
      const order = [],
        seen = new Set();
      const walk = (d, l) => {
        if (seen.has(d)) return;
        seen.add(d);
        order.push([d, l]);
        d.children.sort((a, b) => a.ap - b.ap || byName(a, b)).forEach((x) => walk(x, l + 1));
      };
      roots.sort((a, b) => b.gw - a.gw || byName(a, b)).forEach((d) => walk(d, 0));
      devs.forEach((d) => walk(d, 0));

      const wlans = [...ix.wlans.values()]
        .map((w) => {
          const reg = H.devices?.[w.device_id] || {};
          return {
            ...w,
            name: reg.name_by_user || reg.name || "WLAN",
            n: this._num(w.e.clients),
            on: this._st(w.e.switch)?.state,
          };
        })
        .sort(byName);
      return { order, gw, wan: this._wanPort(gw), clients, wlans };
    }

    _wanPort(gw) {
      if (!gw) return null;
      const ports = [...gw.ports.values()];
      if (this._config.wan_port) return gw.ports.get(Number(this._config.wan_port)) || null;
      const named = ports.find((p) => p.wanName);
      if (named) return named;
      /* UCG Ultra/Max: fünf Ports, der letzte ist WAN */
      return ports.length === 5 ? gw.ports.get(5) || null : null;
    }

    async _loadHistory() {
      const { wan } = this._model();
      const ids = wan ? [wan.e.port_rx, wan.e.port_tx].filter(Boolean) : [];
      if (!ids.length) return;
      try {
        const res = await this._hass.callWS({
          type: "history/history_during_period",
          entity_ids: ids,
          minimal_response: true,
          no_attributes: true,
          start_time: new Date(Date.now() - HOUR).toISOString(),
        });
        for (const id of ids) {
          const f = TO_MBIT[this._st(id)?.attributes.unit_of_measurement] ?? 1;
          this._history[id] = (res[id] || [])
            .map((p) => [p.lu * 1000, parseFloat(p.s) * f])
            .filter((p) => Number.isFinite(p[1]));
        }
        this._schedule();
      } catch (_) {
        /* ohne Verlauf bleibt nur die Live-Anzeige */
      }
    }

    _series(id) {
      if (!id) return [];
      const h = (this._history[id] = this._history[id] || []);
      const s = this._st(id),
        v = this._mbit(id);
      if (v != null) {
        const t = Date.parse(s.last_updated || s.last_changed);
        if (t && (!h.length || t > h[h.length - 1][0])) h.push([t, v]);
      }
      const from = Date.now() - HOUR;
      while (h.length > 1 && h[1][0] < from) h.shift();
      return h;
    }

    _chart(wan) {
      const now = Date.now(),
        from = now - HOUR,
        W = 600,
        Hh = 96;
      const d = this._series(wan?.e.port_rx),
        u = this._series(wan?.e.port_tx);
      if (d.length + u.length < 4) return "";
      const max = Math.max(1, ...d.map((p) => p[1]), ...u.map((p) => p[1]));
      const x = (t) => (((Math.max(t, from) - from) / HOUR) * W).toFixed(1);
      const y = (v) => (Hh - (v / max) * (Hh - 4)).toFixed(1);
      const path = (s) =>
        s.map((p, i) => (i ? `H${x(p[0])}V${y(p[1])}` : `M${x(p[0])} ${y(p[1])}`)).join("") + `H${W}`;
      const line = (s, c) =>
        s.length
          ? `<path d="${path(s)}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`
          : "";
      const area = d.length
        ? `<path d="${path(d)}V${Hh}H${x(d[0][0])}Z" fill="var(--acc)" opacity=".14"/>`
        : "";
      return `<div class="chart"><svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Internet-Datenrate der letzten Stunde">
        <path d="M0 ${Hh}H${W}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>${area}${line(d, "var(--acc)")}${line(u, "var(--warn)")}</svg>
        <div class="ax"><span>vor 1 Std.</span><span>Spitze ${rateText(max)}</span><span>jetzt</span></div></div>`;
    }

    _top(m) {
      const on = m.clients.filter((c) => c.online).length;
      const bad = m.order.filter(([d]) => d.online === false).map(([d]) => d);
      const upd = m.order.filter(([d]) => this._st(d.e.update)?.state === "on").map(([d]) => d);
      const state = bad.length
        ? `<span class="bad">${icon("alert-circle")}</span><span><b class="bad">${esc(bad.map((d) => d.name).join(", "))}</b> ${bad.length > 1 ? "sind" : "ist"} nicht online</span>`
        : m.order.length
          ? `<span class="ok">${icon("check-circle")}</span><span>Alle Netzwerkgeräte online</span>`
          : `<span>Keine UniFi-Geräte gefunden</span>`;
      const lat = (m.gw?.lat || []).map((id) => this._num(id)).filter((v) => v > 0);
      const rate = (cls, ic, label, id) =>
        `<button class="rate ${cls}" data-id="${esc(id)}"><b>${rateText(this._mbit(id))}</b><span>${icon(ic)}${label}</span></button>`;
      const w = m.wan?.e || {};
      return `<div class="top"><div><h2>${esc(this._config.title ?? "Netzwerk")}</h2>
        <div class="state">${state}</div>
        <p class="mut">${on} ${on === 1 ? "Client" : "Clients"} verbunden${upd.length ? `, Update für ${esc(upd.map((d) => d.name).join(", "))} verfügbar` : ""}</p>
        <div class="rates">${w.port_rx ? rate("d", "arrow-down", "Download", w.port_rx) : ""}${w.port_tx ? rate("u", "arrow-up", "Upload", w.port_tx) : ""}
        ${lat.length ? `<div class="rate"><b>${nf(Math.min(...lat))} ms</b><span>Latenz</span></div>` : ""}</div></div>${this._chart(m.wan)}</div>`;
    }

    _port(p, wan) {
      const s = this._num(p.e.port_link_speed),
        hasSpeed = !!p.e.port_link_speed;
      const poe = this._num(p.e.poe_power);
      const rx = this._mbit(p.e.port_rx),
        tx = this._mbit(p.e.port_tx);
      const isWan = p === wan;
      const traffic = (rx || 0) + (tx || 0);
      const up = hasSpeed ? s > 0 : traffic > 0 || poe > 0;
      const known = this._num(p.e.port_link_speed) != null || rx != null || tx != null;
      const id = p.e.port_link_speed || p.e.port_rx || p.e.port_tx || p.e.poe_power || p.e.poe || p.e.port;
      const tip = [
        `Port ${p.idx}${isWan ? " (WAN)" : ""}`,
        p.name && p.name !== `Port ${p.idx}` && p.name,
        up ? (s ? `Link ${speedText(s)}` : "aktiv") : known ? "kein Link" : "keine Daten",
        rx != null && `Empfang ${rateText(rx)}`,
        tx != null && `Senden ${rateText(tx)}`,
        poe > 0 && `PoE ${nf(poe, 1)} W`,
      ]
        .filter(Boolean)
        .join(", ");
      return `<button class="port ${up ? "up" : "down"} ${isWan && up ? "wan" : ""}" data-id="${esc(id)}" title="${esc(tip)}" aria-label="${esc(tip)}">
        <span class="n"><span>${isWan ? "WAN" : p.idx}</span>${poe > 0 ? icon("flash") : ""}</span>
        <span class="s">${up ? (s ? speedText(s) : "aktiv") : known ? "frei" : "–"}</span>
        ${poe > 0 ? `<span>${nf(poe, 1)} W</span>` : ""}</button>`;
    }

    _devices(m) {
      if (!m.order.length) return "";
      return (
        `<h3>Geräte und Ports</h3>` +
        m.order
          .map(([d, l]) => {
            const stat = (id, label, val, cls = "") =>
              id && val != null
                ? `<button data-id="${esc(id)}"><span>${label}</span><b class="${cls}" style="font-weight:500">${esc(val)}</b></button>`
                : "";
            const pct = (id) => {
              const n = this._num(id);
              return n == null ? null : `${nf(n)} %`;
            };
            const lim = (id, w) => (this._num(id) >= w ? "warn" : "");
            const e = d.e,
              temp = this._num(e.device_temperature);
            const n = this._num(e.device_clients) ?? (d.ap ? d.wifi : null);
            const watts = [...d.ports.values()].map((p) => this._num(p.e.poe_power)).filter((v) => v != null);
            const ports = [...d.ports.values()]
              .filter((p) => Object.keys(p.e).length)
              .sort((a, b) => a.idx - b.idx);
            /* Access Points mit nur einem LAN-Port (Uplink) ohne Portleiste, damit alle gleich aussehen */
            const showPorts = d.ap ? ports.length > 1 : ports.length > 0;
            const ic = d.gw ? "router-network" : d.ap ? "access-point" : "switch";
            const main = e.device_state || e.tracker;
            return `<div class="dev" data-l="${Math.min(l, 4)}" style="--lvl:${Math.min(l, 4)}"><div class="dh">
          <button class="dn" ${main ? `data-id="${esc(main)}"` : ""}>${icon(ic)}<span><b>${esc(d.name)}</b>
          <span class="${d.online ? "ok" : d.online === false ? "bad" : "mut"}">${esc(d.text)}</span><span class="mut">${d.model ? `, ${esc(d.model)}` : ""}</span></span></button>
          <div class="stats">${this._st(e.update)?.state === "on" ? stat(e.update, "Firmware", "Update", "warn") : ""}
          ${stat(main, "Clients", n == null ? null : nf(n))}
          ${stat(e.cpu_utilization, "CPU", pct(e.cpu_utilization), lim(e.cpu_utilization, 85))}
          ${stat(e.memory_utilization, "RAM", pct(e.memory_utilization), lim(e.memory_utilization, 90))}
          ${stat(e.device_temperature, "Temperatur", temp == null ? null : `${nf(temp)} ${this._st(e.device_temperature).attributes.unit_of_measurement || "°C"}`)}
          ${
            watts.length
              ? stat(
                  main,
                  "PoE gesamt",
                  `${nf(
                    watts.reduce((a, b) => a + b, 0),
                    1,
                  )} W`,
                )
              : ""
          }
          ${stat(e.device_uptime, "Laufzeit", this._uptime(e.device_uptime))}</div></div>
          ${showPorts ? `<div class="ports">${ports.map((p) => this._port(p, d === m.gw ? m.wan : null)).join("")}</div>` : ""}</div>`;
          })
          .join("")
      );
    }

    _wlans(m) {
      if (!m.wlans.length) return "";
      return (
        `<h3>WLANs</h3><div class="wls">` +
        m.wlans
          .map((w) => {
            const off = w.on === "off";
            return `<button class="wl" ${w.e.clients ? `data-wl="${esc(w.id)}" aria-expanded="${this._wl === w.id}"` : `data-id="${esc(w.e.switch)}"`}><span class="${off ? "mut" : "ok"}">${icon(off ? "wifi-off" : "wifi")}</span>
          <div><b>${esc(w.name)}</b><span class="mut">${off ? "Ausgeschaltet" : "Aktiv"}</span></div>
          ${w.n != null && !off ? `<span class="c" title="Verbundene Clients">${nf(w.n)}</span>` : ""}</button>`;
          })
          .join("") +
        `</div>${this._wlanPanel(m)}`
      );
    }

    /* Client-Verlauf aus echten Zustandswechseln: Stufen mit ganzen Zahlen, keine Mittelwerte */
    _wlanPanel(m) {
      const w = m.wlans.find((x) => x.id === this._wl);
      if (!w) return "";
      const h = this._wlHist?.id === w.id ? this._wlHist : null;
      const now = Date.now(),
        from = now - 24 * HOUR,
        W = 600,
        Hh = 100;
      let body = `<p class="mut">Verlauf wird geladen …</p>`;
      if (h?.error) body = `<p class="bad">Der Verlauf konnte nicht geladen werden: ${esc(h.error)}</p>`;
      else if (h) {
        const pts = h.points.map((p) => [Math.max(p[0], from), p[1]]);
        if (w.n != null) pts.push([now, Math.round(w.n)]);
        if (!pts.length) body = `<p class="mut">Für die letzten 24 Stunden ist kein Verlauf gespeichert.</p>`;
        else {
          const vals = pts.map((p) => p[1]);
          const max = Math.max(...vals),
            min = Math.min(...vals),
            top = Math.max(1, max);
          const x = (t) => (((t - from) / (24 * HOUR)) * W).toFixed(1),
            y = (v) => (Hh - (v / top) * (Hh - 4)).toFixed(1);
          const d =
            pts.map((p, i) => (i ? `H${x(p[0])}V${y(p[1])}` : `M${x(p[0])} ${y(p[1])}`)).join("") + `H${W}`;
          body = `<p class="mut">Letzte 24 Stunden: mindestens ${nf(min)}, höchstens ${nf(max)} Clients gleichzeitig</p>
          <div class="chart"><svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Verbundene Clients in den letzten 24 Stunden, mindestens ${nf(min)}, höchstens ${nf(max)}">
          <path d="M0 ${Hh}H${W}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>
          <path d="${d}V${Hh}H${x(pts[0][0])}Z" fill="var(--ok)" opacity=".14"/>
          <path d="${d}" fill="none" stroke="var(--ok)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
          <div class="ax"><span>vor 24 Std.</span><span>vor 12 Std.</span><span>jetzt</span></div></div>`;
        }
      }
      return `<div class="hint wlp"><p><b style="font-weight:500">${esc(w.name)}</b>${w.n == null ? "" : `, jetzt ${nf(w.n)} ${Math.round(w.n) === 1 ? "Client" : "Clients"}`}</p>${body}
      <div class="act">${w.e.switch ? `<button class="btn" data-id="${esc(w.e.switch)}">WLAN-Schalter öffnen</button>` : ""}<button class="btn" data-wl="${esc(w.id)}">Schließen</button></div></div>`;
    }

    async _toggleWlan(id) {
      this._wl = this._wl === id ? null : id;
      this._wlHist = null;
      this._render();
      if (!this._wl) return;
      const eid = this._index.wlans.get(id)?.e.clients;
      let hist;
      try {
        const res = await this._hass.callWS({
          type: "history/history_during_period",
          entity_ids: [eid],
          minimal_response: true,
          no_attributes: true,
          start_time: new Date(Date.now() - 24 * HOUR).toISOString(),
        });
        const points = (res[eid] || [])
          .map((p) => [p.lu * 1000, Math.round(parseFloat(p.s))])
          .filter((p) => Number.isFinite(p[1]));
        hist = { id, points };
      } catch (err) {
        hist = { id, points: [], error: err?.message || String(err) };
      }
      if (this._wl !== id) return;
      this._wlHist = hist;
      this._render();
    }

    _clients(m) {
      const q = this._query.trim().toLowerCase();
      const hit = m.clients.filter(
        (c) =>
          !q ||
          [c.name, c.ip, c.mac, c.ssid, this._vlan(c.vlan), c.ap?.name].some((v) =>
            String(v || "")
              .toLowerCase()
              .includes(q),
          ),
      );
      const rates = m.clients.some((c) => c.down != null || c.up != null);
      const row = (c) => {
        const conn = c.wifi ? c.ssid : "Kabel";
        const vlan = this._vlan(c.vlan) || (c.guest ? "Gast" : "");
        const flag = c.blocked ? ` <span class="bad">gesperrt</span>` : "";
        return `<button class="row ${c.online ? "" : "off"}" data-cl="${esc(c.mac)}" aria-expanded="${this._cl === c.mac}" title="${esc(c.mac)}">
          ${icon(c.blocked ? "cancel" : !c.online ? "lan-disconnect" : c.wifi ? "wifi" : "ethernet")}
          <span>${esc(c.name)}${flag}<span class="sub">${esc([c.ip, c.online && conn, vlan].filter(Boolean).join(", "))}</span></span>
          <span class="w mut">${esc(c.ip)}</span><span class="w">${c.online ? esc(c.wifi && c.ap ? `${conn}, ${c.ap.name}` : conn) : ""}</span>
          <span class="w">${esc(vlan)}</span>
          ${rates ? `<span class="r">${c.online && c.down != null ? `<span title="Download">↓ ${rateText(c.down)}</span>` : ""}${c.online && c.up != null ? `<span title="Upload" class="mut">↑ ${rateText(c.up)}</span>` : ""}</span>` : ""}</button>${this._cl === c.mac ? this._clientPanel(c) : ""}`;
      };
      const sort = (a, b) =>
        this._group === "rate"
          ? (b.down || 0) + (b.up || 0) - ((a.down || 0) + (a.up || 0)) || byName(a, b)
          : byName(a, b) || ipKey(a.ip).localeCompare(ipKey(b.ip));
      const on = hit.filter((c) => c.online).sort(sort),
        off = hit.filter((c) => !c.online).sort(byName);
      const groups = new Map();
      for (const c of on) {
        const k =
          this._group === "vlan"
            ? this._vlan(c.vlan) || "Ohne VLAN-Angabe"
            : this._group === "conn"
              ? c.wifi
                ? c.ssid
                : "Kabel"
              : "Nach Datenrate";
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(c);
      }
      const body = [...groups]
        .sort((a, b) => a[0].localeCompare(b[0], "de", { numeric: true }))
        .map(
          ([k, l]) =>
            `<div class="grp">${esc(k)} <span class="mut">${l.length}</span></div>${l.map(row).join("")}`,
        )
        .join("");
      return `<div class="${rates ? "" : "norate"}">${body || `<p class="mut" style="padding:16px 0">${q ? "Kein verbundener Client passt zur Suche." : "Keine verbundenen Clients gefunden."}</p>`}
        ${off.length ? `<details ${this._offOpen || q ? "open" : ""}><summary>Nicht verbunden <span class="mut">${off.length}</span></summary>${off.map(row).join("")}</details>` : ""}</div>`;
    }

    /* Lädt Datenrate und Verbindungszeiten eines Clients; erneuter Klick schließt. */
    async _openClient(mac, days) {
      if (!days && this._cl === mac) {
        this._cl = null;
        this._clHist = null;
        return this._render();
      }
      this._cl = mac;
      this._days = days || this._days || 1;
      this._clHist = null;
      this._render();
      const token = (this._clToken = {});
      const e = this._index.clients.get(mac).e;
      const now = Date.now(),
        from = now - this._days * 24 * HOUR;
      let [dn, up] = [e.tx, e.rx];
      if (this._config.swap_client_rates) [dn, up] = [up, dn];
      const out = { from, now };
      try {
        const res = await this._hass.callWS({
          type: "history/history_during_period",
          entity_ids: [e.tracker, dn, up].filter(Boolean),
          minimal_response: true,
          no_attributes: true,
          start_time: new Date(from).toISOString(),
        });
        const rate = (id) => {
          if (!id || !res[id]?.length) return null;
          const f = TO_MBIT[this._st(id)?.attributes.unit_of_measurement] ?? 1;
          /* Nicht verfügbar heißt offline, also keine Daten */
          const raw = res[id].map((x) => [
            Math.max(x.lu * 1000, from),
            Math.max(0, parseFloat(x.s) * f || 0),
          ]);
          const N = 288,
            step = (now - from) / N,
            peak = new Array(N).fill(null);
          let mbit = 0;
          raw.forEach(([t, v], i) => {
            const end = raw[i + 1]?.[0] ?? now;
            mbit += (v * Math.max(0, end - t)) / 1000;
            const a = Math.min(N - 1, Math.floor((t - from) / step));
            const b = Math.min(N - 1, Math.max(a, Math.ceil((end - from) / step) - 1));
            for (let n = a; n <= b; n++) peak[n] = Math.max(peak[n] ?? 0, v);
          });
          return { peak, gb: mbit / 8000 };
        };
        out.down = rate(dn);
        out.up = rate(up);
        const tr = res[e.tracker] || [];
        out.known = tr.length > 0;
        out.on = [];
        tr.forEach((x, i) => {
          if (x.s !== "home") return;
          const a = Math.max(x.lu * 1000, from),
            b = tr[i + 1] ? tr[i + 1].lu * 1000 : now;
          const last = out.on[out.on.length - 1];
          if (last && a - last[1] < 1000) last[1] = b;
          else if (b > a) out.on.push([a, b]);
        });
      } catch (err) {
        out.error = err?.message || String(err);
      }
      if (this._clToken !== token || this._cl !== mac) return;
      this._clHist = out;
      this._render();
    }

    _clientPanel(c) {
      const h = this._clHist,
        days = this._days,
        N = 288,
        W = 600,
        Hh = 96;
      const span = days === 1 ? "24 Stunden" : `${days} Tage`;
      const axis =
        days === 1 ? ["vor 24 Std.", "vor 12 Std.", "jetzt"] : ["vor 7 Tagen", "vor 3,5 Tagen", "jetzt"];
      const ax = `<div class="ax">${axis.map((t) => `<span>${t}</span>`).join("")}</div>`;
      const size = (gb) => (gb >= 1 ? `${nf(gb, 1)} GB` : gb >= 0.001 ? `${nf(gb * 1000)} MB` : "unter 1 MB");
      const fact = (l, v) => (v ? `<span><span>${l}</span>${esc(v)}</span>` : "");
      let body = `<p class="mut" style="margin-top:12px">Verlauf wird geladen …</p>`;
      let used = "";
      if (h?.error)
        body = `<p class="bad" style="margin-top:12px">Der Verlauf konnte nicht geladen werden: ${esc(h.error)}</p>`;
      else if (h) {
        const x = (n) => ((n / N) * W).toFixed(1);
        body = "";
        if (h.down || h.up) {
          const max = Math.max(...(h.down?.peak || []), ...(h.up?.peak || []));
          const top = Math.max(max, 0.01);
          const y = (v) => (Hh - (v / top) * (Hh - 4)).toFixed(1);
          const path = (s) => {
            const a = s.findIndex((v) => v != null);
            return (
              `M${x(a)} ${y(s[a])}` +
              s
                .slice(a)
                .map((v, i) => `V${y(v ?? 0)}H${x(a + i + 1)}`)
                .join("")
            );
          };
          const line = (s, col) =>
            s
              ? `<path d="${path(s.peak)}" fill="none" stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
              : "";
          used =
            fact("Geladen", h.down && `ca. ${size(h.down.gb)}`) +
            fact("Gesendet", h.up && `ca. ${size(h.up.gb)}`) +
            fact("Spitze", rateText(max));
          body = `<div class="chart"><p style="margin-bottom:6px">Datenrate <span class="mut">(<span style="color:var(--acc)">↓ Download</span>, <span class="warn">↑ Upload</span>)</span></p>
            <svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Datenrate der letzten ${span}, Spitze ${rateText(max)}">
            <path d="M0 ${Hh}H${W}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>${line(h.down, "var(--acc)")}${line(h.up, "var(--warn)")}</svg>${ax}</div>`;
        } else if (!this._index.clients.get(c.mac).e.rx && !this._index.clients.get(c.mac).e.tx) {
          body = `<p class="mut" style="margin-top:12px">Für die Datenrate fehlen die Bandbreitensensoren. Sie lassen sich in den Optionen der UniFi-Integration einschalten.</p>`;
        } else
          body = `<p class="mut" style="margin-top:12px">Für diesen Zeitraum ist keine Datenrate gespeichert.</p>`;
        if (h.known) {
          const total = h.now - h.from,
            on = h.on.reduce((a, [b, e]) => a + e - b, 0);
          const hrs =
            on >= total * 0.995
              ? "durchgehend"
              : on < 6e4
                ? "gar nicht"
                : on < HOUR
                  ? `${nf(on / 6e4)} Min.`
                  : `${nf(on / HOUR, 1)} Std.`;
          body += `<div class="chart"><p>Verbunden: ${hrs}</p><div class="bar" role="img" aria-label="In den letzten ${span} verbunden: ${hrs}">${h.on
            .map(
              ([a, b]) =>
                `<i style="left:${(((a - h.from) / total) * 100).toFixed(2)}%;width:${Math.max(0.2, ((b - a) / total) * 100).toFixed(2)}%"></i>`,
            )
            .join("")}</div>${ax}</div>`;
        } else
          body += `<p class="mut" style="margin-top:8px">Verbindungszeiten sind für diesen Zeitraum nicht gespeichert.</p>`;
      }
      return `<div class="hint clp"><div class="facts" style="margin-top:0">${used}${fact("IP-Adresse", c.ip)}${fact("MAC-Adresse", c.mac)}${fact("Access Point", c.online && c.ap?.name)}</div>
        <div class="seg" role="group" aria-label="Zeitraum"><button data-days="1" aria-pressed="${days === 1}">24 Stunden</button><button data-days="7" aria-pressed="${days === 7}">7 Tage</button></div>${body}
        <div class="act"><button class="btn" data-id="${esc(c.id)}">In Home Assistant öffnen</button><button class="btn" data-cl="${esc(c.mac)}">Schließen</button></div></div>`;
    }

    _hint() {
      if (this._error)
        return `<div class="hint"><p class="bad">Die Entitäten konnten nicht geladen werden: ${esc(this._error)}</p></div>`;
      if (this._note) return `<div class="hint"><p>${esc(this._note)}</p></div>`;
      const dis = this._index.disabled;
      if (!dis.length || this._hideHint || !this._hass.user?.is_admin) return "";
      const cl = dis.filter((d) => d.client).length,
        se = dis.length - cl;
      const what = [se && `${se} Sensoren (Ports, PoE, Latenz, Clients)`, cl && `${cl} Client-Tracker`]
        .filter(Boolean)
        .join(" und ");
      return `<div class="hint"><p><b style="font-weight:500">${what} sind in Home Assistant deaktiviert.</b></p>
        <p class="mut">Ohne sie fehlen hier Angaben. Deaktivieren geht später jederzeit in der UniFi-Integration.</p>
        <div class="act">${se ? `<button class="btn pri" data-en="sensor" ${this._busy ? "disabled" : ""}>${se} Sensoren aktivieren</button>` : ""}
        ${cl ? `<button class="btn" data-en="client" ${this._busy ? "disabled" : ""}>${cl} Client-Tracker aktivieren</button>` : ""}
        <button class="btn" data-hide>Ausblenden</button></div></div>`;
    }

    async _enable(client) {
      const todo = this._index.disabled.filter((d) => d.client === client);
      this._busy = true;
      this._schedule();
      let done = 0;
      try {
        for (const d of todo) {
          await this._hass.callWS({
            type: "config/entity_registry/update",
            entity_id: d.id,
            disabled_by: null,
          });
          done++;
        }
        this._note = `${done} Entitäten aktiviert. Home Assistant lädt die Integration in etwa 30 Sekunden neu, danach erscheinen die Werte.`;
      } catch (err) {
        this._note = `${done} von ${todo.length} aktiviert, dann ist ein Fehler aufgetreten: ${err?.message || err}`;
      }
      this._busy = false;
      this._schedule();
      setTimeout(() => {
        this._note = null;
        this._load();
      }, 45000);
    }

    _shell() {
      this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card><div id="top"></div><div id="dev"></div><div id="wl"></div>
        <h3>Clients</h3><div class="tools"><input type="search" placeholder="Name, IP, MAC oder VLAN suchen" aria-label="Clients durchsuchen">
        <div class="seg" role="group" aria-label="Sortierung"><button data-g="conn">Verbindung</button><button data-g="vlan">VLAN</button><button data-g="rate">Datenrate</button></div></div>
        <div id="cl"></div><div id="hint"></div></ha-card>`;
      const root = this.shadowRoot;
      root.querySelector("input").addEventListener("input", (ev) => {
        this._query = ev.target.value;
        this._render();
      });
      root.addEventListener(
        "toggle",
        (ev) => {
          if (ev.target.tagName === "DETAILS" && !this._query) this._offOpen = ev.target.open;
        },
        true,
      );
      root.addEventListener("click", (ev) => {
        const b = ev.target.closest?.("button");
        if (!b) return;
        if (b.dataset.g) {
          this._group = b.dataset.g;
          this._render();
        } else if (b.dataset.cl) this._openClient(b.dataset.cl);
        else if (b.dataset.days) this._openClient(this._cl, Number(b.dataset.days));
        else if (b.dataset.wl) this._toggleWlan(b.dataset.wl);
        else if (b.dataset.en) this._enable(b.dataset.en === "client");
        else if ("hide" in b.dataset) {
          this._hideHint = true;
          this._render();
        } else if (b.dataset.id)
          this.dispatchEvent(
            new CustomEvent("hass-more-info", {
              bubbles: true,
              composed: true,
              detail: { entityId: b.dataset.id },
            }),
          );
      });
    }

    _put(id, html) {
      if (this._html[id] === html) return;
      this._html[id] = html;
      const tpl = document.createElement("template");
      tpl.innerHTML = html;
      patch(this.shadowRoot.getElementById(id), tpl.content);
    }

    _render() {
      if (!this._hass || !this._index || !this._config) return;
      if (!this.shadowRoot.getElementById("top")) {
        this._html = {};
        this._shell();
      }
      const m = this._model();
      this._put("top", this._top(m));
      this._put("dev", this._devices(m));
      this._put("wl", this._wlans(m));
      this._put("cl", this._clients(m));
      this._put("hint", this._hint());
      this.shadowRoot
        .querySelectorAll("[data-g]")
        .forEach((b) => b.setAttribute("aria-pressed", b.dataset.g === this._group));
    }
  }

  if (!customElements.get("unifi-uebersicht-card")) {
    customElements.define("unifi-uebersicht-card", UnifiUebersichtCard);
    window.customCards = window.customCards || [];
    window.customCards.push({
      type: "unifi-uebersicht-card",
      name: "UniFi-Übersicht",
      description: "Internet, Geräte, Ports, WLANs und Clients auf einen Blick",
    });
    console.info(`UniFi-Übersicht ${VERSION}`);
  }
})();
