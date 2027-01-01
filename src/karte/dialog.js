/**
 * Einstellfenster beim Tippen auf Bauteile.
 * Teil der Heatpump Flow Card by Lutarym. Gebaut wird mit "npm run build".
 */
import { ENTITY_FIELDS } from "../felder.js";
import { DEZIMAL, clamp, escapeHtml, fmt, isOn, numState, rawState, stellbar } from "../hilfsfunktionen.js";
import { MODE_LABELS, POWERFUL_LABELS, QUIET_LABELS } from "../konstanten.js";
import { feldText, tf, wertText } from "../texte.js";
import { HK } from "../namen.js";

/**
 * Optionen eines Auswahlfelds, das wie ein Schalter genau zwei Optionen
 * hat, sonst null. Position 0 heisst aus, 1 heisst an. EMS-ESP legt
 * Befehle wie "Abtauen erzwingen" so an (enum_modetype5: off, on); die
 * Texte haengen von dessen Sprache ab oder sind die Zahlen 0 und 1.
 */
function zweiOptionen(hass, id) {
  const bereich = String(id || "").split(".")[0];
  if (bereich !== "select" && bereich !== "input_select") return null;
  const st = hass && hass.states ? hass.states[id] : null;
  const optionen = st && st.attributes && Array.isArray(st.attributes.options) ? st.attributes.options : [];
  return optionen.length === 2 ? optionen.map(String) : null;
}

