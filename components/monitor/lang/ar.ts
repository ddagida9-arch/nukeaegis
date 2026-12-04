import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS غرفة العمليات الموحدة', brandSub: 'رصد كوري بالذكاء الاصطناعي للدفاع والكوارث النووية والسلامة', modeFull: 'مباشر · خادم كامل', modeLite: 'مباشر · الوضع الخفيف', live: 'LIVE', offline: 'انقطع الاتصال',
  utc: 'UTC', kst: 'KST', lastUpdate: 'آخر تحديث', display: 'الشاشة', desktop: 'سطح المكتب', wall: 'جدار 4K', sim: 'محاكي الكوارث النووية', earth: 'استكشاف الأرض', login: 'تسجيل الدخول', logout: 'تسجيل الخروج', admin: 'المسؤول',
  search: 'بحث', searchPh: 'دولة · مدينة · عنوان · ملجأ · إحداثيات', countries: 'الدول', cities: 'المدن', capital: 'العاصمة', noResults: 'لا توجد نتائج', layers: 'طبقات البيانات',
  lyEvents: 'أحداث الكوارث', lyBorders: 'الحدود', lyCapitals: 'العواصم والمدن الكبرى', lyWind: 'تدفق الرياح (نموذج)', lyTemp: 'شبكة الحرارة (نموذج)', lyShelters: 'ملاجئ الدفاع المدني', lyWatch: 'مناطق المتابعة',
  basemap: 'الخريطة', bmSat: 'قمر صناعي', bmHybrid: 'قمر صناعي + أسماء', bmRoad: 'عادية', bmNight: 'ليلية', bmDate: 'صور حسب التاريخ', date: 'التاريخ (UTC)', terrain3d: 'مبانٍ ثلاثية الأبعاد',
  filters: 'تصفية الأحداث', hazard: 'نوع الخطر', minRisk: 'أدنى مستوى', window: 'الفترة', h24: '24 ساعة', h72: '72 ساعة', d7: '7 أيام', d30: '30 يومًا',
  tools: 'أدوات', measureDist: 'قياس المسافة', measureArea: 'قياس المساحة', clear: 'مسح',
  earthquake: 'زلزال', tropical_cyclone: 'إعصار مداري', flood: 'فيضان', volcano: 'بركان', drought: 'جفاف', wildfire: 'حريق غابات', tsunami: 'تسونامي', other: 'أخرى',
  riskIndex: 'مؤشر المخاطر العالمي', riskNote: 'مستوى تحليل داخلي للمنصة — ليس مستوى إنذار حكوميًا رسميًا', topEvents: 'أهم الأحداث', aiTitle: 'تحليل الوضع بالذكاء الاصطناعي', aiNone: 'لا يوجد تقرير بعد.',
  aiGenerate: 'إنشاء تقرير', aiNeedLogin: 'يمكن للمشغلين إنشاء التقرير بعد تسجيل الدخول.', aiNote: 'تحليل الذكاء الاصطناعي لا يحل محل الإنذارات والبيانات الحكومية الرسمية.', aiSources: 'الأحداث المستند إليها',
  anomalies: 'زيادة غير عادية', noAnomaly: 'لا توجد زيادة غير عادية', nuclear: 'معلومات نووية وإشعاعية رسمية', radNotConnected: 'شبكة الرصد الإشعاعي الرسمية غير متصلة', korea: 'جمهورية كوريا',
  koreaEvents: 'أحداث حول شبه الجزيرة (7 أيام)', koreaWeather: 'طقس سيول (نموذج)', watch: 'مناطق المتابعة', watchAdd: 'إضافة مركز العرض الحالي', watchNeedLogin: 'سجّل الدخول لحفظ مناطق المتابعة.',
  timeline: 'الخط الزمني للأحداث', replay: 'إعادة التشغيل', stop: 'إيقاف', byCountry: 'الأحداث حسب الدولة', trend: 'اتجاه المخاطر', sources: 'مصادر البيانات',
  occurred: 'وقت الحدوث', published: 'وقت النشر', collected: 'وقت الجمع', updated: 'تحديث المصدر', source: 'المصدر', reliability: 'الموثوقية', verification: 'التحقق',
  verified: 'تم التحقق', unverified: 'غير متحقق', in_review: 'قيد المراجعة', valueType: 'نوع القيمة', measured: 'مقاسة', estimated: 'تقديرية', simulated: 'محاكاة',
  accuracy: 'دقة الموقع', severity: 'الشدة', basis: 'أساس المستوى', original: 'فتح المصدر', depth: 'العمق', duplicates: 'الحدث نفسه (تحقق متقاطع)', close: 'إغلاق',
  weather: 'الطقس', temp: 'الحرارة', humidity: 'الرطوبة', precip: 'الهطول', pressure: 'الضغط', cloud: 'الغيوم', wind: 'الرياح', air: 'جودة الهواء', forecast24: 'توقعات 24 ساعة',
  shelters: 'ملاجئ قريبة', shelterNone: 'لا يوجد ملجأ مسجل ضمن 2 كم.', directions: 'الاتجاهات', capacity: 'السعة', underground: 'تحت الأرض', aboveground: 'فوق الأرض', unknown: 'غير معروف',
  distance: 'المسافة', people: 'شخص', region: 'المنطقة', area: 'المساحة', countryEvents: 'أحداث حديثة', noEvents: 'لا أحداث في هذه الفترة', loading: 'جارٍ التحميل…', errorPrefix: 'خطأ',
  liteNote: 'الوضع الخفيف: يتم الاستعلام مباشرة من USGS وGDACS وOpen-Meteo. تتطلب الملاجئ والإدارة والذكاء الاصطناعي والسجل الخادم الكامل.', email: 'البريد الإلكتروني', password: 'كلمة المرور', coords: 'الموقع', alt: 'الارتفاع', cam: 'الكاميرا',
};

