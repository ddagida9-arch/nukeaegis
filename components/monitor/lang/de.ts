import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS Lagezentrum', brandSub: 'Koreanisches KI-Monitoring: Verteidigung, Nuklearkatastrophen, Sicherheit', modeFull: 'Live · volles Backend', modeLite: 'Live · Lite-Modus', live: 'LIVE', offline: 'Getrennt',
  utc: 'UTC', kst: 'KST', lastUpdate: 'Zuletzt aktualisiert', display: 'Anzeige', desktop: 'Desktop', wall: '4K-Wand', sim: 'Nuklearkatastrophen-Simulator', earth: 'Erdkundung', login: 'Anmelden', logout: 'Abmelden', admin: 'Verwaltung',
  search: 'Suche', searchPh: 'Land · Stadt · Adresse · Schutzraum · Koordinaten', countries: 'Länder', cities: 'Städte', capital: 'Hauptstadt', noResults: 'Keine Treffer', layers: 'Datenebenen',
  lyEvents: 'Katastrophen', lyBorders: 'Grenzen', lyCapitals: 'Hauptstädte und Großstädte', lyWind: 'Windströmung (Modell)', lyTemp: 'Temperaturraster (Modell)', lyShelters: 'Zivilschutzräume', lyWatch: 'Beobachtungsgebiete',
  basemap: 'Karte', bmSat: 'Satellit', bmHybrid: 'Satellit + Namen', bmRoad: 'Straße', bmNight: 'Nacht', bmDate: 'Bilder nach Datum', date: 'Datum (UTC)', terrain3d: '3D-Gebäude',
  filters: 'Ereignisfilter', hazard: 'Gefahrenart', minRisk: 'Mindeststufe', window: 'Zeitraum', h24: '24 Std.', h72: '72 Std.', d7: '7 Tage', d30: '30 Tage',
  tools: 'Werkzeuge', measureDist: 'Entfernung messen', measureArea: 'Fläche messen', clear: 'Löschen',
  earthquake: 'Erdbeben', tropical_cyclone: 'Tropischer Wirbelsturm', flood: 'Hochwasser', volcano: 'Vulkan', drought: 'Dürre', wildfire: 'Waldbrand', tsunami: 'Tsunami', other: 'Sonstiges',
  riskIndex: 'Globaler Risikoindex', riskNote: 'Interne Plattformstufe — keine amtliche Warnstufe', topEvents: 'Wichtige Ereignisse', aiTitle: 'KI-Lageanalyse', aiNone: 'Noch kein KI-Lagebericht.',
  aiGenerate: 'KI-Bericht erstellen', aiNeedLogin: 'Angemeldete Operatoren können Berichte erstellen.', aiNote: 'Die KI-Analyse ersetzt keine amtlichen Warnungen und Mitteilungen.', aiSources: 'Belegereignisse',
  anomalies: 'Ungewöhnliche Zunahmen', noAnomaly: 'Keine ungewöhnliche Zunahme', nuclear: 'Nuklear · Strahlung (amtlich)', radNotConnected: 'Amtliches Strahlenmessnetz nicht verbunden', korea: 'Republik Korea',
  koreaEvents: 'Ereignisse rund um die Halbinsel (7 T.)', koreaWeather: 'Wetter in Seoul (Modell)', watch: 'Beobachtungsgebiete', watchAdd: 'Ansichtsmitte hinzufügen', watchNeedLogin: 'Zum Speichern bitte anmelden.',
  timeline: 'Ereigniszeitleiste', replay: 'Abspielen', stop: 'Stopp', byCountry: 'Ereignisse nach Land', trend: 'Risikoverlauf', sources: 'Datenquellen',
  occurred: 'Eingetreten', published: 'Veröffentlicht', collected: 'Erfasst', updated: 'Quelle aktualisiert', source: 'Quelle', reliability: 'Zuverlässigkeit', verification: 'Prüfung',
  verified: 'Geprüft', unverified: 'Ungeprüft', in_review: 'In Prüfung', valueType: 'Werttyp', measured: 'Gemessen', estimated: 'Geschätzt', simulated: 'Simuliert',
  accuracy: 'Ortsgenauigkeit', severity: 'Stärke', basis: 'Grundlage der Stufe', original: 'Quelle öffnen', depth: 'Tiefe', duplicates: 'Gleiches Ereignis (abgeglichen)', close: 'Schließen',
  weather: 'Wetter', temp: 'Temperatur', humidity: 'Luftfeuchte', precip: 'Niederschlag', pressure: 'Luftdruck', cloud: 'Bewölkung', wind: 'Wind', air: 'Luftqualität', forecast24: '24-Std.-Vorhersage',
  shelters: 'Schutzräume in der Nähe', shelterNone: 'Kein registrierter Schutzraum im Umkreis von 2 km.', directions: 'Route', capacity: 'Kapazität', underground: 'Unterirdisch', aboveground: 'Oberirdisch', unknown: 'Unbekannt',
  distance: 'Entfernung', people: 'Pers.', region: 'Region', area: 'Fläche', countryEvents: 'Aktuelle Ereignisse', noEvents: 'Keine Ereignisse im Zeitraum', loading: 'Wird geladen…', errorPrefix: 'Fehler',
  liteNote: 'Lite-Modus: USGS, GDACS und Open-Meteo werden direkt abgefragt. Schutzräume, Verwaltung, KI und Verlauf brauchen das volle Backend.', email: 'E-Mail', password: 'Passwort', coords: 'Position', alt: 'Höhe', cam: 'Kamera',
};

