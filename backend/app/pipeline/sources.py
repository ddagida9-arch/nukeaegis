"""Built-in data sources. Seeded into data_sources once; admins can then change interval/enabled/keys/config."""
from __future__ import annotations

SOURCES: list[dict] = [
    {
        'key': 'mois_disaster_sms', 'name': '행정안전부 긴급재난문자 (재난안전데이터공유플랫폼)', 'provider': '행정안전부',
        'category': 'disaster', 'url': 'https://www.safetydata.go.kr/',
        'license': '공공누리 (출처: 행정안전부, 재난안전데이터공유플랫폼)', 'terms_url': 'https://www.safetydata.go.kr/',
        'interval_s': 120, 'requires_key': True, 'reliability': 0.99, 'retention_days': 365, 'config': {'rows': 50},
    },
    {
        'key': 'usgs_eq', 'name': 'USGS 실시간 지진 (M4.5+ 주간 + 한반도 M2+)', 'provider': 'U.S. Geological Survey',
        'category': 'disaster', 'url': 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php',
        'license': 'Public domain (U.S. Government work)', 'terms_url': 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
        'interval_s': 300, 'requires_key': False, 'reliability': 0.95, 'retention_days': 730,
        'config': {'feed': '4.5_week', 'korea_box': [32.0, 123.0, 44.0, 132.0], 'korea_min_mag': 2.0, 'korea_days': 30},
    },
    {
        'key': 'gdacs', 'name': 'GDACS 글로벌 재난경보 (지진·태풍·홍수·화산·가뭄·산불)', 'provider': 'GDACS (UN OCHA / European Commission JRC)',
        'category': 'disaster', 'url': 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH',
        'license': 'GDACS terms of use (free, attribution)', 'terms_url': 'https://www.gdacs.org/About/termofuse.aspx',
        'interval_s': 900, 'requires_key': False, 'reliability': 0.9, 'retention_days': 730,
        'config': {'eventlist': ['EQ', 'TC', 'FL', 'VO', 'DR', 'WF'], 'days': 21, 'levels': ['Green', 'Orange', 'Red']},
    },
    {
        'key': 'open_meteo_grid', 'name': 'Open-Meteo 전지구 기상 격자 (바람·기온·기압)', 'provider': 'Open-Meteo',
        'category': 'weather', 'url': 'https://open-meteo.com/en/docs',
        'license': 'CC BY 4.0 (data); free API for non-commercial use — commercial use needs an Open-Meteo API key',
        'terms_url': 'https://open-meteo.com/en/terms', 'interval_s': 1800, 'requires_key': False, 'reliability': 0.85, 'retention_days': 14,
        'config': {'step_deg': 15.0, 'lat_min': -60, 'lat_max': 75},
    },
    {
        'key': 'open_meteo_korea', 'name': 'Open-Meteo 한반도 주요 도시 기상·예보·대기질', 'provider': 'Open-Meteo',
        'category': 'weather', 'url': 'https://open-meteo.com/en/docs',
        'license': 'CC BY 4.0 (data); free API for non-commercial use — commercial use needs an Open-Meteo API key',
        'terms_url': 'https://open-meteo.com/en/terms', 'interval_s': 1800, 'requires_key': False, 'reliability': 0.85, 'retention_days': 14,
        'config': {'hours': 48},
    },
    {
        'key': 'firms', 'name': 'NASA FIRMS 위성 산불 탐지 (VIIRS)', 'provider': 'NASA LANCE FIRMS',
        'category': 'disaster', 'url': 'https://firms.modaps.eosdis.nasa.gov/api/area/',
        'license': 'NASA open data (attribution: NASA FIRMS)', 'terms_url': 'https://www.earthdata.nasa.gov/engage/open-data-services-software-policies',
        'interval_s': 3600, 'requires_key': True, 'reliability': 0.85, 'retention_days': 14,
        'config': {'product': 'VIIRS_SNPP_NRT', 'area': '100,15,150,55', 'days': 1, 'min_frp': 5, 'max_rows': 3000},
    },
    {
        'key': 'shelter_csv', 'name': '민방위 대피시설 (공공데이터포털 CSV 업로드)', 'provider': '행정안전부 / 지자체 (공공데이터포털)',
        'category': 'shelter', 'url': 'https://www.data.go.kr/',
        'license': '공공누리 / 이용허락범위 제한 없음 (데이터셋별 확인)', 'terms_url': 'https://www.data.go.kr/ugs/selectPortalPolicyView.do',
        'interval_s': 86400, 'requires_key': False, 'reliability': 0.9, 'retention_days': 3650,
        'config': {'manual': True, 'etl': True, 'kind': 'file', 'designation': 'civil_defence'},
    },
    {
        'key': 'shelter_api', 'name': '민방위 대피시설 OpenAPI (지자체 표준항목, 예: 전주시)', 'provider': '지자체 OpenAPI (공공데이터포털)',
        'category': 'shelter', 'url': 'http://openapi.jeonju.go.kr/rest/emergencyshelter/getEmergencyShelter',
        'license': '공공데이터포털 이용약관', 'terms_url': 'https://www.data.go.kr/data/15057573/openapi.do',
        'interval_s': 86400, 'requires_key': True, 'reliability': 0.85, 'retention_days': 3650, 'enabled': False,
        'config': {
            'url': 'http://openapi.jeonju.go.kr/rest/emergencyshelter/getEmergencyShelter', 'key_param': 'ServiceKey',
            'etl': True, 'kind': 'api', 'designation': 'civil_defence',
            'page_param': 'pageNo', 'size_param': 'numOfRows', 'page_size': 100, 'max_pages': 50, 'format': 'xml',
            'fields': {'external_id': 'dataSid', 'name': 'civilDefenseNm', 'facility_type': 'civilDefenseType', 'address_road': 'roadAdd',
                       'address_jibun': 'oldAdd', 'lat': 'posX', 'lon': 'posY', 'capacity': 'totalPersonnel', 'area_m2': 'civilDefenseArea',
                       'open_status': 'openStatus', 'normal_use': 'normalTime', 'manager_org': 'facilityManagement', 'manager_tel': 'tel', 'data_date': 'regDate'},
        },
    },
    {
        'key': 'radiation_kr', 'name': '국가 환경방사선 자동감시망 (연동 대기 — 공식 API 키 필요)', 'provider': '원자력안전위원회 / 한국원자력안전기술원',
        'category': 'radiation', 'url': 'https://iernet.kins.re.kr/', 'license': '기관 이용약관 확인 필요', 'terms_url': 'https://iernet.kins.re.kr/',
        'interval_s': 900, 'requires_key': True, 'reliability': 0.95, 'retention_days': 365, 'enabled': False, 'config': {'pending': True},
    },
]

