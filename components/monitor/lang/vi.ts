import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS — Phòng tình huống tổng hợp', brandSub: 'Giám sát AI của Hàn Quốc: quốc phòng, thảm họa hạt nhân, an toàn', modeFull: 'Trực tiếp · máy chủ đầy đủ', modeLite: 'Trực tiếp · chế độ nhẹ', live: 'LIVE', offline: 'Mất kết nối',
  utc: 'UTC', kst: 'KST', lastUpdate: 'Cập nhật', display: 'Màn hình', desktop: 'Máy tính', wall: 'Tường 4K', sim: 'Mô phỏng thảm họa hạt nhân', earth: 'Khám phá Trái Đất', login: 'Đăng nhập', logout: 'Đăng xuất', admin: 'Quản trị',
  search: 'Tìm kiếm', searchPh: 'Quốc gia · thành phố · địa chỉ · nơi trú ẩn · tọa độ', countries: 'Quốc gia', cities: 'Thành phố', capital: 'Thủ đô', noResults: 'Không có kết quả', layers: 'Lớp dữ liệu',
  lyEvents: 'Sự kiện thảm họa', lyBorders: 'Biên giới', lyCapitals: 'Thủ đô và thành phố lớn', lyWind: 'Dòng gió (mô hình)', lyTemp: 'Lưới nhiệt độ (mô hình)', lyShelters: 'Nơi trú ẩn phòng vệ dân sự', lyWatch: 'Khu vực theo dõi',
  basemap: 'Bản đồ', bmSat: 'Vệ tinh', bmHybrid: 'Vệ tinh + tên', bmRoad: 'Thường', bmNight: 'Ban đêm', bmDate: 'Ảnh theo ngày', date: 'Ngày (UTC)', terrain3d: 'Tòa nhà 3D',
  filters: 'Lọc sự kiện', hazard: 'Loại thảm họa', minRisk: 'Cấp tối thiểu', window: 'Khoảng thời gian', h24: '24 giờ', h72: '72 giờ', d7: '7 ngày', d30: '30 ngày',
  tools: 'Công cụ', measureDist: 'Đo khoảng cách', measureArea: 'Đo diện tích', clear: 'Xóa',
  earthquake: 'Động đất', tropical_cyclone: 'Bão nhiệt đới', flood: 'Lũ lụt', volcano: 'Núi lửa', drought: 'Hạn hán', wildfire: 'Cháy rừng', tsunami: 'Sóng thần', other: 'Khác',
  riskIndex: 'Chỉ số rủi ro toàn cầu', riskNote: 'Cấp phân tích nội bộ — không phải cấp cảnh báo chính thức của chính phủ', topEvents: 'Sự kiện chính', aiTitle: 'Phân tích tình hình bằng AI', aiNone: 'Chưa có báo cáo AI.',
  aiGenerate: 'Tạo báo cáo AI', aiNeedLogin: 'Người vận hành có thể tạo sau khi đăng nhập.', aiNote: 'Phân tích AI không thay thế cảnh báo và thông báo chính thức.', aiSources: 'Sự kiện căn cứ',
  anomalies: 'Gia tăng bất thường', noAnomaly: 'Không có gia tăng bất thường', nuclear: 'Hạt nhân · phóng xạ (chính thức)', radNotConnected: 'Chưa kết nối mạng quan trắc phóng xạ chính thức', korea: 'Đại Hàn Dân Quốc',
  koreaEvents: 'Sự kiện quanh bán đảo (7 ngày)', koreaWeather: 'Thời tiết Seoul (mô hình)', watch: 'Khu vực theo dõi', watchAdd: 'Thêm tâm màn hình hiện tại', watchNeedLogin: 'Đăng nhập để lưu khu vực.',
  timeline: 'Dòng thời gian', replay: 'Phát lại', stop: 'Dừng', byCountry: 'Sự kiện theo quốc gia', trend: 'Xu hướng rủi ro', sources: 'Nguồn dữ liệu',
  occurred: 'Thời điểm xảy ra', published: 'Thời điểm công bố', collected: 'Thời điểm thu thập', updated: 'Nguồn cập nhật', source: 'Nguồn', reliability: 'Độ tin cậy', verification: 'Xác minh',
  verified: 'Đã xác minh', unverified: 'Chưa xác minh', in_review: 'Đang xác minh', valueType: 'Loại giá trị', measured: 'Đo thực tế', estimated: 'Ước tính', simulated: 'Mô phỏng',
  accuracy: 'Độ chính xác vị trí', severity: 'Cường độ', basis: 'Căn cứ xếp cấp', original: 'Xem nguồn', depth: 'Độ sâu', duplicates: 'Cùng sự kiện (đối chiếu)', close: 'Đóng',
  weather: 'Thời tiết', temp: 'Nhiệt độ', humidity: 'Độ ẩm', precip: 'Lượng mưa', pressure: 'Áp suất', cloud: 'Mây', wind: 'Gió', air: 'Chất lượng không khí', forecast24: 'Dự báo 24 giờ',
  shelters: 'Nơi trú ẩn gần đây', shelterNone: 'Không có nơi trú ẩn nào đã đăng ký trong bán kính 2 km.', directions: 'Chỉ đường', capacity: 'Sức chứa', underground: 'Dưới mặt đất', aboveground: 'Trên mặt đất', unknown: 'Không rõ',
  distance: 'Khoảng cách', people: 'người', region: 'Khu vực', area: 'Diện tích', countryEvents: 'Sự kiện gần đây', noEvents: 'Không có sự kiện trong khoảng này', loading: 'Đang tải…', errorPrefix: 'Lỗi',
  liteNote: 'Chế độ nhẹ: truy vấn trực tiếp USGS, GDACS và Open-Meteo. Nơi trú ẩn, quản trị, AI và lịch sử cần máy chủ đầy đủ.', email: 'Email', password: 'Mật khẩu', coords: 'Vị trí', alt: 'Độ cao', cam: 'Camera',
};

