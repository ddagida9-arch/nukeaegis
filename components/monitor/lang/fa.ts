import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS اتاق وضعیت یکپارچه', brandSub: 'پایش هوش مصنوعی کره: دفاع، فاجعه هسته‌ای، ایمنی', modeFull: 'زنده · سرور کامل', modeLite: 'زنده · حالت سبک', live: 'LIVE', offline: 'قطع اتصال',
  utc: 'UTC', kst: 'KST', lastUpdate: 'آخرین به‌روزرسانی', display: 'نمایش', desktop: 'رایانه', wall: 'دیوار 4K', sim: 'شبیه‌ساز فاجعه هسته‌ای', earth: 'کاوش زمین', login: 'ورود', logout: 'خروج', admin: 'مدیر',
  search: 'جستجو', searchPh: 'کشور · شهر · نشانی · پناهگاه · مختصات', countries: 'کشورها', cities: 'شهرها', capital: 'پایتخت', noResults: 'نتیجه‌ای نیست', layers: 'لایه‌های داده',
  lyEvents: 'رویدادهای فاجعه', lyBorders: 'مرزها', lyCapitals: 'پایتخت‌ها و شهرهای بزرگ', lyWind: 'جریان باد (مدل)', lyTemp: 'شبکه دما (مدل)', lyShelters: 'پناهگاه‌های پدافند غیرعامل', lyWatch: 'مناطق پایش',
  basemap: 'نقشه', bmSat: 'ماهواره', bmHybrid: 'ماهواره + نام‌ها', bmRoad: 'معمولی', bmNight: 'شب', bmDate: 'تصاویر بر اساس تاریخ', date: 'تاریخ (UTC)', terrain3d: 'ساختمان‌های سه‌بعدی',
  filters: 'فیلتر رویدادها', hazard: 'نوع خطر', minRisk: 'کمترین سطح', window: 'بازه زمانی', h24: '۲۴ ساعت', h72: '۷۲ ساعت', d7: '۷ روز', d30: '۳۰ روز',
  tools: 'ابزارها', measureDist: 'اندازه‌گیری فاصله', measureArea: 'اندازه‌گیری مساحت', clear: 'پاک کردن',
  earthquake: 'زلزله', tropical_cyclone: 'توفان استوایی', flood: 'سیل', volcano: 'آتشفشان', drought: 'خشکسالی', wildfire: 'آتش‌سوزی جنگل', tsunami: 'سونامی', other: 'سایر',
  riskIndex: 'شاخص جهانی خطر', riskNote: 'سطح تحلیل داخلی سکو — سطح هشدار رسمی دولت نیست', topEvents: 'رویدادهای مهم', aiTitle: 'تحلیل وضعیت با هوش مصنوعی', aiNone: 'هنوز گزارشی ساخته نشده است.',
  aiGenerate: 'ساخت گزارش', aiNeedLogin: 'اپراتورها پس از ورود می‌توانند گزارش بسازند.', aiNote: 'تحلیل هوش مصنوعی جایگزین هشدارها و اطلاعیه‌های رسمی نیست.', aiSources: 'رویدادهای مبنا',
  anomalies: 'افزایش غیرعادی', noAnomaly: 'افزایش غیرعادی نیست', nuclear: 'هسته‌ای · پرتوی (رسمی)', radNotConnected: 'شبکه رسمی پایش پرتو متصل نیست', korea: 'جمهوری کره',
  koreaEvents: 'رویدادهای اطراف شبه‌جزیره (۷ روز)', koreaWeather: 'آب‌وهوای سئول (مدل)', watch: 'مناطق پایش', watchAdd: 'افزودن مرکز نمای فعلی', watchNeedLogin: 'برای ذخیره مناطق وارد شوید.',
  timeline: 'خط زمانی رویدادها', replay: 'پخش دوباره', stop: 'توقف', byCountry: 'رویدادها بر اساس کشور', trend: 'روند خطر', sources: 'منابع داده',
  occurred: 'زمان وقوع', published: 'زمان انتشار', collected: 'زمان گردآوری', updated: 'به‌روزرسانی منبع', source: 'منبع', reliability: 'اعتبار', verification: 'راستی‌آزمایی',
  verified: 'تأییدشده', unverified: 'تأییدنشده', in_review: 'در حال بررسی', valueType: 'نوع مقدار', measured: 'اندازه‌گیری‌شده', estimated: 'برآوردی', simulated: 'شبیه‌سازی',
  accuracy: 'دقت مکان', severity: 'شدت', basis: 'مبنای سطح', original: 'دیدن منبع', depth: 'عمق', duplicates: 'همان رویداد (تطبیق‌شده)', close: 'بستن',
  weather: 'آب‌وهوا', temp: 'دما', humidity: 'رطوبت', precip: 'بارش', pressure: 'فشار', cloud: 'ابر', wind: 'باد', air: 'کیفیت هوا', forecast24: 'پیش‌بینی ۲۴ ساعته',
  shelters: 'پناهگاه‌های نزدیک', shelterNone: 'در شعاع ۲ کیلومتر پناهگاه ثبت‌شده‌ای نیست.', directions: 'مسیر', capacity: 'ظرفیت', underground: 'زیرزمینی', aboveground: 'روی زمین', unknown: 'نامعلوم',
  distance: 'فاصله', people: 'نفر', region: 'منطقه', area: 'مساحت', countryEvents: 'رویدادهای اخیر', noEvents: 'در این بازه رویدادی نیست', loading: 'در حال بارگذاری…', errorPrefix: 'خطا',
  liteNote: 'حالت سبک: USGS، GDACS و Open-Meteo مستقیم پرسیده می‌شوند. پناهگاه‌ها، مدیریت، هوش مصنوعی و تاریخچه به سرور کامل نیاز دارند.', email: 'ایمیل', password: 'گذرواژه', coords: 'موقعیت', alt: 'ارتفاع', cam: 'دوربین',
};