export const dialogKarte = {
  _buildDialog() {
    const sr = this.shadowRoot;
    // Ausdruecklich schliessen, nicht nur auf das Attribut im Markup vertrauen.
    sr.getElementById("dialog").hidden = true;
    this._dialogKey = null;
    const range = sr.getElementById("dlg-range");
    const out = sr.getElementById("dlg-value");

    // Die Entitaet wird beim Aufruf festgehalten. Sonst geht der Wert
    // verloren, wenn das Fenster vor dem Absenden geschlossen wird.
    const schreiben = (wert, entitaet) => {
      const id = entitaet || this._e(this._dialogKey);
      // Nur lesbare Entitaeten koennen nicht gestellt werden.
      if (!id || !stellbar(id)) return;
      this._offen = null;
      if (this._offenTimer) {
        clearTimeout(this._offenTimer);
        this._offenTimer = null;
      }
      this._halte("dialog", wert);
      this._quelle.callService(id.split(".")[0], "set_value", {
        entity_id: id,
        value: wert,
      });
    };
    this._schreibeDialog = schreiben;
    const schritt = (richtung) => {
      const neu =
        Math.round(
          (Number(range.value) + richtung * Number(range.step || 1)) * 10
        ) / 10;
      const begrenzt = clamp(neu, Number(range.min), Number(range.max));
      // Am Rand des Bereichs nichts erneut senden.
      if (begrenzt === Number(range.value)) return;
      range.value = begrenzt;
      out.textContent = this._dlgText(begrenzt);
      schreiben(begrenzt);
    };

    range.addEventListener("input", () => {
      this._dialogZieht = true;
      out.textContent = this._dlgText(parseFloat(range.value));
      // Offener Wert, damit er auch ohne Aenderungsereignis ankommt.
      this._offen = {
        wert: parseFloat(range.value),
        entitaet: this._e(this._dialogKey),
      };
      if (this._offenTimer) clearTimeout(this._offenTimer);
      this._offenTimer = setTimeout(() => {
        if (this._offen) schreiben(this._offen.wert, this._offen.entitaet);
      }, 600);
    });
    range.addEventListener("change", () => {
      this._dialogZieht = false;
      schreiben(parseFloat(range.value), this._e(this._dialogKey));
    });
    sr.getElementById("dlg-minus").addEventListener("click", () => schritt(-1));
    sr.getElementById("dlg-plus").addEventListener("click", () => schritt(1));
    sr.getElementById("dlg-close").addEventListener("click", () => this._schliesseDialog());
    sr.getElementById("dialog").addEventListener("click", (ev) => {
      // Klick auf den Hintergrund schliesst, Klick im Kasten nicht.
      if (ev.target && ev.target.id === "dialog") this._schliesseDialog();
    });
    sr.getElementById("ww-fenster").addEventListener("click", (ev) => {
      if (ev.target && ev.target.id === "ww-fenster") this._wwSchliessen();
    });
  },

  /** Macht Speicher und Heizkörper anklickbar. */
  _buildKlicks() {
    const sr = this.shadowRoot;
    const fenster = [
      {
        gruppe: "unit-group",
        titel: "f_waermepumpe",
        werte: [],
        aktionen: [
          { feld: "SET1", status: "TOP0", typ: "schalter", an: "f_laeuft_aus", aus: "f_einschalten" },
          { feld: "SET12", status: "TOP26", typ: "schalter", an: "f_abtauen_ende", aus: "f_abtauen_start" },
          { feld: "SET4", typ: "auswahl", titel: "f_turbomodus", texte: POWERFUL_LABELS },
          { feld: "SET3", typ: "auswahl", titel: "f_leisemodus", texte: QUIET_LABELS },
          { feld: "SET9", typ: "auswahl", titel: "f_betriebsart", texte: MODE_LABELS },
          // HeishaMon by Lutarym ab 1.4.0: Warmwasser zur waermsten Tageszeit,
          // Schalter sowie geplante und letzte Warmwasserladung.
          { feld: "EXT403", typ: "trenner" },
          { feld: "EXT402", typ: "schalter", an: "f_waermste_aus", aus: "f_waermste_an" },
          { feld: "EXT403", typ: "wwplan" },
          { feld: "TOP10", typ: "wwknopf", titel: "ww_knopf" },
        ],
      },
      {
        gruppe: "buffer-group",
        beschriftung: "label_buffer",
        werte: ["TOP46", "TOP59"],
        aktionen: [
          { feld: "SET28", status: "TOP99", typ: "schalter", an: "f_puffer_aus", aus: "f_puffer_an" },
          { feld: "SET45", status: "TOP59", typ: "schalter", an: "f_hz_heizstab_ende", aus: "f_hz_heizstab_start" },
          { feld: "TOP113", typ: "zahl", befehl: "SetBufferDelta", titel: "f_puffer_ueberhoehung", einheit: "K", info: "puffer", min: 0, max: 10, schritt: 1 },
        ],
      },
      {
        gruppe: "dhw-group",
        feld: "TOP9",
        beschriftung: "label_dhw",
        werte: ["TOP10", "TOP58"],
        aktionen: [
          { feld: "SET10", status: "TOP2", typ: "schalter", schmal: true, an: "f_aufheizen_ende", aus: "f_aufheizen_start" },
          { feld: "SET13", status: "TOP69", typ: "schalter", schmal: true, an: "f_legionellen_ende", aus: "f_legionellen_start" },
          { feld: "SET44", status: "TOP58", typ: "schalter", schmal: true, an: "f_heizstab_aus", aus: "f_heizstab_an" },
          { feld: "TOP22", typ: "zahl", befehl: "SetDHWHeatDelta", titel: "f_laedt_ab", bezug: "TOP9", vorzeichen: 1, info: "ww", min: -12, max: -2, schritt: 1 },
        ],
      },
      {
        gruppe: "hk1-group",
        feld: "TOP27",
        beschriftung: "label_hk1",
        werte: ["TOP36"],
        anzeige: "TOP42",
        aktionen: [
          { feld: "SET17", typ: "zone", nummer: 1, schmal: true },
          { feld: "EXT200", typ: "schalter", schmal: true, an: "f_kreis_aus", aus: "f_kreis_an" },
          { typ: "kurveknopf", zone: 1, schmal: true, titel: "f_heizkurve_zeigen" },
        ],
      },
      {
        gruppe: "hk2-group",
        feld: "TOP34",
        beschriftung: "label_hk2",
        werte: ["TOP37"],
        anzeige: "TOP43",
        aktionen: [
          { feld: "SET17", typ: "zone", nummer: 2, schmal: true },
          { feld: "EXT202", typ: "schalter", schmal: true, an: "f_kreis_aus", aus: "f_kreis_an" },
          { typ: "kurveknopf", zone: 2, schmal: true, titel: "f_heizkurve_zeigen" },
        ],
      },
      // HK3 und HK4 haben keine Zone der Waermepumpe, nur eigene Entitaeten.
      ...[3, 4].map((n) => ({
        gruppe: `hk${n}-group`,
        beschriftung: `label_hk${n}`,
        werte: [HK[n].wasser, HK[n].pumpe],
        aktionen: [
          { feld: HK[n].schalter, typ: "schalter", schmal: true, an: "f_kreis_aus", aus: "f_kreis_an" },
        ],
      })),
    ];

    fenster.forEach((f) => {
      const el = sr.getElementById(f.gruppe);
      if (!el) return;
      // Anklickbar, sobald es dort etwas zu bedienen gibt.
      const hatTemperatur = Boolean(f.feld && this._e(f.feld));
      const hatAktion = (f.aktionen || []).some((a) =>
        this._e(a.feld)
      );
      // Auch reine Anzeigewerte machen die Baugruppe anklickbar, damit
      // man von dort in den Verlauf von Home Assistant springen kann.
      const hatWerte =
        !this._config.demo && (f.werte || []).some((key) => this._e(key));
      if (!hatTemperatur && !hatAktion && !hatWerte) return;
      el.classList.add("klickbar");
      el.addEventListener("click", () => this._oeffneDialog(f));
    });

    // Werte in der Grafik: ein Klick oeffnet den Verlauf von Home
    // Assistant. Im Demomodus entfaellt das, dort gibt es keinen Verlauf.
    if (!this._config.demo) {
      const anzeigen = {
        "outside-v": "TOP14",
        "comp-v": "TOP8",
        "fan1-rpm": "TOP62",
        "fan2-rpm": "TOP63",
        "power-now-v": "EXT1",
        "energy-today-v": "EXT2",
        "unit-flow-v": "TOP6",
        "unit-ret-v": "TOP5",
        "pump-v": "TOP65",
        "flow-v": "TOP1",
        "press-v": "TOP115",
        "valve-v": "TOP20",
        "buf-v": "TOP46",
        "dhw-v": "TOP10",
        "zirk-v": "EXT400",
        "zirk-name": "EXT400",
        "hk1-water-v": "TOP36",
        "hk1-pump-v": "TOP124",
        "hk2-water-v": "TOP37",
        "hk2-pump-v": "TOP123",
        "hk3-water-v": "EXT204",
        "hk3-pump-v": "EXT205",
        "hk4-water-v": "EXT207",
        "hk4-pump-v": "EXT208",
        "kamin-v": "EXT300",
        "kamin-pump-v": "EXT301",
        "solar-v": "TOP47",
        "solar-pump-v": "OPT5",
      };
      Object.entries(anzeigen).forEach(([id, feld]) => {
        const el = sr.getElementById(id);
        if (!el || !this._e(feld)) return;
        el.classList.add("klickbar");
        el.addEventListener("click", (ev) => {
          // Sonst oeffnet zusaetzlich das Fenster der Baugruppe.
          ev.stopPropagation();
          this._mehrInfo(this._e(feld));
        });
      });
      // Netzstrom heute: Verlauf des Werts der Integration, sonst des Netzbezugs.
      const netzEl = sr.getElementById("pv-v");
      if (netzEl) {
        netzEl.classList.add("klickbar");
        netzEl.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const id = this._netzKlickId();
          if (id) this._mehrInfo(id);
        });
      }
    }

    // Zirkulations-Pumpe: Direkter Schalter ohne Dialog
    const zirkEl = sr.getElementById("zirkulation-group");
    if (zirkEl && this._e("EXT401")) {
      zirkEl.classList.add("klickbar");
      zirkEl.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._schaltCircSwitch();
      });
    }
  },

  _schaltCircSwitch() {
    const switchId = this._e("EXT401");
    if (!switchId) return;

    const state = this._hass.states[switchId];
    const ist = Boolean(state && state.state === "on");
    const gehalten = this._gehaltenerWert("zirk", ist);
    const neu = !(gehalten !== null ? gehalten : ist);

    this._schalteSofort("zirk", neu, "homeassistant", neu ? "turn_on" : "turn_off", {
      entity_id: switchId,
    });
    this._update();
  },

  _oeffneDialog(f) {
    const sr = this.shadowRoot;
    const tempId = f.feld ? this._e(f.feld) : "";
    this._dialogKey = tempId && this._quelle.states[tempId] ? f.feld : null;
    this._dialogAnzeige = f.anzeige || null;
    // Zwischenueberschriften und die Zonenwahl haben kein Feld und
    // bleiben immer erhalten. Bei der Heizkurve zaehlt der Feldname der
    // gerade gewaehlten Zone.
    this._dialogAktionen = (f.aktionen || []).filter((a) =>
      !a.feld ? true : Boolean(this._e(a.feld))
    );
    this._dialogGruppen = f.werte || [];
    if (this._gehalten && this._gehalten["dialog"]) {
      clearTimeout(this._gehalten["dialog"].uhr);
      delete this._gehalten["dialog"];
    }

    sr.getElementById("dlg-title").textContent =
      (f.titel && this._t(f.titel)) || this._name(f.beschriftung) || this._t("f_einstellen");
    const reglerFeld = sr.getElementById("dlg-temp");
    reglerFeld.hidden = !this._dialogKey;
    const reglerKann = this._dialogKey && stellbar(this._e(this._dialogKey));
    reglerFeld.classList.toggle("nur-lesbar", !reglerKann);
    sr.querySelectorAll("#dlg-temp input, #dlg-temp button").forEach((e) => {
      e.disabled = !reglerKann;
    });
    this._baueAktionen();
    this._baueWerte();
    sr.getElementById("dialog").hidden = false;
    this._syncDialog();
    this._syncDemo();
  },

  /**
   * Ermittelt den Zustand eines Bedienelements.
   * Die Statusquelle hat Vorrang, denn ein Schaltbefehl meldet seinen
   * Zustand nicht immer zurueck. Liefert sie nichts, gilt der Schalter.
   * Rueckgabe null, wenn beides unbekannt ist.
   */
  _zustand(a) {
    const pruefe = (feld) => {
      if (!feld) return null;
      const id = this._e(feld);
      if (!id) return null;
      const roh = rawState(this._quelle, id);
      if (roh === null || roh === "unknown" || roh === "unavailable") return null;
      const optionen = zweiOptionen(this._quelle, id);
      if (optionen && optionen.includes(String(roh))) return optionen.indexOf(String(roh)) === 1;
      return isOn(this._quelle, id);
    };
    // Nur gelesene Werte, nichts wird angenommen.
    // Zuerst das Rueckmeldetopic, danach die Schaltentitaet.
    const ausStatus = pruefe(a.status);
    if (ausStatus !== null) return ausStatus;
    return pruefe(a.feld);
  },

  /** Gezeigter Zustand: der gerade geschaltete, bis die Anlage ihn meldet. */
  _zustandGezeigt(a) {
    const ist = this._zustand(a);
    const gehalten = this._gehaltenerWert(`schalter:${a.feld}`, ist);
    return gehalten !== null ? gehalten : ist;
  },

  /** Baut die Bedienelemente des offenen Fensters auf. */
  /**
   * Oeffnet das Verlaufsfenster von Home Assistant zu einer Entitaet.
   * Das Frontend lauscht auf hass-more-info und erwartet die Kennung
   * im Feld entityId. Das Ereignis muss die Schattengrenze verlassen
   * duerfen, daher bubbles und composed.
   */
  _mehrInfo(entityId) {
    if (!entityId) return;
    const ev = new Event("hass-more-info", { bubbles: true, composed: true });
    ev.detail = { entityId };
    this.dispatchEvent(ev);
    // Das Fenster von Home Assistant liegt ausserhalb der Karte und kann
    // etwas laden; die Animationen werden danach neu angelegt (takt.js).
    this._taktSpaeter(true);
  },

  /**
   * Listet unter den Schaltflaechen alle Entitaeten der Baugruppe auf.
   * Ein Klick oeffnet den Verlauf von Home Assistant.
   */
  _baueWerte() {
    const host = this.shadowRoot.getElementById("dlg-werte");
    if (!host) return;
    const gruppen = this._dialogGruppen || [];
    // Im Demomodus zeigen die Felder auf erfundene Entitaeten. Dafuer
    // gibt es in Home Assistant keinen Verlauf, darum entfaellt die Liste.
    // Aufgefuehrt wird nur, was zur jeweiligen Baugruppe gehoert und
    // wovon ein Verlauf etwas aussagt. Die Reihenfolge folgt der Liste.
    const felder = this._config.demo
      ? []
      : gruppen
          .map((key) => ENTITY_FIELDS.find((f) => f.key === key))
          .filter((f) => f && this._quelle.states[this._e(f.key)]);
    if (!felder.length) {
      host.innerHTML = "";
      return;
    }
    host.innerHTML =
      `<div class="lhc-field-label">${escapeHtml(this._t("r_verlauf_zeigen"))}</div>` +
      felder
        .map(
          (f, i) =>
            `<button type="button" class="lhc-wert" id="dlg-w${i}">
               <span>${escapeHtml(feldText(f, this._sp()))}</span>
               <b id="dlg-w${i}-v"></b>
             </button>`
        )
        .join("");
    felder.forEach((f, i) => {
      const el = this.shadowRoot.getElementById(`dlg-w${i}`);
      const wert = this.shadowRoot.getElementById(`dlg-w${i}-v`);
      const id = this._e(f.key);
      const st = this._quelle.states[id];
      if (wert && st) {
        // Temperaturunterschiede in K zeigt die Karte verstaendlicher in °C.
        const rohEinheit = (st.attributes && st.attributes.unit_of_measurement) || "";
        const einheit = rohEinheit === "K" ? "°C" : rohEinheit;
        const zahl = parseFloat(st.state);
        let text = st.state;
        if (!Number.isNaN(zahl) && /^[-\d.,\s]+$/.test(st.state)) {
          // Temperatur und Druck mit einer Nachkommastelle, alles andere
          // ohne. Sonst erscheint etwa 26.788 W, was im Deutschen wie
          // 26788 W gelesen wird.
          const stellen = ["°C", "bar"].includes(einheit) ? 1 : 0;
          text = zahl.toFixed(stellen).replace(".", DEZIMAL);
        }
        wert.textContent = einheit ? `${text} ${einheit}` : text;
      }
      if (el) el.addEventListener("click", () => this._mehrInfo(id));
    });
  },

  _baueAktionen() {
    const host = this.shadowRoot.getElementById("dlg-actions");
    const liste = this._dialogAktionen || [];
    host.innerHTML = liste
      .map((a, i) =>
        a.typ === "auswahl"
          ? `<label class="lhc-dialog-select">
               <span class="lhc-field-label">${escapeHtml(this._t(a.titel))}</span>
               <select id="dlg-a${i}"></select>
             </label>`

          : a.typ === "kurveknopf" || a.typ === "wwknopf"
          ? `<button type="button" class="lhc-dialog-action${a.schmal ? " schmal" : ""}" id="dlg-a${i}">${escapeHtml(this._t(a.titel))}</button>`
          : a.typ === "trenner"
          ? `<div class="lhc-trenner" id="dlg-a${i}"></div>`
          : a.typ === "wwplan"
          ? `<div class="lhc-plan" id="dlg-a${i}" hidden>
               <div class="lhc-num-kompakt"><span>${escapeHtml(this._t("fld_EXT403"))}</span><output data-plan="wert"></output></div>
               <div class="lhc-plan-info" data-plan="info" hidden></div>
               <div class="lhc-num-kompakt" data-plan="zeile-letzte"><span>${escapeHtml(this._t("fld_EXT404"))}</span><output data-plan="letzte"></output></div>
             </div>`
          : a.typ === "zahl"
          ? `<div class="lhc-num-kompakt">
               <span class="lhc-field-label">${escapeHtml(this._t(a.titel))}</span>
               <button type="button" class="lhc-step klein" id="dlg-a${i}-minus"
                       aria-label="${this._t("s_kleiner")}">&minus;</button>
               <output id="dlg-a${i}">--</output>
               <button type="button" class="lhc-step klein" id="dlg-a${i}-plus"
                       aria-label="${this._t("s_groesser")}">+</button>
             </div>${a.info ? `<div class="lhc-num-info" id="dlg-a${i}-sp"></div>` : ""}`
          : `<button type="button" class="lhc-dialog-action${a.schmal ? " schmal" : ""}" id="dlg-a${i}">--</button>`
      )
      .join("");

    liste.forEach((a, i) => {
      const el = this.shadowRoot.getElementById(`dlg-a${i}`);
      // Nur Anzeige, nichts zu bedienen.
      if (!el || a.typ === "trenner" || a.typ === "wwplan") return;
      if (a.typ === "auswahl") {
        el.addEventListener("change", () => {
          const id = this._e(a.feld);
          this._schalteSofort(`auswahl:${a.feld}`, el.value, "select", "select_option", {
            entity_id: id,
            option: el.value,
          });
        });
      } else if (a.typ === "wwknopf") {
        el.addEventListener("click", () => {
          this.shadowRoot.getElementById("dialog").hidden = true;
          this._wwOeffnen();
        });
      } else if (a.typ === "kurveknopf") {
        const k = this.shadowRoot.getElementById(`dlg-a${i}`);
        if (k) {
          k.addEventListener("click", () => {
            this.shadowRoot.getElementById("dialog").hidden = true;
            this._oeffneKurve(a.zone || 1);
          });
        }
      } else if (a.typ === "zahl") {
        // Schrittweise verstellen, begrenzt auf den zulaessigen Bereich.
        const stelle = (richtung) => {
          const feld = a.feld;
          const id = this._e(feld);
          if (!id) return;
          const kannEntitaet = stellbar(id);
          if (!kannEntitaet && !(a.befehl && this._heishaBefehle())) return;
          // Ausgangspunkt ist der zuletzt gesendete Wert, sonst zaehlt
          // mehrfaches Druecken nicht weiter, solange die Anlage den
          // alten Wert meldet.
          const ist = numState(this._quelle, id);
          const gehalten = this._gehaltenerWert(id, ist);
          const jetzt = gehalten !== null ? gehalten : ist;
          if (jetzt === null) return;
          const schritt = a.schritt || 1;
          // Das Plus erhoeht immer den angezeigten Wert.
          const neu = clamp(
            Math.round((jetzt + richtung * (a.vorzeichen || 1) * schritt) * 10) / 10,
            a.min,
            a.max
          );
          if (neu === jetzt) return;
          // Der neue Wert wird sofort angezeigt und gehalten, bis die
          // Anlage ihn zurueckmeldet. Sonst wirkt die Bedienung traege.
          this._halte(id, neu);
          if (kannEntitaet) {
            this._quelle.callService(id.split(".")[0], "set_value", {
              entity_id: id,
              value: neu,
            });
            this._syncAktionen();
            return;
          }
          // Rueckfall: HeishaMon nimmt den Wert ueber seinen Befehlskanal
          // entgegen.
          const praefix = this._config.mqtt_prefix || "panasonic_heat_pump";
          const nutzlast = String(neu);
          this._quelle.callService("mqtt", "publish", {
            topic: `${praefix}/commands/${a.befehl}`,
            payload: nutzlast,
          });
          this._syncAktionen();
        };
        const minus = this.shadowRoot.getElementById(`dlg-a${i}-minus`);
        const plus = this.shadowRoot.getElementById(`dlg-a${i}-plus`);
        if (minus) minus.addEventListener("click", () => stelle(-1));
        if (plus) plus.addEventListener("click", () => stelle(1));
      } else if (a.typ === "zone") {
        el.addEventListener("click", () => this._zoneSchalten(a.nummer));
      } else {
        el.addEventListener("click", () => {
          const id = this._e(a.feld);
          const an = this._zustandGezeigt(a);
          const neu = an !== true;
          // Auswahlfeld mit zwei Optionen: ueber die Position schalten,
          // nicht ueber feste Texte wie "on".
          const bereich = String(id || "").split(".")[0];
          if (bereich === "select" || bereich === "input_select") {
            const optionen = zweiOptionen(this._quelle, id);
            if (!optionen) return;
            this._schalteSofort(`schalter:${a.feld}`, neu, bereich, "select_option", {
              entity_id: id,
              option: optionen[neu ? 1 : 0],
            });
          } else {
            this._schalteSofort(`schalter:${a.feld}`, neu, "homeassistant", neu ? "turn_on" : "turn_off", {
              entity_id: id,
            });
          }
          this._syncAktionen();
        });
      }
    });
  },

  /**
   * Hoechstes Wasser-Soll der aktiven Heizkreise (TOP42, TOP43; aktiv laut
   * TOP94). Daraus bildet Panasonic das Pufferziel.
   */
  _kreisSoll(q) {
    const zonen = numState(q, this._e("TOP94"));
    const werte = [];
    if (zonen === null || zonen === 0 || zonen === 2) werte.push(numState(q, this._e("TOP42")));
    if (zonen === null || zonen === 1 || zonen === 2) werte.push(numState(q, this._e("TOP43")));
    const da = werte.filter((v) => v !== null);
    return da.length ? Math.max(...da) : null;
  },

  /** Haelt die Bedienelemente auf dem aktuellen Stand. */
  _syncAktionen() {
    const liste = this._dialogAktionen || [];
    // Gruen bedeutet eingeschaltet, rot ausgeschaltet, grau unbekannt.
    const farbeSetzen = (el, zustand) => {
      el.classList.toggle("is-an", zustand === true);
      el.classList.toggle("is-aus", zustand === false);
    };
    liste.forEach((a, i) => {
      const el = this.shadowRoot.getElementById(`dlg-a${i}`);
      const st = this._quelle.states[this._e(a.feld)];
      if (!el) return;
      if (a.typ === "kurveknopf" || a.typ === "wwknopf" || a.typ === "trenner") return;
      if (a.typ !== "zone" && !st) return;
      if (a.typ === "wwplan") {
        // Geplante und letzte Ladung von HeishaMon by Lutarym.
        const p = this._wwPlanTexte(this._wwPlan());
        el.hidden = !p;
        if (!p) return;
        const teil = (k) => el.querySelector(`[data-plan="${k}"]`);
        teil("wert").textContent = p.wert;
        teil("info").textContent = p.info.join(" · ");
        teil("info").hidden = !p.info.length;
        teil("letzte").textContent = p.letzte || "--";
        teil("zeile-letzte").hidden = !this._e("EXT404");
        return;
      }
      if (a.typ === "zahl") {
        // Nur lesbare Entitaeten lassen sich nicht stellen. Die Knoepfe
        // bleiben sichtbar, aber ausgegraut, und die Beschriftung sagt
        // warum. Sonst wirkt es wie ein Fehler der Karte.
        const feldName = a.feld;
        const kann = stellbar(this._e(feldName)) || Boolean(a.befehl && this._heishaBefehle());
        [`dlg-a${i}-minus`, `dlg-a${i}-plus`].forEach((kid) => {
          const k = this.shadowRoot.getElementById(kid);
          if (k) k.disabled = !kann;
        });
        const beschriftung = el.parentElement
          ? el.parentElement.querySelector(".lhc-field-label")
          : null;
        if (beschriftung) {
          const hinweis = this._t("f_nur_lesbar");
          const rein = beschriftung.textContent.replace(hinweis, "");
          beschriftung.textContent = kann ? rein : rein + hinweis;
        }
        // Angezeigt wird die Temperatur, ab der geladen wird, nicht die
        // rohe Differenz. Das ist die Angabe, die im Alltag zaehlt.
        const idFeld = this._e(feldName);
        const istWert = numState(this._quelle, idFeld);
        const gehalten = this._gehaltenerWert(idFeld, istWert);
        const roh = gehalten !== null ? gehalten : istWert;
        const ziel = a.bezug ? numState(this._quelle, this._e(a.bezug)) : null;
        el.textContent =
          roh === null
            ? "--"
            : ziel === null
            ? `${fmt(roh, 0)} ${a.einheit || "°C"}`
            : `${fmt(ziel - Math.abs(roh), 0)} °C`;
        // Darunter die Erklaerung: beim Warmwasser die eingestellte
        // Schaltdifferenz, beim Puffer, wie sich das Pufferziel ergibt.
        const sp = this.shadowRoot.getElementById(`dlg-a${i}-sp`);
        if (sp) {
          let info = "";
          if (roh !== null && a.info === "ww") info = tf(this._t("f_schaltdifferenz"), { v: fmt(roh, 0) });
          if (roh !== null && a.info === "puffer") {
            const h = this._kreisSoll(this._quelle);
            info = h === null
              ? this._t("f_puffer_info_o")
              : tf(this._t("f_puffer_info"), { h: fmt(h, 0), d: fmt(roh, 0), z: fmt(h + roh, 0) });
          }
          sp.textContent = info;
          sp.hidden = !info;
        }
        return;
      }
      if (a.typ === "auswahl") {
        const optionen = st.attributes.options || [];
        const kennung = optionen.join("|");
        if (el.dataset.kennung !== kennung) {
          el.innerHTML = optionen
            .map(
              (o) =>
                `<option value="${escapeHtml(o)}">${escapeHtml(
                  a.texte[o] !== undefined ? wertText(a.texte[o], this._sp()) : o
                )}</option>`
            )
            .join("");
          el.dataset.kennung = kennung;
        }
        // Die gerade getroffene Wahl bleibt stehen, bis die Anlage sie meldet.
        const gehalten = this._gehaltenerWert(`auswahl:${a.feld}`, st.state);
        const zeigen = gehalten !== null ? gehalten : st.state;
        if (el.value !== zeigen) el.value = zeigen;
      } else if (a.typ === "zone") {
        const aktiv = this._zoneAktiv(a.nummer);
        const andere = this._zoneAktiv(a.nummer === 1 ? 2 : 1);
        el.textContent =
          aktiv === null
            ? this._t("r_zonen_unbekannt")
            : aktiv
            ? this._t("f_zone_aus")
            : this._t("f_zone_an");
        // Der letzte verbleibende Kreis laesst sich nicht abschalten.
        el.disabled = aktiv === true && andere !== true;
        if (el.disabled) el.textContent = this._t("r_einziger_kreis");
        farbeSetzen(el, el.disabled ? null : aktiv);
      } else {
        const an = this._zustandGezeigt(a);
        el.textContent =
          an === null
            ? `${this._t(a.aus)} (${this._t("unbekannt")})`
            : this._t(an ? a.an : a.aus);
        farbeSetzen(el, an);
      }
    });
  },

  _schliesseDialog() {
    // Noch nicht abgesendeten Wert vor dem Schliessen nachreichen.
    if (this._offen && this._schreibeDialog) {
      this._schreibeDialog(this._offen.wert, this._offen.entitaet);
    }
    this._offen = null;
    if (this._offenTimer) {
      clearTimeout(this._offenTimer);
      this._offenTimer = null;
    }
    this._dialogKey = null;
    this._dialogAnzeige = null;
    this._dialogAktionen = null;
    this._dialogZieht = false;
    this.shadowRoot.getElementById("dialog").hidden = true;
  },

  /** Haelt das offene Fenster auf dem aktuellen Stand. */
  _syncDialog() {
    if (this.shadowRoot.getElementById("dialog").hidden) return;
    this._syncAktionen();
    if (!this._dialogKey) return;
    const sr = this.shadowRoot;
    const st = this._quelle.states[this._e(this._dialogKey)];
    if (!st) return this._schliesseDialog();
    const range = sr.getElementById("dlg-range");

    // Bei den Heizkreisen hat der stellbare Wert (TOP27, TOP34) zwei
    // Bedeutungen. Im Heizkurvenbetrieb (TOP76 = 0) ist er die
    // Verschiebung der Kurve von -5 bis +5 K, im Direktbetrieb die
    // Wassertemperatur. HeishaMon by Lutarym meldet die Betriebsart im
    // Attribut "modus" und passt min und max an.
    const a = st.attributes || {};
    const wert = parseFloat(st.state);
    if (Number.isNaN(wert)) return;
    let lo = Number(a.min !== undefined ? a.min : 15);
    let hi = Number(a.max !== undefined ? a.max : 65);
    const modus = a.modus === undefined || a.modus === null ? null : Number(a.modus);
    let versch = false;
    if (this._dialogAnzeige) {
      if (modus === 0) versch = true;
      else if (modus === null && lo >= -5 && hi <= 5 && lo < 0) versch = true;
      else if (modus === null && lo <= -5 && hi >= 20) {
        // Betriebsart unbekannt: der Wert selbst zeigt, welcher Bereich gilt.
        versch = wert >= -5 && wert <= 5;
      }
      if (versch) {
        lo = Math.max(lo, -5);
        hi = Math.min(hi, 5);
      } else if (lo <= -5 && hi >= 20) {
        // Gemeinsamer Bereich bei unbekannter Betriebsart: direkt ab 20 °C.
        lo = 20;
      }
    }
    this._dialogEinheit = versch ? "K" : "°C";
    range.min = lo;
    range.max = hi;
    range.step = Number(a.step !== undefined ? a.step : 1);
    sr.getElementById("dlg-min").textContent = this._dlgText(lo);
    sr.getElementById("dlg-max").textContent = this._dlgText(hi);
    // Im Heizkurvenbetrieb steht darunter, welche Wassertemperatur sich
    // aus Kurve und Verschiebung ergibt.
    let hinweis = "";
    if (versch) {
      const ziel = numState(this._quelle, this._e(this._dialogAnzeige));
      hinweis = this._t("s_versch") +
        (ziel === null ? "" : ` · ${tf(this._t("s_ziel"), { v: fmt(ziel, 0) })}`);
    }
    sr.getElementById("dlg-hinweis").textContent = hinweis;
    if (this._dialogZieht) return;
    const gehalten = this._gehaltenerWert("dialog", wert);
    const zeigen = clamp(gehalten !== null ? gehalten : wert, lo, hi);
    range.value = zeigen;
    sr.getElementById("dlg-value").textContent = this._dlgText(zeigen);
  },

  /** Wert im Stellfenster mit Einheit. Eine Verschiebung mit Vorzeichen. */
  _dlgText(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "--";
    const zahl = String(v).replace(".", DEZIMAL);
    if (this._dialogEinheit === "K") return `${v > 0 ? "+" : ""}${zahl} °C`;
    return `${zahl} °C`;
  },
};