SOURCES += [
    {
        'key': 'kma_stations', 'name': '기상청 관측소 정보 (AWS·ASOS 지점)', 'provider': '기상청 API허브',
        'category': 'weather', 'url': 'https://apihub.kma.go.kr/api/typ01/url/stn_inf.php', 'license': '공공누리 제1유형 (출처표시: 기상청)',
        'terms_url': 'https://apihub.kma.go.kr/', 'interval_s': 86400, 'requires_key': True, 'reliability': 0.98, 'retention_days': 3650,
        'config': {'networks': ['AWS', 'SFC']},
    },
    {
        'key': 'kma_aws', 'name': '기상청 AWS 정시 관측 (기온·습도·바람·강수·기압)', 'provider': '기상청 API허브',
        'category': 'weather', 'url': 'https://apihub.kma.go.kr/api/typ01/url/awsh.php', 'license': '공공누리 제1유형 (출처표시: 기상청)',
        'terms_url': 'https://apihub.kma.go.kr/', 'interval_s': 600, 'requires_key': True, 'reliability': 0.98, 'retention_days': 30, 'config': {},
    },
    {
        'key': 'kma_ultra_ncst', 'name': '기상청 초단기실황 (5km 격자 분석값)', 'provider': '기상청 (API허브 또는 공공데이터포털)',
        'category': 'weather', 'url': 'https://www.data.go.kr/data/15084084/openapi.do', 'license': '공공누리 제1유형 (출처표시: 기상청)',
        'terms_url': 'https://www.data.go.kr/data/15084084/openapi.do', 'interval_s': 1200, 'requires_key': True, 'reliability': 0.95,
        'retention_days': 14, 'config': {'points': 'korea_cities'},
    },
    {
        'key': 'kma_ultra_fcst', 'name': '기상청 초단기예보 (6시간)', 'provider': '기상청 (API허브 또는 공공데이터포털)',
        'category': 'weather', 'url': 'https://www.data.go.kr/data/15084084/openapi.do', 'license': '공공누리 제1유형 (출처표시: 기상청)',
        'terms_url': 'https://www.data.go.kr/data/15084084/openapi.do', 'interval_s': 1800, 'requires_key': True, 'reliability': 0.9,
        'retention_days': 14, 'config': {'points': 'korea_cities'},
    },
    {
        'key': 'kma_vilage_fcst', 'name': '기상청 단기예보 (강수확률 포함)', 'provider': '기상청 (API허브 또는 공공데이터포털)',
        'category': 'weather', 'url': 'https://www.data.go.kr/data/15084084/openapi.do', 'license': '공공누리 제1유형 (출처표시: 기상청)',
        'terms_url': 'https://www.data.go.kr/data/15084084/openapi.do', 'interval_s': 3600, 'requires_key': True, 'reliability': 0.9,
        'retention_days': 14, 'config': {'points': 'korea_cities'},
    },
    {
        'key': 'kma_warnings', 'name': '기상청 기상특보 현황', 'provider': '기상청 API허브',
        'category': 'weather', 'url': 'https://apihub.kma.go.kr/api/typ01/url/wrn_now_data.php', 'license': '공공누리 제1유형 (출처표시: 기상청)',
        'terms_url': 'https://apihub.kma.go.kr/', 'interval_s': 300, 'requires_key': True, 'reliability': 0.99, 'retention_days': 90, 'config': {},
    },
    {
        'key': 'ecmwf_ifs', 'name': 'ECMWF IFS 0.25° 전지구 예보 (Open Data)', 'provider': 'ECMWF',
        'category': 'weather', 'url': 'https://www.ecmwf.int/en/forecasts/datasets/open-data', 'license': 'CC BY 4.0 (© ECMWF)',
        'terms_url': 'https://www.ecmwf.int/en/forecasts/datasets/open-data', 'interval_s': 3600, 'requires_key': False, 'reliability': 0.9,
        'retention_days': 3, 'config': {},
    },
]

