# UniFi-Übersicht für Home Assistant

Eine Dashboard-Karte, die dein UniFi-Netzwerk auf einer Seite zeigt. Sie nutzt die offizielle Integration [UniFi Network](https://www.home-assistant.io/integrations/unifi/) und findet alle Entitäten selbst.

*English: A Home Assistant dashboard card showing your UniFi network on one page: internet traffic, devices, ports, Wi-Fi networks and clients. It discovers all entities of the official UniFi Network integration automatically. The interface is currently German only.*

![Übersicht im dunklen Design](docs/uebersicht-dunkel.png)

## Screenshots

**Geräte und Ports**

![Gateway, Switch und Access Points mit ihren Ports](docs/geraete-ports.png)

**WLAN-Verlauf**

![WLANs mit aufgeklapptem Verlauf der Client-Zahl](docs/wlan-verlauf.png)

**Clients nach VLAN**

![Clients nach VLAN gruppiert](docs/clients-vlan.png)

**Verlauf eines Clients**

![Datenrate und Verbindungszeiten eines Clients](docs/client-verlauf.png)

**Am Handy**

<p>
  <img src="docs/handy.png" width="32%" alt="Startansicht am Handy" />
  <img src="docs/handy-clients.png" width="32%" alt="Client-Liste am Handy" />
  <img src="docs/handy-verlauf.png" width="32%" alt="Client-Verlauf am Handy" />
</p>

<details>
<summary>Helles Design</summary>

![Übersicht im hellen Design](docs/uebersicht-hell.png)

</details>

Alle Bilder zeigen erfundene Beispieldaten.

## Funktionen

- **Internet:** Download, Upload, Latenz und Verlauf der letzten Stunde
- **Geräte:** Gateway, Switches und Access Points als Baum, mit CPU, RAM, Temperatur, Laufzeit und Updates
- **Ports:** Link-Geschwindigkeit und PoE-Verbrauch je Port
- **WLANs:** Status, Client-Zahl und Verlauf über 24 Stunden
- **Clients:** Suche, Gruppierung nach Verbindung oder VLAN, Sortierung nach Datenrate
- **Client-Verlauf:** Datenrate, ungefähre Datenmenge und Verbindungszeiten für 24 Stunden oder 7 Tage

Die Karte schaltet nichts im Netzwerk. Sie passt sich an helles und dunkles Design und an schmale Bildschirme an.

## Installation

### Mit HACS

1. HACS öffnen, im Drei-Punkte-Menü **Benutzerdefinierte Repositories** wählen.
2. Die Adresse dieses Repositorys eintragen, Typ **Dashboard**.
3. **UniFi-Übersicht** herunterladen und die Seite neu laden.

### Von Hand

1. `dist/unifi-uebersicht-card.js` nach `/config/www/` kopieren.
2. Unter **Einstellungen → Dashboards → Ressourcen** `/local/unifi-uebersicht-card.js?v=1` als JavaScript-Modul hinzufügen.
3. Nach jedem Update die Zahl hinter `?v=` erhöhen, damit der Browser die neue Version lädt.

## Einrichtung

Am besten wirkt die Karte über die ganze Breite:

```yaml
views:
  - title: Netzwerk
    icon: mdi:lan
    type: panel
    cards:
      - type: custom:unifi-uebersicht-card
        title: Netzwerk
        vlans:
          1: Heimnetz
          2: Gast
```

| Option | Bedeutung | Standard |
| --- | --- | --- |
| `title` | Überschrift | `Netzwerk` |
| `wan_port` | Nummer des WAN-Ports am Gateway | automatisch |
| `vlans` | Namen für VLANs, `Nummer: Name` | keine |
| `names` | Eigene Client-Namen, `"MAC-Adresse": Name` | keine |
| `swap_client_rates` | Download und Upload der Clients tauschen | `false` |

Automatisch erkannt wird der WAN-Port, wenn sein Name „WAN“ oder „Internet“ enthält oder das Gateway genau fünf Ports hat (dann Port 5). Sonst bitte `wan_port` setzen.

## Fehlende Werte

- **Ports, PoE, Latenz:** Diese Sensoren sind in der Integration zunächst deaktiviert. Admins sehen unten auf der Karte einen Knopf, der sie aktiviert.
- **Datenrate der Clients:** In den Optionen der UniFi-Integration die Bandbreitensensoren einschalten. Der Verlauf beginnt erst ab diesem Moment.
- **Verlauf:** Er reicht so weit zurück, wie der [Recorder](https://www.home-assistant.io/integrations/recorder/) Daten aufbewahrt. Viele Clients mit Datenrate vergrößern die Datenbank spürbar.

## Entwicklung

```bash
npm install
npx playwright install chromium
npm run check
npm test
```

`demo/index.html` zeigt die Karte mit Beispieldaten im Browser, ganz ohne Home Assistant. `npm run screenshots` erzeugt die Bilder in `docs/` neu.

## Lizenz

[MIT](LICENSE)

Dieses Projekt ist inoffiziell und steht in keiner Verbindung zu Ubiquiti Inc. UniFi ist eine Marke von Ubiquiti Inc.
