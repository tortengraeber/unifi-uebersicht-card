/* Simuliert Home Assistant mit erfundenen UniFi-Daten. */
(() => {
  customElements.define(
    "ha-card",
    class extends HTMLElement {
      connectedCallback() {
        this.style.cssText =
          "display:block;border-radius:12px;background:var(--card);border:1px solid var(--divider-color)";
      }
    },
  );
  customElements.define(
    "ha-icon",
    class extends HTMLElement {
      static observedAttributes = ["icon"];
      attributeChangedCallback() {
        const name = this.getAttribute("icon").replace("mdi:", "");
        const url = `https://cdn.jsdelivr.net/npm/@mdi/svg@7.4.47/svg/${name}.svg`;
        if (!this.shadowRoot) this.attachShadow({ mode: "open" });
        this.shadowRoot.innerHTML = `<style>i{width:100%;height:100%;background:currentColor;
          -webkit-mask:url(${url}) center/contain no-repeat;mask:url(${url}) center/contain no-repeat}</style><i></i>`;
      }
    },
  );

  const HOUR = 3600e3;
  const now = Date.now();
  const states = {};
  const devices = {};
  const registry = [];
  const history = {};
  const calls = [];
  const ago = (hours) => new Date(now - hours * HOUR).toISOString();

  const add = (domain, unique_id, state, { unit, attributes = {}, device, disabled, series } = {}) => {
    const entity_id = `${domain}.demo_${registry.length}`;
    registry.push({
      entity_id,
      unique_id,
      platform: "unifi",
      device_id: device ?? null,
      disabled_by: disabled ? "integration" : null,
      original_name: null,
    });
    if (disabled) return;
    if (unit) attributes.unit_of_measurement = unit;
    states[entity_id] = { entity_id, state: String(state), attributes, last_updated: ago(0) };
    if (series) history[entity_id] = series.map(([t, s]) => ({ s: String(s), lu: t / 1000 }));
  };

  const GW = "aa:00:00:00:00:01";
  const SW = "aa:00:00:00:00:02";
  const LITE = "aa:00:00:00:00:03";
  const MESH = "aa:00:00:00:00:04";

  const addDevice = (mac, name, model, { cpu, ram, temp, uptime, uplink }) => {
    const device = mac;
    devices[mac] = { name, model };
    add("device_tracker", mac, "home", { device });
    add("sensor", `device_state-${mac}`, "connected", { device });
    add("sensor", `cpu_utilization-${mac}`, cpu, { device, unit: "%" });
    add("sensor", `memory_utilization-${mac}`, ram, { device, unit: "%" });
    if (temp) add("sensor", `device_temperature-${mac}`, temp, { device, unit: "°C" });
    add("sensor", `device_uptime-${mac}`, ago(uptime), { device });
    if (uplink) add("sensor", `device_uplink_mac-${mac}`, uplink, { device });
  };
  addDevice(GW, "Cloud Gateway", "UDRULT", { cpu: 14, ram: 61, temp: 52, uptime: 900 });
  addDevice(SW, "USW Ultra", "USM8P60", { cpu: 6, ram: 38, temp: 47, uptime: 900, uplink: GW });
  addDevice(LITE, "U6 Lite", "UAL6", { cpu: 1, ram: 27, uptime: 240, uplink: SW });
  addDevice(MESH, "U6 Mesh", "U6M", { cpu: 4, ram: 25, uptime: 300, uplink: SW });
  add("update", `device_update-${SW}`, "on", { device: SW });
  add("sensor", `google_wan_latency-${GW}`, 11, { device: GW, unit: "ms" });
  add("sensor", `device_clients-${GW}`, 0, { device: GW, disabled: true });

  /* Neuere Home-Assistant-Versionen führen Ports als eigene Untergeräte. */
  const wave = (base, swing, seed) =>
    Array.from({ length: 120 }, (_, i) => {
      const v = base + swing * (Math.sin(i / 9 + seed) + 0.5 * Math.sin(i * 1.7 + seed));
      return [now - HOUR + i * 30e3, Math.max(0.5, v)];
    });
  const addPort = (mac, idx, speed, rx, tx, { poe, name = `Port ${idx}`, wan } = {}) => {
    const device = `${mac}_${idx}`;
    devices[device] = { name, model: devices[mac].model, via_device_id: mac };
    const unit = "Mbit/s";
    add("sensor", `port_rx-${mac}_${idx}`, rx, { device, unit, series: wan && wave(45, 28, 0) });
    add("sensor", `port_tx-${mac}_${idx}`, tx, { device, unit, series: wan && wave(9, 4, 2) });
    add("sensor", `port_link_speed-${mac}_${idx}`, speed, { device, unit });
    if (poe != null) add("sensor", `poe_power-${mac}_${idx}`, poe, { device, unit: "W" });
  };
  addPort(GW, 1, 1000, 12, 80);
  addPort(GW, 2, 0, 0, 0);
  addPort(GW, 3, 1000, 1, 2);
  addPort(GW, 4, 0, 0, 0);
  addPort(GW, 5, 1000, 83.4, 12.1, { wan: true });
  addPort(SW, 1, 1000, 2, 8, { poe: 6.1 });
  addPort(SW, 2, 1000, 1, 1, { poe: 3.1 });
  addPort(SW, 3, 100, 0.1, 0.1, { poe: 0 });
  for (const idx of [4, 5, 6, 7]) addPort(SW, idx, 0, 0, 0, { poe: 0 });
  addPort(SW, 8, 1000, 80, 12, { name: "PoE In + Data" });
  addPort(LITE, 1, 1000, 1, 1);

  const addWlan = (id, name, clients, state) => {
    devices[id] = { name, model: "UniFi WLAN" };
    const series = Array.from({ length: 48 }, (_, i) => [
      now - 24 * HOUR + i * 0.5 * HOUR,
      Math.max(0, Math.round(clients + clients * 0.6 * Math.sin(i / 7))),
    ]);
    add("sensor", `wlan_clients-${id}`, clients, { device: id, series });
    add("switch", `wlan-${id}`, state, { device: id });
  };
  addWlan("wlan0", "Zuhause", 5, "on");
  addWlan("wlan1", "Gast", 1, "on");
  addWlan("wlan2", "IoT alt", 0, "off");

  let next = 16;
  const addClient = (name, ip, { ssid, ap, vlan = 1, rx = 0, tx = 0, blocked } = {}) => {
    const mac = `bb:00:00:00:00:${(next++).toString(16)}`;
    const online = !!ip;
    const start = now - 7 * 24 * HOUR;
    const attributes = { friendly_name: name, mac };
    if (online) Object.assign(attributes, { ip, vlan }, ssid && { essid: ssid, ap_mac: ap });
    const presence = Array.from({ length: 14 }, (_, i) => [
      start + i * 12 * HOUR + (i % 2 ? 6 * HOUR : 0),
      i % 2 ? "not_home" : "home",
    ]);
    presence.push([now - 5 * HOUR, online ? "home" : "not_home"]);
    add("device_tracker", `default-${mac}`, online ? "home" : "not_home", { attributes, series: presence });
    if (online) {
      /* Kurze Lastspitzen tagsüber, nachts fast nichts */
      const noise = (n) => Math.abs((Math.sin(n * 12.9898 + next) * 43758.5453) % 1);
      const rate = (peak) =>
        Array.from({ length: 2016 }, (_, i) => {
          const t = start + i * 300e3;
          const hour = new Date(t).getHours();
          const awake = hour >= 7 && hour < 23;
          const burst = awake && noise(Math.floor(i / 4)) > 0.72 ? 0.2 + 0.8 * noise(i) : 0;
          return [t, peak * (0.004 + 0.02 * noise(i + 7) * awake + 0.8 * burst)];
        });
      add("sensor", `rx-${mac}`, rx, { unit: "MB/s", series: rate(rx) });
      add("sensor", `tx-${mac}`, tx, { unit: "MB/s", series: rate(tx) });
    }
    if (blocked) add("switch", `block-${mac}`, "off");
  };
  addClient("NAS", "192.168.10.5", { rx: 0.9, tx: 0.2 });
  addClient("Home Assistant", "192.168.10.9", { rx: 0.02, tx: 0.05 });
  addClient("Drucker", "192.168.10.31");
  addClient("Smartphone", "192.168.10.41", { ssid: "Zuhause", ap: MESH, rx: 0.1, tx: 3.2 });
  addClient("Tablet", "192.168.10.42", { ssid: "Zuhause", ap: MESH, rx: 0.03, tx: 6.1 });
  addClient("Notebook", "192.168.10.43", { ssid: "Zuhause", ap: LITE, rx: 0.4, tx: 0.8 });
  addClient("Thermostat", "192.168.20.11", { ssid: "Zuhause", ap: MESH, vlan: 20, tx: 0.001 });
  addClient("Staubsauger", "192.168.20.12", { ssid: "Zuhause", ap: MESH, vlan: 20 });
  addClient("Besuch", "192.168.2.77", { ssid: "Gast", ap: MESH, vlan: 2, rx: 0.01, tx: 0.3 });
  addClient("Altes Tablet", "");
  addClient("Smart-TV", "", { blocked: true });

  const since = (id, start) => {
    const list = history[id] || [];
    const i = list.findLastIndex((p) => p.lu <= start);
    return i < 0 ? list : [{ s: list[i].s, lu: start }, ...list.slice(i + 1)];
  };
  window.mockHass = {
    states,
    devices,
    entities: {},
    user: { is_admin: true },
    calls,
    async callWS(msg) {
      calls.push(msg);
      if (msg.type === "config/entity_registry/list") return registry;
      if (msg.type !== "history/history_during_period") return {};
      const start = Date.parse(msg.start_time) / 1000;
      return Object.fromEntries(msg.entity_ids.map((id) => [id, since(id, start)]));
    },
  };
})();