export const shell: Shell = {
  m_situation: 'کره زمین سه‌بعدی', d_situation: 'وضعیت جهانی فاجعه · تحلیل هوش مصنوعی', m_scenario: 'شبیه‌سازی انفجار هسته‌ای', d_scenario: 'سناریوهای آموزشی · نتایج مدل تأییدشده',
  m_weather: 'آب‌وهوای زنده', d_weather: 'دیدبانی · پیش‌بینی کوتاه · پیش‌بینی · هشدار', m_radiation: 'ریزش پرتوزا', d_radiation: 'پایش پرتو محیطی · مدل‌های پراکنش',
  m_evacuation: 'مسیرهای تخلیه', d_evacuation: 'محاسبه مسیر روی شبکه راه · ماندن در ساختمان', m_shelters: 'پناهگاه‌ها', d_shelters: 'پایگاه داده پناهگاه‌های پدافند غیرعامل · سه‌بعدی',
  m_report: 'گزارش‌های تحلیلی', d_report: 'گزارش PDF · Word · چاپ', m_settings: 'تنظیمات سامانه', d_settings: 'نمایش · زبان · حساب · صفحه‌های دیگر',
  sub: 'مدیریت فاجعه هسته‌ای · شبیه‌سازی آموزشی', nowCta: 'الان چه کنم', panel: 'پنل کنترل', panelClose: 'بستن پنل کنترل', panelOpen: 'باز کردن پنل کنترل',
  railCollapse: 'جمع کردن نوار کناری', railExpand: 'باز کردن نوار کناری', menuOpen: 'باز کردن منو', menuClose: 'بستن منو', menu: 'منو',
  language: 'زبان', sidebar: 'نوار کناری', sidebarNames: 'نمایش نام منوها', a11y: 'نمایش و دسترس‌پذیری', safety: 'ایمنی شخصی', other: 'صفحه‌های دیگر',
  account: 'حساب', role: 'نقش', signedIn: 'وارد شده', settingsClose: 'بستن تنظیمات',
  ln_now: 'الان در جای خودم چه کنم', ln_alerts: 'هشدار پیامک رسمی فاجعه', ln_prepare: 'برنامه اضطراری خانواده', ln_training: 'تمرین گام‌به‌گام تخلیه', ln_explosion: 'نمایش انفجار', ln_reports: 'خودکارسازی گزارش',
  unit: 'یکا', source: 'منبع', server: 'سرور', worker: 'گردآورنده', ok: 'عادی', down: 'قطع', stopped: 'متوقف',
  fine: 'NUKE AEGIS سکوی آموزشی است. در شرایط اضطراری واقعی از هشدارها و دستورهای رسمی پیروی کنید. اعداد خطر تنها با داده تأییدشده نمایش داده می‌شوند و در غیر این صورت «داده‌ای نیست» نشان داده می‌شود.',
  modOnlyKo: 'پنل‌های داخل هر بخش به زبان کره‌ای هستند.',
  k_observed: 'دیدبانی', k_forecast: 'پیش‌بینی', k_model: 'نتیجه مدل (شبیه‌سازی)', k_visual: 'نمایش آموزشی (محاسبه نیست)', k_official: 'رسمی', k_reference: 'داده مرجع', k_sample: 'نمونه (واقعی نیست)',
  s_connected: 'متصل', s_stale: 'تأخیر', s_error: 'خطا', s_not_configured: 'کلید API تنظیم نشده', s_pending: 'پیاده‌سازی نشده', s_manual: 'بارگذاری دستی', s_disabled: 'غیرفعال',
  s_no_data: 'داده‌ای نیست (متصل نیست)', s_offline: 'سرور در دسترس نیست',
  l_events: 'رویدادهای فاجعه', l_wx_field: 'شبکه باد (ECMWF/KMA)', l_wx_stations: 'ایستگاه‌های هواشناسی', l_scn_visual: 'جلوه‌های تصویری انفجار', l_scn_blast: 'فشار انفجار (مدل تأییدشده)',
  l_scn_thermal: 'تابش گرمایی (مدل تأییدشده)', l_scn_fallout: 'ریزش پرتوزا (مدل تأییدشده)', l_scn_other: 'پرتو اولیه، حفاظت و… (مدل‌ها)', l_rad_stations: 'ایستگاه‌های پایش پرتو',
  l_rad_dispersion: 'نتایج مدل پراکنش', l_evac_routes: 'مسیرهای تخلیه', l_evac_overlays: 'راه‌های بسته · مناطق خطر', l_shelters: 'پناهگاه‌ها',
};
export const risk = ['', 'عادی', 'پایش', 'احتیاط', 'هشدار', 'وخیم'];
export const locale = 'fa-IR';
