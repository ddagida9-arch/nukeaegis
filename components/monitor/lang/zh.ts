import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS 综合态势室', brandSub: '韩国 AI 全球国防·核灾害·灾害安全综合监测', modeFull: '实时 · 完整后端', modeLite: '实时 · 轻量模式', live: 'LIVE', offline: '连接中断',
  utc: 'UTC', kst: 'KST', lastUpdate: '最近更新', display: '显示', desktop: '桌面', wall: '4K 大屏', sim: '核灾害模拟器', earth: '地球探索', login: '登录', logout: '退出', admin: '管理员',
  search: '综合搜索', searchPh: '国家·城市·地址·避难所·坐标', countries: '国家', cities: '城市', capital: '首都', noResults: '没有搜索结果', layers: '数据图层',
  lyEvents: '灾害事件', lyBorders: '国界', lyCapitals: '首都·主要城市', lyWind: '风场 (模型)', lyTemp: '气温网格 (模型)', lyShelters: '民防避难所', lyWatch: '关注区域',
  basemap: '地图', bmSat: '卫星', bmHybrid: '卫星+地名', bmRoad: '普通', bmNight: '夜间', bmDate: '按日期卫星图', date: '日期 (UTC)', terrain3d: '3D 建筑',
  filters: '事件筛选', hazard: '灾害类型', minRisk: '最低分析等级', window: '查询期间', h24: '24小时', h72: '72小时', d7: '7天', d30: '30天',
  tools: '工具', measureDist: '测距离', measureArea: '测面积', clear: '清除',
  earthquake: '地震', tropical_cyclone: '台风·热带气旋', flood: '洪水', volcano: '火山', drought: '干旱', wildfire: '山火', tsunami: '海啸', other: '其他',
  riskIndex: '全球风险指标', riskNote: '平台内部分析等级 — 并非政府官方危机预警', topEvents: '主要事件', aiTitle: 'AI 态势分析', aiNone: '尚未生成 AI 态势报告。',
  aiGenerate: '生成 AI 报告', aiNeedLogin: '运营人员登录后可生成。', aiNote: 'AI 分析不能替代政府官方灾害预警和发布。', aiSources: '依据事件',
  anomalies: '异常增加检测', noAnomaly: '无异常增加', nuclear: '核·辐射官方信息', radNotConnected: '未连接官方环境辐射监测网', korea: '大韩民国态势',
  koreaEvents: '朝鲜半岛周边事件 (7天)', koreaWeather: '首尔天气 (模型)', watch: '关注区域', watchAdd: '添加当前画面中心', watchNeedLogin: '登录后可保存关注区域。',
  timeline: '事件时间线', replay: '回放', stop: '停止', byCountry: '各国事件', trend: '风险变化', sources: '数据源',
  occurred: '发生时间', published: '发布时间', collected: '采集时间', updated: '源更新', source: '来源', reliability: '可信度', verification: '核实状态',
  verified: '已核实', unverified: '未核实', in_review: '核实中', valueType: '数值类型', measured: '实测值', estimated: '估计值', simulated: '模拟值',
  accuracy: '位置精度', severity: '规模·强度', basis: '等级依据', original: '查看原文', depth: '深度', duplicates: '同一事件 (交叉核实)', close: '关闭',
  weather: '天气', temp: '气温', humidity: '湿度', precip: '降水', pressure: '气压', cloud: '云量', wind: '风', air: '空气质量', forecast24: '24小时预报',
  shelters: '附近避难所', shelterNone: '半径 2 公里内没有登记的避难所。', directions: '路线', capacity: '容量', underground: '地下', aboveground: '地上', unknown: '不详',
  distance: '距离', people: '人', region: '地区', area: '面积', countryEvents: '最近事件', noEvents: '查询期间没有事件', loading: '加载中…', errorPrefix: '错误',
  liteNote: '轻量模式：直接查询 USGS·GDACS·Open-Meteo。避难所、管理、AI、历史分析需要部署完整后端。', email: '电子邮件', password: '密码', coords: '位置', alt: '高度', cam: '相机',
};

export const shell: Shell = {
  m_situation: '3D 地球', d_situation: '全球灾害态势 · AI 态势分析', m_scenario: '核爆模拟', d_scenario: '教育用情景 · 已审核模型结果',
  m_weather: '实时天气', d_weather: '观测 · 短时 · 预报 · 预警', m_radiation: '放射性沉降', d_radiation: '环境辐射观测 · 大气扩散模型',
  m_evacuation: '疏散路线', d_evacuation: '路网路线计算 · 室内避难判断', m_shelters: '避难所', d_shelters: '全国民防避难所数据库 · 3D',
  m_report: '分析报告', d_report: 'PDF · Word 报告 · 打印', m_settings: '系统设置', d_settings: '显示 · 语言 · 账户 · 其他页面',
  sub: '核灾害综合管控 · 教育训练用模拟', nowCta: '现在该做什么', panel: '控制面板', panelClose: '关闭控制面板', panelOpen: '打开控制面板',
  railCollapse: '收起侧栏', railExpand: '展开侧栏', menuOpen: '打开菜单', menuClose: '关闭菜单', menu: '菜单',
  language: '语言', sidebar: '侧栏', sidebarNames: '显示菜单名称', a11y: '显示设置 · 无障碍', safety: '生活安全', other: '其他页面',
  account: '账户', role: '权限', signedIn: '已登录', settingsClose: '关闭设置',
  ln_now: '在我的位置现在该做什么', ln_alerts: '官方灾害短信提醒', ln_prepare: '家庭应急计划', ln_training: '分步疏散演练', ln_explosion: '爆炸可视化', ln_reports: '报告自动化',
  unit: '单位', source: '来源', server: '服务器', worker: '采集程序', ok: '正常', down: '中断', stopped: '停止',
  fine: 'NUKE AEGIS 是教育训练平台。真实紧急情况下请遵循政府和地方的官方灾害短信与指示。只有存在已审核数据时才显示危险数值，否则显示“无数据”。',
  modOnlyKo: '各模块内部的面板为韩语。',
  k_observed: '观测值', k_forecast: '预报值', k_model: '模型结果 (模拟)', k_visual: '教育可视化 (非计算)', k_official: '官方发布', k_reference: '参考资料', k_sample: '样本 (非真实)',
  s_connected: '已连接', s_stale: '更新延迟', s_error: '错误', s_not_configured: '未设置 API 密钥', s_pending: '未实现', s_manual: '手动登记', s_disabled: '已停用',
  s_no_data: '无数据 (未连接)', s_offline: '服务器连接中断',
  l_events: '灾害事件', l_wx_field: '风向·风速网格 (ECMWF/KMA)', l_wx_stations: '气象观测站', l_scn_visual: '核爆可视化效果', l_scn_blast: '冲击波超压 (已审核模型)',
  l_scn_thermal: '热辐射 (已审核模型)', l_scn_fallout: '放射性沉降 (已审核模型)', l_scn_other: '早期核辐射·防护等其他模型', l_rad_stations: '环境辐射观测站',
  l_rad_dispersion: '大气扩散模型结果', l_evac_routes: '疏散路线', l_evac_overlays: '道路管制·危险区域', l_shelters: '避难所',
};
export const risk = ['', '正常', '关注', '注意', '警戒', '严重'];
export const locale = 'zh-CN';
