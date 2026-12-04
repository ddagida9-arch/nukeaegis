import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS — salle de situation', brandSub: 'Surveillance coréenne par IA : défense, catastrophes nucléaires, sécurité', modeFull: 'En direct · serveur complet', modeLite: 'En direct · mode allégé', live: 'LIVE', offline: 'Déconnecté',
  utc: 'UTC', kst: 'KST', lastUpdate: 'Dernière mise à jour', display: 'Affichage', desktop: 'Bureau', wall: 'Mur 4K', sim: 'Simulateur de catastrophe nucléaire', earth: 'Explorateur de la Terre', login: 'Connexion', logout: 'Déconnexion', admin: 'Administration',
  search: 'Recherche', searchPh: 'Pays · ville · adresse · abri · coordonnées', countries: 'Pays', cities: 'Villes', capital: 'Capitale', noResults: 'Aucun résultat', layers: 'Couches de données',
  lyEvents: 'Catastrophes', lyBorders: 'Frontières', lyCapitals: 'Capitales et grandes villes', lyWind: 'Vent (modèle)', lyTemp: 'Grille de température (modèle)', lyShelters: 'Abris de défense civile', lyWatch: 'Zones surveillées',
  basemap: 'Carte', bmSat: 'Satellite', bmHybrid: 'Satellite + noms', bmRoad: 'Routière', bmNight: 'Nuit', bmDate: 'Images datées', date: 'Date (UTC)', terrain3d: 'Bâtiments 3D',
  filters: 'Filtres', hazard: 'Type d’aléa', minRisk: 'Niveau minimal', window: 'Période', h24: '24 h', h72: '72 h', d7: '7 jours', d30: '30 jours',
  tools: 'Outils', measureDist: 'Mesurer une distance', measureArea: 'Mesurer une surface', clear: 'Effacer',
  earthquake: 'Séisme', tropical_cyclone: 'Cyclone tropical', flood: 'Inondation', volcano: 'Volcan', drought: 'Sécheresse', wildfire: 'Feu de forêt', tsunami: 'Tsunami', other: 'Autre',
  riskIndex: 'Indice de risque mondial', riskNote: 'Niveau interne de la plateforme — pas un niveau d’alerte officiel', topEvents: 'Événements majeurs', aiTitle: 'Analyse IA de la situation', aiNone: 'Aucun rapport IA pour l’instant.',
  aiGenerate: 'Générer un rapport IA', aiNeedLogin: 'Les opérateurs connectés peuvent générer un rapport.', aiNote: 'L’analyse IA ne remplace pas les alertes et annonces officielles.', aiSources: 'Événements sources',
  anomalies: 'Hausses inhabituelles', noAnomaly: 'Aucune hausse inhabituelle', nuclear: 'Nucléaire · radiologique (officiel)', radNotConnected: 'Réseau officiel de surveillance radiologique non connecté', korea: 'République de Corée',
  koreaEvents: 'Événements autour de la péninsule (7 j)', koreaWeather: 'Météo à Séoul (modèle)', watch: 'Zones surveillées', watchAdd: 'Ajouter le centre de la vue', watchNeedLogin: 'Connectez-vous pour enregistrer des zones.',
  timeline: 'Chronologie', replay: 'Rejouer', stop: 'Arrêter', byCountry: 'Événements par pays', trend: 'Évolution du risque', sources: 'Sources de données',
  occurred: 'Survenu', published: 'Publié', collected: 'Collecté', updated: 'Source mise à jour', source: 'Source', reliability: 'Fiabilité', verification: 'Vérification',
  verified: 'Vérifié', unverified: 'Non vérifié', in_review: 'En cours de vérification', valueType: 'Type de valeur', measured: 'Mesurée', estimated: 'Estimée', simulated: 'Simulée',
  accuracy: 'Précision de position', severity: 'Intensité', basis: 'Base du niveau', original: 'Voir la source', depth: 'Profondeur', duplicates: 'Même événement (recoupé)', close: 'Fermer',
  weather: 'Météo', temp: 'Température', humidity: 'Humidité', precip: 'Précipitations', pressure: 'Pression', cloud: 'Nébulosité', wind: 'Vent', air: 'Qualité de l’air', forecast24: 'Prévision 24 h',
  shelters: 'Abris proches', shelterNone: 'Aucun abri enregistré dans un rayon de 2 km.', directions: 'Itinéraire', capacity: 'Capacité', underground: 'Souterrain', aboveground: 'En surface', unknown: 'Inconnu',
  distance: 'Distance', people: 'pers.', region: 'Région', area: 'Superficie', countryEvents: 'Événements récents', noEvents: 'Aucun événement sur la période', loading: 'Chargement…', errorPrefix: 'Erreur',
  liteNote: 'Mode allégé : USGS, GDACS et Open-Meteo sont interrogés directement. Les abris, l’administration, l’IA et l’historique nécessitent le serveur complet.', email: 'E-mail', password: 'Mot de passe', coords: 'Position', alt: 'Altitude', cam: 'Caméra',
};

