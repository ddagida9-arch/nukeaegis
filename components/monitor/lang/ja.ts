import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS 統合状況室', brandSub: '韓国 AI グローバル防衛・核災害・災害安全 統合モニタリング', modeFull: 'リアルタイム · フルバックエンド', modeLite: 'リアルタイム · 軽量モード', live: 'LIVE', offline: '接続切れ',
  utc: 'UTC', kst: 'KST', lastUpdate: '最終更新', display: '画面', desktop: 'デスクトップ', wall: '4K 状況室', sim: '核災害シミュレーター', earth: '地球探索', login: 'ログイン', logout: 'ログアウト', admin: '管理者',
  search: '統合検索', searchPh: '国・都市・住所・避難施設・座標', countries: '国', cities: '都市', capital: '首都', noResults: '検索結果がありません', layers: 'データレイヤー',
  lyEvents: '災害イベント', lyBorders: '国境線', lyCapitals: '首都・主要都市', lyWind: '風の流れ (モデル)', lyTemp: '気温グリッド (モデル)', lyShelters: '民防衛避難施設', lyWatch: '関心地域',
  basemap: '地図', bmSat: '衛星', bmHybrid: '衛星+地名', bmRoad: '一般', bmNight: '夜間', bmDate: '日付別衛星画像', date: '日付 (UTC)', terrain3d: '3D 建物',
  filters: 'イベントフィルター', hazard: '災害の種類', minRisk: '最小分析等級', window: '照会期間', h24: '24時間', h72: '72時間', d7: '7日', d30: '30日',
  tools: 'ツール', measureDist: '距離の測定', measureArea: '面積の測定', clear: '消去',
  earthquake: '地震', tropical_cyclone: '台風・熱帯低気圧', flood: '洪水', volcano: '火山', drought: '干ばつ', wildfire: '山火事', tsunami: '津波', other: 'その他',
  riskIndex: 'グローバルリスク指標', riskNote: 'プラットフォーム内部の分析等級 — 政府の公式危機警報ではありません', topEvents: '主な出来事', aiTitle: 'AI 状況分析', aiNone: 'まだ AI 状況報告はありません。',
  aiGenerate: 'AI 報告を作成', aiNeedLogin: '運用者がログインすると作成できます。', aiNote: 'AI 分析は政府の公式な災害警報・発表に代わるものではありません。', aiSources: '根拠イベント',
  anomalies: '異常増加の検知', noAnomaly: '異常増加なし', nuclear: '核・放射能の公式情報', radNotConnected: '公式の環境放射線監視網に未接続', korea: '大韓民国の状況',
  koreaEvents: '朝鮮半島周辺の出来事 (7日)', koreaWeather: 'ソウルの天気 (モデル)', watch: '関心地域', watchAdd: '現在の画面中心を追加', watchNeedLogin: 'ログインすると関心地域を保存できます。',
  timeline: 'イベントタイムライン', replay: '再生', stop: '停止', byCountry: '国別の出来事', trend: 'リスクの推移', sources: 'データソース',
  occurred: '発生時刻', published: '発表時刻', collected: '収集時刻', updated: '原典の更新', source: '出典', reliability: '信頼度', verification: '検証状態',
  verified: '検証済み', unverified: '未検証', in_review: '検証中', valueType: '値の区分', measured: '実測値', estimated: '推定値', simulated: 'シミュレーション値',
  accuracy: '位置精度', severity: '規模・強度', basis: '等級の根拠', original: '原文を見る', depth: '深さ', duplicates: '同一の出来事 (相互確認)', close: '閉じる',
  weather: '気象', temp: '気温', humidity: '湿度', precip: '降水', pressure: '気圧', cloud: '雲量', wind: '風', air: '大気質', forecast24: '24時間予報',
  shelters: '周辺の避難施設', shelterNone: '半径 2 km 以内に登録された避難施設はありません。', directions: '経路', capacity: '収容', underground: '地下', aboveground: '地上', unknown: '不明',
  distance: '距離', people: '人', region: '地域', area: '面積', countryEvents: '最近の出来事', noEvents: '照会期間に出来事はありません', loading: '読み込み中…', errorPrefix: 'エラー',
  liteNote: '軽量モード：USGS・GDACS・Open-Meteo を直接照会します。避難施設・管理者・AI・履歴分析にはフルバックエンドが必要です。', email: 'メール', password: 'パスワード', coords: '位置', alt: '高度', cam: 'カメラ',
};