export const shell: Shell = {
  m_situation: '3D-Globus', d_situation: 'Weltweite Katastrophenlage · KI-Analyse', m_scenario: 'Nuklearexplosion simulieren', d_scenario: 'Lehrszenarien · geprüfte Modellergebnisse',
  m_weather: 'Wetter live', d_weather: 'Beobachtung · Kürzestfrist · Vorhersage · Warnungen', m_radiation: 'Radioaktiver Niederschlag', d_radiation: 'Umgebungsstrahlung · Ausbreitungsmodelle',
  m_evacuation: 'Evakuierungsrouten', d_evacuation: 'Routen im Straßennetz · Schutz in Gebäuden', m_shelters: 'Schutzräume', d_shelters: 'Nationale Zivilschutzraum-Datenbank · 3D',
  m_report: 'Analyseberichte', d_report: 'PDF- · Word-Berichte · Druck', m_settings: 'Systemeinstellungen', d_settings: 'Anzeige · Sprache · Konto · weitere Seiten',
  sub: 'Lagezentrum Nuklearkatastrophen · Lehrsimulation', nowCta: 'Was jetzt tun', panel: 'Bedienfeld', panelClose: 'Bedienfeld schließen', panelOpen: 'Bedienfeld öffnen',
  railCollapse: 'Seitenleiste einklappen', railExpand: 'Seitenleiste ausklappen', menuOpen: 'Menü öffnen', menuClose: 'Menü schließen', menu: 'Menü',
  language: 'Sprache', sidebar: 'Seitenleiste', sidebarNames: 'Menünamen anzeigen', a11y: 'Anzeige und Barrierefreiheit', safety: 'Persönliche Sicherheit', other: 'Weitere Seiten',
  account: 'Konto', role: 'Rolle', signedIn: 'Angemeldet', settingsClose: 'Einstellungen schließen',
  ln_now: 'Was ich an meinem Ort jetzt tun soll', ln_alerts: 'Amtliche Katastrophen-SMS', ln_prepare: 'Familien-Notfallplan', ln_training: 'Evakuierungsübung Schritt für Schritt', ln_explosion: 'Explosionsvisualisierung', ln_reports: 'Berichtsautomatik',
  unit: 'Einheit', source: 'Quelle', server: 'Server', worker: 'Datensammler', ok: 'OK', down: 'getrennt', stopped: 'gestoppt',
  fine: 'NUKE AEGIS ist eine Lern- und Übungsplattform. Im echten Notfall gelten die amtlichen Warnungen und Anweisungen. Gefahrenwerte erscheinen nur mit geprüften Daten, sonst „keine Daten“.',
  modOnlyKo: 'Die Bereiche innerhalb der Module sind auf Koreanisch.',
  k_observed: 'Beobachtet', k_forecast: 'Vorhersage', k_model: 'Modellergebnis (Simulation)', k_visual: 'Lehrvisualisierung (keine Berechnung)', k_official: 'Amtlich', k_reference: 'Referenzdaten', k_sample: 'Beispiel (nicht echt)',
  s_connected: 'Verbunden', s_stale: 'Verzögert', s_error: 'Fehler', s_not_configured: 'API-Schlüssel fehlt', s_pending: 'Nicht umgesetzt', s_manual: 'Manueller Upload', s_disabled: 'Deaktiviert',
  s_no_data: 'Keine Daten (nicht verbunden)', s_offline: 'Server nicht erreichbar',
  l_events: 'Katastrophen', l_wx_field: 'Windraster (ECMWF/KMA)', l_wx_stations: 'Wetterstationen', l_scn_visual: 'Visuelle Explosionseffekte', l_scn_blast: 'Überdruck (geprüftes Modell)',
  l_scn_thermal: 'Wärmestrahlung (geprüftes Modell)', l_scn_fallout: 'Fallout (geprüftes Modell)', l_scn_other: 'Anfangsstrahlung, Schutz u. a. (Modelle)', l_rad_stations: 'Strahlenmessstationen',
  l_rad_dispersion: 'Ausbreitungsergebnisse', l_evac_routes: 'Evakuierungsrouten', l_evac_overlays: 'Straßensperren · Gefahrenzonen', l_shelters: 'Schutzräume',
};
export const risk = ['', 'Normal', 'Beobachten', 'Vorsicht', 'Alarm', 'Ernst'];
export const locale = 'de-DE';