export const shell: Shell = {
  m_situation: 'Quả địa cầu 3D', d_situation: 'Tình hình thảm họa toàn cầu · phân tích AI', m_scenario: 'Mô phỏng vụ nổ hạt nhân', d_scenario: 'Kịch bản giáo dục · kết quả mô hình đã duyệt',
  m_weather: 'Thời tiết trực tiếp', d_weather: 'Quan trắc · dự báo cực ngắn · dự báo · cảnh báo', m_radiation: 'Bụi phóng xạ', d_radiation: 'Quan trắc phóng xạ môi trường · mô hình khuếch tán',
  m_evacuation: 'Đường sơ tán', d_evacuation: 'Tính đường trên mạng lưới đường · trú ẩn trong nhà', m_shelters: 'Nơi trú ẩn', d_shelters: 'CSDL nơi trú ẩn phòng vệ dân sự · 3D',
  m_report: 'Báo cáo phân tích', d_report: 'Báo cáo PDF · Word · in', m_settings: 'Cài đặt hệ thống', d_settings: 'Màn hình · ngôn ngữ · tài khoản · màn hình khác',
  sub: 'Điều hành thảm họa hạt nhân · mô phỏng huấn luyện', nowCta: 'Bây giờ cần làm gì', panel: 'Bảng điều khiển', panelClose: 'Đóng bảng điều khiển', panelOpen: 'Mở bảng điều khiển',
  railCollapse: 'Thu gọn thanh bên', railExpand: 'Mở rộng thanh bên', menuOpen: 'Mở menu', menuClose: 'Đóng menu', menu: 'Menu',
  language: 'Ngôn ngữ', sidebar: 'Thanh bên', sidebarNames: 'Hiện tên menu', a11y: 'Hiển thị và trợ năng', safety: 'An toàn cá nhân', other: 'Màn hình khác',
  account: 'Tài khoản', role: 'Vai trò', signedIn: 'Đã đăng nhập', settingsClose: 'Đóng cài đặt',
  ln_now: 'Cần làm gì tại vị trí của tôi', ln_alerts: 'Cảnh báo tin nhắn thảm họa chính thức', ln_prepare: 'Kế hoạch khẩn cấp gia đình', ln_training: 'Diễn tập sơ tán từng bước', ln_explosion: 'Mô phỏng hình ảnh vụ nổ', ln_reports: 'Tự động hóa báo cáo',
  unit: 'Đơn vị', source: 'Nguồn', server: 'Máy chủ', worker: 'Bộ thu thập', ok: 'bình thường', down: 'mất kết nối', stopped: 'đã dừng',
  fine: 'NUKE AEGIS là nền tảng giáo dục và huấn luyện. Trong tình huống khẩn cấp thật, hãy làm theo cảnh báo và hướng dẫn chính thức. Số liệu nguy hiểm chỉ hiện khi có dữ liệu đã duyệt, nếu không sẽ hiện “không có dữ liệu”.',
  modOnlyKo: 'Các bảng bên trong mỗi mô-đun bằng tiếng Hàn.',
  k_observed: 'Quan trắc', k_forecast: 'Dự báo', k_model: 'Kết quả mô hình (mô phỏng)', k_visual: 'Hình ảnh giáo dục (không phải tính toán)', k_official: 'Chính thức', k_reference: 'Dữ liệu tham chiếu', k_sample: 'Mẫu (không có thật)',
  s_connected: 'Đã kết nối', s_stale: 'Chậm cập nhật', s_error: 'Lỗi', s_not_configured: 'Chưa có khóa API', s_pending: 'Chưa triển khai', s_manual: 'Tải lên thủ công', s_disabled: 'Đã tắt',
  s_no_data: 'Không có dữ liệu (chưa kết nối)', s_offline: 'Không kết nối được máy chủ',
  l_events: 'Sự kiện thảm họa', l_wx_field: 'Lưới gió (ECMWF/KMA)', l_wx_stations: 'Trạm khí tượng', l_scn_visual: 'Hiệu ứng hình ảnh vụ nổ', l_scn_blast: 'Áp suất sóng nổ (mô hình đã duyệt)',
  l_scn_thermal: 'Bức xạ nhiệt (mô hình đã duyệt)', l_scn_fallout: 'Bụi phóng xạ (mô hình đã duyệt)', l_scn_other: 'Bức xạ ban đầu, bảo vệ… (mô hình)', l_rad_stations: 'Trạm quan trắc phóng xạ',
  l_rad_dispersion: 'Kết quả mô hình khuếch tán', l_evac_routes: 'Đường sơ tán', l_evac_overlays: 'Đường bị chặn · vùng nguy hiểm', l_shelters: 'Nơi trú ẩn',
};
export const risk = ['', 'Bình thường', 'Theo dõi', 'Chú ý', 'Cảnh giác', 'Nghiêm trọng'];
export const locale = 'vi-VN';