export const shell: Shell = {
  m_situation: 'الكرة الأرضية ثلاثية الأبعاد', d_situation: 'الكوارث في العالم · تحليل بالذكاء الاصطناعي', m_scenario: 'محاكاة انفجار نووي', d_scenario: 'سيناريوهات تدريبية · نتائج نماذج معتمدة',
  m_weather: 'الطقس المباشر', d_weather: 'رصد · تنبؤ قصير · توقعات · إنذارات', m_radiation: 'الغبار الإشعاعي', d_radiation: 'رصد الإشعاع البيئي · نماذج الانتشار',
  m_evacuation: 'طرق الإخلاء', d_evacuation: 'حساب المسار على شبكة الطرق · قرار البقاء في الداخل', m_shelters: 'الملاجئ', d_shelters: 'قاعدة بيانات ملاجئ الدفاع المدني · 3D',
  m_report: 'تقارير التحليل', d_report: 'تقارير PDF · Word · طباعة', m_settings: 'إعدادات النظام', d_settings: 'الشاشة · اللغة · الحساب · شاشات أخرى',
  sub: 'عمليات الكوارث النووية · محاكاة تدريبية', nowCta: 'ماذا أفعل الآن', panel: 'لوحة التحكم', panelClose: 'إغلاق لوحة التحكم', panelOpen: 'فتح لوحة التحكم',
  railCollapse: 'طي الشريط الجانبي', railExpand: 'توسيع الشريط الجانبي', menuOpen: 'فتح القائمة', menuClose: 'إغلاق القائمة', menu: 'القائمة',
  language: 'اللغة', sidebar: 'الشريط الجانبي', sidebarNames: 'إظهار أسماء القائمة', a11y: 'العرض وإمكانية الوصول', safety: 'السلامة الشخصية', other: 'شاشات أخرى',
  account: 'الحساب', role: 'الدور', signedIn: 'تم تسجيل الدخول', settingsClose: 'إغلاق الإعدادات',
  ln_now: 'ماذا أفعل في مكاني الآن', ln_alerts: 'تنبيهات الرسائل الرسمية للكوارث', ln_prepare: 'خطة الطوارئ العائلية', ln_training: 'تمرين إخلاء خطوة بخطوة', ln_explosion: 'تصور الانفجار', ln_reports: 'أتمتة التقارير',
  unit: 'الوحدة', source: 'المصدر', server: 'الخادم', worker: 'جامع البيانات', ok: 'يعمل', down: 'منقطع', stopped: 'متوقف',
  fine: 'NUKE AEGIS منصة للتعليم والتدريب. في حالة طوارئ حقيقية اتبع الإنذارات والتعليمات الحكومية الرسمية. تظهر أرقام الخطر فقط عند وجود بيانات معتمدة، وإلا يظهر «لا توجد بيانات».',
  modOnlyKo: 'اللوحات داخل كل وحدة باللغة الكورية.',
  k_observed: 'رصد', k_forecast: 'توقع', k_model: 'نتيجة نموذج (محاكاة)', k_visual: 'تصور تدريبي (ليس حسابًا)', k_official: 'رسمي', k_reference: 'بيانات مرجعية', k_sample: 'عينة (ليست حقيقية)',
  s_connected: 'متصل', s_stale: 'تأخر التحديث', s_error: 'خطأ', s_not_configured: 'مفتاح API غير مضبوط', s_pending: 'غير منفذ', s_manual: 'رفع يدوي', s_disabled: 'معطل',
  s_no_data: 'لا بيانات (غير متصل)', s_offline: 'تعذر الوصول إلى الخادم',
  l_events: 'أحداث الكوارث', l_wx_field: 'شبكة الرياح (ECMWF/KMA)', l_wx_stations: 'محطات الطقس', l_scn_visual: 'تأثيرات بصرية للانفجار', l_scn_blast: 'ضغط الانفجار (نموذج معتمد)',
  l_scn_thermal: 'الإشعاع الحراري (نموذج معتمد)', l_scn_fallout: 'الغبار الإشعاعي (نموذج معتمد)', l_scn_other: 'الإشعاع الأولي والحماية وغيرها (نماذج)', l_rad_stations: 'محطات رصد الإشعاع',
  l_rad_dispersion: 'نتائج نماذج الانتشار', l_evac_routes: 'طرق الإخلاء', l_evac_overlays: 'إغلاق الطرق · مناطق الخطر', l_shelters: 'الملاجئ',
};
export const risk = ['', 'طبيعي', 'متابعة', 'تنبيه', 'إنذار', 'خطير'];
export const locale = 'ar';
