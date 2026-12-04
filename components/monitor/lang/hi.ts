import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS एकीकृत स्थिति कक्ष', brandSub: 'कोरियाई AI वैश्विक रक्षा · परमाणु आपदा · आपदा सुरक्षा निगरानी', modeFull: 'लाइव · पूर्ण बैकएंड', modeLite: 'लाइव · हल्का मोड', live: 'LIVE', offline: 'कनेक्शन टूटा',
  utc: 'UTC', kst: 'KST', lastUpdate: 'अंतिम अपडेट', display: 'स्क्रीन', desktop: 'डेस्कटॉप', wall: '4K वॉल', sim: 'परमाणु आपदा सिम्युलेटर', earth: 'पृथ्वी अन्वेषण', login: 'साइन इन', logout: 'साइन आउट', admin: 'प्रशासक',
  search: 'खोज', searchPh: 'देश · शहर · पता · आश्रय · निर्देशांक', countries: 'देश', cities: 'शहर', capital: 'राजधानी', noResults: 'कोई परिणाम नहीं', layers: 'डेटा परतें',
  lyEvents: 'आपदा घटनाएँ', lyBorders: 'सीमाएँ', lyCapitals: 'राजधानियाँ और प्रमुख शहर', lyWind: 'हवा का प्रवाह (मॉडल)', lyTemp: 'तापमान ग्रिड (मॉडल)', lyShelters: 'नागरिक सुरक्षा आश्रय', lyWatch: 'निगरानी क्षेत्र',
  basemap: 'नक्शा', bmSat: 'उपग्रह', bmHybrid: 'उपग्रह + नाम', bmRoad: 'सामान्य', bmNight: 'रात', bmDate: 'तिथि अनुसार उपग्रह चित्र', date: 'तिथि (UTC)', terrain3d: '3D इमारतें',
  filters: 'घटना फ़िल्टर', hazard: 'आपदा का प्रकार', minRisk: 'न्यूनतम स्तर', window: 'अवधि', h24: '24 घंटे', h72: '72 घंटे', d7: '7 दिन', d30: '30 दिन',
  tools: 'उपकरण', measureDist: 'दूरी मापें', measureArea: 'क्षेत्रफल मापें', clear: 'साफ़ करें',
  earthquake: 'भूकंप', tropical_cyclone: 'उष्णकटिबंधीय चक्रवात', flood: 'बाढ़', volcano: 'ज्वालामुखी', drought: 'सूखा', wildfire: 'जंगल की आग', tsunami: 'सुनामी', other: 'अन्य',
  riskIndex: 'वैश्विक जोखिम सूचकांक', riskNote: 'प्लेटफ़ॉर्म का आंतरिक स्तर — यह सरकारी आधिकारिक चेतावनी स्तर नहीं है', topEvents: 'मुख्य घटनाएँ', aiTitle: 'AI स्थिति विश्लेषण', aiNone: 'अभी तक कोई AI स्थिति रिपोर्ट नहीं है।',
  aiGenerate: 'AI रिपोर्ट बनाएँ', aiNeedLogin: 'ऑपरेटर साइन इन करके रिपोर्ट बना सकते हैं।', aiNote: 'AI विश्लेषण सरकार की आधिकारिक चेतावनियों और घोषणाओं का स्थान नहीं लेता।', aiSources: 'आधार घटनाएँ',
  anomalies: 'असामान्य वृद्धि', noAnomaly: 'कोई असामान्य वृद्धि नहीं', nuclear: 'परमाणु · विकिरण (आधिकारिक)', radNotConnected: 'आधिकारिक विकिरण निगरानी नेटवर्क जुड़ा नहीं है', korea: 'कोरिया गणराज्य',
  koreaEvents: 'प्रायद्वीप के आसपास की घटनाएँ (7 दिन)', koreaWeather: 'सियोल का मौसम (मॉडल)', watch: 'निगरानी क्षेत्र', watchAdd: 'वर्तमान दृश्य का केंद्र जोड़ें', watchNeedLogin: 'निगरानी क्षेत्र सहेजने के लिए साइन इन करें।',
  timeline: 'घटना समयरेखा', replay: 'फिर से चलाएँ', stop: 'रोकें', byCountry: 'देशवार घटनाएँ', trend: 'जोखिम प्रवृत्ति', sources: 'डेटा स्रोत',
  occurred: 'घटना का समय', published: 'प्रकाशन समय', collected: 'संग्रह समय', updated: 'स्रोत अपडेट', source: 'स्रोत', reliability: 'विश्वसनीयता', verification: 'सत्यापन',
  verified: 'सत्यापित', unverified: 'असत्यापित', in_review: 'समीक्षा में', valueType: 'मान का प्रकार', measured: 'मापा गया', estimated: 'अनुमानित', simulated: 'सिम्युलेशन',
  accuracy: 'स्थान की सटीकता', severity: 'तीव्रता', basis: 'स्तर का आधार', original: 'मूल स्रोत देखें', depth: 'गहराई', duplicates: 'वही घटना (परस्पर जाँच)', close: 'बंद करें',
  weather: 'मौसम', temp: 'तापमान', humidity: 'आर्द्रता', precip: 'वर्षा', pressure: 'दाब', cloud: 'बादल', wind: 'हवा', air: 'वायु गुणवत्ता', forecast24: '24 घंटे का पूर्वानुमान',
  shelters: 'पास के आश्रय', shelterNone: '2 किमी के भीतर कोई पंजीकृत आश्रय नहीं है।', directions: 'रास्ता', capacity: 'क्षमता', underground: 'भूमिगत', aboveground: 'ज़मीन के ऊपर', unknown: 'अज्ञात',
  distance: 'दूरी', people: 'लोग', region: 'क्षेत्र', area: 'क्षेत्रफल', countryEvents: 'हाल की घटनाएँ', noEvents: 'इस अवधि में कोई घटना नहीं', loading: 'लोड हो रहा है…', errorPrefix: 'त्रुटि',
  liteNote: 'हल्का मोड: USGS, GDACS और Open-Meteo से सीधे पूछा जाता है। आश्रय, प्रशासन, AI और इतिहास के लिए पूर्ण बैकएंड चाहिए।', email: 'ईमेल', password: 'पासवर्ड', coords: 'स्थिति', alt: 'ऊँचाई', cam: 'कैमरा',
};