KOREA_CITIES = [
    ('서울', 'Seoul', 37.5665, 126.978), ('부산', 'Busan', 35.1796, 129.0756), ('인천', 'Incheon', 37.4563, 126.7052),
    ('대구', 'Daegu', 35.8714, 128.6014), ('대전', 'Daejeon', 36.3504, 127.3845), ('광주', 'Gwangju', 35.1595, 126.8526),
    ('울산', 'Ulsan', 35.5384, 129.3114), ('세종', 'Sejong', 36.48, 127.289), ('수원', 'Suwon', 37.2636, 127.0286),
    ('춘천', 'Chuncheon', 37.8813, 127.7298), ('청주', 'Cheongju', 36.6424, 127.489), ('전주', 'Jeonju', 35.8242, 127.148),
    ('포항', 'Pohang', 36.019, 129.3435), ('강릉', 'Gangneung', 37.7519, 128.8761), ('제주', 'Jeju', 33.4996, 126.5312),
]

SOURCES += [
    {
        'key': 'rad_csv', 'name': '환경방사선 CSV 가져오기 (IERNet 내려받기·공공데이터 파일)', 'provider': '한국원자력안전기술원 · 한국원자력환경공단 등 (파일 제공 기관)',
        'category': 'radiation', 'url': 'https://iernet.kins.re.kr/', 'license': '파일 제공 기관의 이용조건 (가져올 때 기록)', 'terms_url': 'https://www.data.go.kr/',
        'interval_s': 86400, 'requires_key': False, 'reliability': 0.95, 'retention_days': 3650, 'enabled': True, 'config': {'manual': True},
    },
    {
        'key': 'rad_cap', 'name': '공식 경보 CAP 1.2 피드 (방사선·원자력 관련 경보 수신)', 'provider': '설정한 발령기관 (RAD_CAP_URL)',
        'category': 'radiation', 'url': '', 'license': '발령기관 이용조건', 'terms_url': '',
        'interval_s': 300, 'requires_key': False, 'reliability': 0.99, 'retention_days': 3650, 'enabled': False, 'config': {'url': None},
    },
    {
        'key': 'rad_health', 'name': '환경방사선 자동 점검 (관측소 지연·중단, 수집 지연, 모델-관측 차이)', 'provider': 'NUKE AEGIS (시스템 자체 탐지 — 공식 경보 아님)',
        'category': 'radiation', 'url': '', 'license': '—', 'terms_url': '',
        'interval_s': 300, 'requires_key': False, 'reliability': 1.0, 'retention_days': 365, 'enabled': True, 'config': {},
    },
    {
        'key': 'korad_openapi', 'name': '한국원자력환경공단 환경방사선량 Open API (미구현 — 응답 필드 미확인)', 'provider': '한국원자력환경공단',
        'category': 'radiation', 'url': 'https://www.data.go.kr/data/15158786/openapi.do', 'license': '공공누리 제0유형 (개발 단계), 운영 시 기관 승인 필요',
        'terms_url': 'https://www.data.go.kr/data/15158786/openapi.do', 'interval_s': 3600, 'requires_key': True, 'reliability': 0.9, 'retention_days': 3650,
        'enabled': False, 'config': {'pending': True, 'reason': '요청 변수·응답 필드가 공개 문서로 확인되지 않아 어댑터를 만들지 않았습니다.'},
    },
]