export const shell: Shell = {
  m_situation: 'Globe 3D', d_situation: 'Catastrophes dans le monde · analyse IA', m_scenario: 'Simulation d’explosion nucléaire', d_scenario: 'Scénarios pédagogiques · résultats de modèles validés',
  m_weather: 'Météo en direct', d_weather: 'Observations · prévision immédiate · prévisions · alertes', m_radiation: 'Retombées radioactives', d_radiation: 'Radioactivité ambiante · modèles de dispersion',
  m_evacuation: 'Itinéraires d’évacuation', d_evacuation: 'Calcul sur le réseau routier · mise à l’abri', m_shelters: 'Abris', d_shelters: 'Base nationale des abris de défense civile · 3D',
  m_report: 'Rapports d’analyse', d_report: 'Rapports PDF · Word · impression', m_settings: 'Paramètres', d_settings: 'Affichage · langue · compte · autres écrans',
  sub: 'Gestion des catastrophes nucléaires · simulation pédagogique', nowCta: 'Que faire maintenant', panel: 'Panneau de contrôle', panelClose: 'Fermer le panneau', panelOpen: 'Ouvrir le panneau',
  railCollapse: 'Réduire le menu', railExpand: 'Déplier le menu', menuOpen: 'Ouvrir le menu', menuClose: 'Fermer le menu', menu: 'Menu',
  language: 'Langue', sidebar: 'Menu latéral', sidebarNames: 'Afficher les noms du menu', a11y: 'Affichage et accessibilité', safety: 'Sécurité personnelle', other: 'Autres écrans',
  account: 'Compte', role: 'Rôle', signedIn: 'Connecté', settingsClose: 'Fermer les paramètres',
  ln_now: 'Que faire là où je suis', ln_alerts: 'Alertes SMS officielles', ln_prepare: 'Plan d’urgence familial', ln_training: 'Exercice d’évacuation pas à pas', ln_explosion: 'Visualisation d’explosion', ln_reports: 'Rapports automatiques',
  unit: 'Unité', source: 'Source', server: 'Serveur', worker: 'Collecteur', ok: 'OK', down: 'coupé', stopped: 'arrêté',
  fine: 'NUKE AEGIS est une plateforme d’éducation et de formation. En cas d’urgence réelle, suivez les alertes et consignes officielles. Les valeurs de danger n’apparaissent qu’avec des données validées, sinon « pas de données ».',
  modOnlyKo: 'Les panneaux internes de chaque module sont en coréen.',
  k_observed: 'Observé', k_forecast: 'Prévision', k_model: 'Résultat de modèle (simulation)', k_visual: 'Visuel pédagogique (pas un calcul)', k_official: 'Officiel', k_reference: 'Référence', k_sample: 'Échantillon (non réel)',
  s_connected: 'Connecté', s_stale: 'En retard', s_error: 'Erreur', s_not_configured: 'Clé API absente', s_pending: 'Non implémenté', s_manual: 'Import manuel', s_disabled: 'Désactivé',
  s_no_data: 'Pas de données (non connecté)', s_offline: 'Serveur injoignable',
  l_events: 'Catastrophes', l_wx_field: 'Grille de vent (ECMWF/KMA)', l_wx_stations: 'Stations météo', l_scn_visual: 'Effets visuels de l’explosion', l_scn_blast: 'Surpression (modèle validé)',
  l_scn_thermal: 'Rayonnement thermique (modèle validé)', l_scn_fallout: 'Retombées (modèle validé)', l_scn_other: 'Rayonnement initial, protection… (modèles)', l_rad_stations: 'Stations de surveillance radiologique',
  l_rad_dispersion: 'Résultats de dispersion', l_evac_routes: 'Itinéraires d’évacuation', l_evac_overlays: 'Routes fermées · zones dangereuses', l_shelters: 'Abris',
};
export const risk = ['', 'Normal', 'Veille', 'Prudence', 'Alerte', 'Grave'];
export const locale = 'fr-FR';