export const shell: Shell = {
  m_situation: '3D ग्लोब', d_situation: 'वैश्विक आपदा स्थिति · AI विश्लेषण', m_scenario: 'परमाणु विस्फोट सिम्युलेशन', d_scenario: 'प्रशिक्षण परिदृश्य · स्वीकृत मॉडल परिणाम',
  m_weather: 'लाइव मौसम', d_weather: 'अवलोकन · अल्पकालिक · पूर्वानुमान · चेतावनी', m_radiation: 'रेडियोधर्मी अवपात', d_radiation: 'पर्यावरणीय विकिरण · फैलाव मॉडल',
  m_evacuation: 'निकासी मार्ग', d_evacuation: 'सड़क नेटवर्क मार्ग · घर के अंदर रहने का निर्णय', m_shelters: 'आश्रय', d_shelters: 'राष्ट्रीय नागरिक सुरक्षा आश्रय डेटाबेस · 3D',
  m_report: 'विश्लेषण रिपोर्ट', d_report: 'PDF · Word रिपोर्ट · प्रिंट', m_settings: 'सिस्टम सेटिंग्स', d_settings: 'स्क्रीन · भाषा · खाता · अन्य स्क्रीन',
  sub: 'परमाणु आपदा संचालन · प्रशिक्षण सिम्युलेशन', nowCta: 'अभी क्या करें', panel: 'नियंत्रण पैनल', panelClose: 'नियंत्रण पैनल बंद करें', panelOpen: 'नियंत्रण पैनल खोलें',
  railCollapse: 'साइडबार छोटा करें', railExpand: 'साइडबार बड़ा करें', menuOpen: 'मेनू खोलें', menuClose: 'मेनू बंद करें', menu: 'मेनू',
  language: 'भाषा', sidebar: 'साइडबार', sidebarNames: 'मेनू के नाम दिखाएँ', a11y: 'प्रदर्शन और सुलभता', safety: 'व्यक्तिगत सुरक्षा', other: 'अन्य स्क्रीन',
  account: 'खाता', role: 'भूमिका', signedIn: 'साइन इन', settingsClose: 'सेटिंग्स बंद करें',
  ln_now: 'मेरे स्थान पर अभी क्या करें', ln_alerts: 'आधिकारिक आपदा संदेश अलर्ट', ln_prepare: 'परिवार की आपात योजना', ln_training: 'चरणबद्ध निकासी अभ्यास', ln_explosion: 'विस्फोट दृश्य', ln_reports: 'रिपोर्ट स्वचालन',
  unit: 'इकाई', source: 'स्रोत', server: 'सर्वर', worker: 'संग्राहक', ok: 'ठीक', down: 'बंद', stopped: 'रुका',
  fine: 'NUKE AEGIS एक शिक्षा और प्रशिक्षण मंच है। वास्तविक आपात स्थिति में सरकार की आधिकारिक चेतावनियों और निर्देशों का पालन करें। खतरे के आँकड़े केवल स्वीकृत डेटा होने पर दिखते हैं, अन्यथा "डेटा नहीं" दिखता है।',
  modOnlyKo: 'हर मॉड्यूल के अंदर के पैनल कोरियाई में हैं।',
  k_observed: 'अवलोकित', k_forecast: 'पूर्वानुमान', k_model: 'मॉडल परिणाम (सिम्युलेशन)', k_visual: 'प्रशिक्षण दृश्य (गणना नहीं)', k_official: 'आधिकारिक', k_reference: 'संदर्भ डेटा', k_sample: 'नमूना (वास्तविक नहीं)',
  s_connected: 'जुड़ा', s_stale: 'देरी', s_error: 'त्रुटि', s_not_configured: 'API कुंजी नहीं', s_pending: 'लागू नहीं', s_manual: 'मैनुअल अपलोड', s_disabled: 'बंद',
  s_no_data: 'डेटा नहीं (जुड़ा नहीं)', s_offline: 'सर्वर उपलब्ध नहीं',
  l_events: 'आपदा घटनाएँ', l_wx_field: 'हवा ग्रिड (ECMWF/KMA)', l_wx_stations: 'मौसम केंद्र', l_scn_visual: 'विस्फोट के दृश्य प्रभाव', l_scn_blast: 'विस्फोट दाब (स्वीकृत मॉडल)',
  l_scn_thermal: 'तापीय विकिरण (स्वीकृत मॉडल)', l_scn_fallout: 'रेडियोधर्मी अवपात (स्वीकृत मॉडल)', l_scn_other: 'प्रारंभिक विकिरण, सुरक्षा आदि (मॉडल)', l_rad_stations: 'विकिरण निगरानी केंद्र',
  l_rad_dispersion: 'फैलाव मॉडल परिणाम', l_evac_routes: 'निकासी मार्ग', l_evac_overlays: 'सड़क बंदी · खतरा क्षेत्र', l_shelters: 'आश्रय',
};
export const risk = ['', 'सामान्य', 'निगरानी', 'सावधान', 'चेतावनी', 'गंभीर'];
export const locale = 'hi-IN';