export const shell: Shell = {
  m_situation: '3D 地球儀', d_situation: '世界の災害状況 · AI 状況分析', m_scenario: '核爆発シミュレーション', d_scenario: '教育用シナリオ · 承認済みモデル結果',
  m_weather: 'リアルタイム気象', d_weather: '観測 · 超短期 · 予報 · 警報', m_radiation: '放射性降下物', d_radiation: '環境放射線観測 · 大気拡散モデル',
  m_evacuation: '避難経路', d_evacuation: '道路網の経路計算 · 屋内退避の判断', m_shelters: '避難施設', d_shelters: '全国の民防衛避難施設 DB · 3D',
  m_report: '分析レポート', d_report: 'PDF · Word レポート · 印刷', m_settings: 'システム設定', d_settings: '画面 · 言語 · アカウント · 他の画面',
  sub: '核災害統合管制 · 教育・訓練用シミュレーション', nowCta: '今すべきこと', panel: '操作パネル', panelClose: '操作パネルを閉じる', panelOpen: '操作パネルを開く',
  railCollapse: 'サイドバーを畳む', railExpand: 'サイドバーを広げる', menuOpen: 'メニューを開く', menuClose: 'メニューを閉じる', menu: 'メニュー',
  language: '言語', sidebar: 'サイドバー', sidebarNames: 'メニュー名を表示', a11y: '表示設定 · アクセシビリティ', safety: '暮らしの安全', other: '他の画面',
  account: 'アカウント', role: '権限', signedIn: 'ログイン中', settingsClose: '設定を閉じる',
  ln_now: '今いる場所ですべきこと', ln_alerts: '公式の災害メール通知', ln_prepare: '家族の備え計画', ln_training: '段階別の避難訓練', ln_explosion: '爆発の可視化', ln_reports: 'レポート自動化',
  unit: '単位', source: '出典', server: 'サーバー', worker: '収集ワーカー', ok: '正常', down: '切断', stopped: '停止',
  fine: 'NUKE AEGIS は教育・訓練用のプラットフォームです。実際の緊急時は政府・自治体の公式な災害メールと案内に従ってください。危険の数値は承認済みデータがある場合のみ表示し、ない場合は「データなし」と表示します。',
  modOnlyKo: '各モジュール内のパネルは韓国語です。',
  k_observed: '観測値', k_forecast: '予報値', k_model: 'モデル結果 (シミュレーション)', k_visual: '教育用の可視化 (計算ではない)', k_official: '公式発表', k_reference: '基準資料', k_sample: 'サンプル (実データではない)',
  s_connected: '接続済み', s_stale: '更新遅延', s_error: 'エラー', s_not_configured: 'API キー未設定', s_pending: '未実装', s_manual: '手動登録', s_disabled: '無効',
  s_no_data: 'データなし (未接続)', s_offline: 'サーバー接続切れ',
  l_events: '災害イベント', l_wx_field: '風向・風速グリッド (ECMWF/KMA)', l_wx_stations: '気象観測所', l_scn_visual: '核爆発の可視化効果', l_scn_blast: '爆風圧 (承認済みモデル)',
  l_scn_thermal: '熱放射 (承認済みモデル)', l_scn_fallout: '放射性降下物 (承認済みモデル)', l_scn_other: '初期放射線・防護などその他のモデル', l_rad_stations: '環境放射線観測所',
  l_rad_dispersion: '大気拡散モデルの結果', l_evac_routes: '避難経路', l_evac_overlays: '道路規制・危険区域', l_shelters: '避難施設',
};
export const risk = ['', '正常', '関心', '注意', '警戒', '深刻'];
export const locale = 'ja-JP';