# National shelter digital twin (app/shelters). Only sources whose format we could verify have an automatic collector;
# the others are registered as 'pending' (미구현) so that operators can see what exists without us inventing fields.
SOURCES += [
    {
        'key': 'mois_shelter_file', 'name': '행정안전부 민방위대피시설 (전국 파일 · 매일 갱신)', 'provider': '행정안전부 (공공데이터포털 15044951 / LOCALDATA)',
        'category': 'shelter', 'url': 'https://www.data.go.kr/data/15044951/fileData.do',
        'license': '이용허락범위 제한 없음 (공공데이터포털 표기)', 'terms_url': 'https://www.data.go.kr/data/15044951/fileData.do',
        'interval_s': 86400, 'requires_key': False, 'reliability': 0.95, 'retention_days': 3650,
        'config': {'etl': True, 'kind': 'file', 'designation': 'civil_defence', 'full_snapshot': True, 'crs': 'EPSG:5174', 'max_mb': 100,
                   # standard-data download link listed for 15021098; confirm it on the portal before relying on the schedule
                   'url': 'https://file.localdata.go.kr/file/civil_defense_shelter_info/info',
                   'note': '좌표정보는 EPSG:5174(Bessel 중부원점TM). 원자료는 매일 자동 갱신되며 약 2일 전 상태를 반영합니다.'},
    },
    {
        'key': 'mois_shelter_openapi', 'name': '행정안전부 민방위대피시설 조회서비스 OpenAPI (미구현 — 응답 필드 미확인)', 'provider': '행정안전부 (공공데이터포털 15155067)',
        'category': 'shelter', 'url': 'https://www.data.go.kr/data/15155067/openapi.do', 'license': '공공데이터포털 이용약관 (데이터셋 표기 확인 필요)',
        'terms_url': 'https://www.data.go.kr/data/15155067/openapi.do', 'interval_s': 86400, 'requires_key': True, 'reliability': 0.95,
        'retention_days': 3650, 'enabled': False,
        'config': {'etl': True, 'kind': 'pending', 'designation': 'civil_defence',
                   'pending_reason': '요청 변수·응답 필드를 공식 문서로 확인하지 못해 연동하지 않았습니다. 활용신청 후 명세를 확인해 fields 매핑을 넣으면 kind=api 로 전환할 수 있습니다.'},
    },
    {
        'key': 'safetydata_shelter', 'name': '재난안전데이터 공유플랫폼 민방위대피소 API (미구현 — 이용신청 필요)', 'provider': '행정안전부 재난안전데이터 공유플랫폼 (dataSn=834)',
        'category': 'shelter', 'url': 'https://www.safetydata.go.kr/', 'license': '재난안전데이터 공유플랫폼 이용약관',
        'terms_url': 'https://www.safetydata.go.kr/', 'interval_s': 86400, 'requires_key': True, 'reliability': 0.95, 'retention_days': 3650, 'enabled': False,
        'config': {'etl': True, 'kind': 'pending', 'designation': 'civil_defence',
                   'pending_reason': '회원가입·이용신청 후에만 명세가 공개되어 응답 필드를 확인하지 못했습니다 (미구현).'},
    },
    {
        'key': 'mois_capacity_space', 'name': '행정안전부 수용 공간 시설 (미구현 — 필드 미확인, 민방위 지정 아님)', 'provider': '행정안전부 (공공데이터포털 15150673)',
        'category': 'shelter', 'url': 'https://www.data.go.kr/data/15150673/fileData.do', 'license': '공공데이터포털 표기 확인 필요',
        'terms_url': 'https://www.data.go.kr/data/15150673/fileData.do', 'interval_s': 86400, 'requires_key': False, 'reliability': 0.8,
        'retention_days': 3650, 'enabled': False,
        'config': {'etl': True, 'kind': 'pending', 'designation': None,
                   'pending_reason': '필드 구성을 확인하지 못했습니다. 민방위 대피시설 지정 목록이 아니므로 연동하더라도 등급 U(미확인)로 들어갑니다.'},
    },
    {
        'key': 'daedeok_shelter_file', 'name': '대전 대덕구 민방위 대피시설 (파일 업로드)', 'provider': '대전광역시 대덕구 (공공데이터포털 15159914)',
        'category': 'shelter', 'url': 'https://www.data.go.kr/data/15159914/fileData.do', 'license': '공공데이터포털 표기 확인 필요',
        'terms_url': 'https://www.data.go.kr/data/15159914/fileData.do', 'interval_s': 86400 * 30, 'requires_key': False, 'reliability': 0.85,
        'retention_days': 3650, 'enabled': False,
        'config': {'etl': True, 'kind': 'file', 'designation': 'civil_defence', 'manual': True,
                   'note': '전국 파일과 겹칠 수 있습니다. 중복 의심 시설은 데이터 품질 화면에 표시됩니다.'},
    },
    {
        'key': 'seocho_shelter_file', 'name': '서울 서초구 민방위 대피시설 (파일 업로드 · 상업적 이용 금지)', 'provider': '서울특별시 서초구 (공공데이터포털 15094221)',
        'category': 'shelter', 'url': 'https://www.data.go.kr/data/15094221/fileData.do', 'license': '공공누리 제4유형 (출처표시·상업적 이용금지·변경금지)',
        'terms_url': 'https://www.data.go.kr/data/15094221/fileData.do', 'interval_s': 86400 * 30, 'requires_key': False, 'reliability': 0.85,
        'retention_days': 3650, 'enabled': False,
        'config': {'etl': True, 'kind': 'file', 'designation': 'civil_defence', 'manual': True,
                   'license_flags': {'noncommercial': True, 'no_derivatives': True}},
    },
]

SOURCES += [
    {
        'key': 'shelter_admin', 'name': '관리자 등록 시설 (공공데이터 아님)', 'provider': 'NUKE AEGIS 관리자 입력',
        'category': 'shelter', 'url': '/shelters/admin', 'license': '관리자 입력 자료 — 공공데이터 아님 (운영기관 확인 필요)', 'terms_url': '',
        'interval_s': 86400, 'requires_key': False, 'reliability': 0.7, 'retention_days': 3650, 'enabled': False,
        'config': {'manual': True, 'designation': None},
    },
]
