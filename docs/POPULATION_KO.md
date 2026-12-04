# 세계 인구 자료 — 핵폭발 시뮬레이터 연결 (v3.4)

시뮬레이터(`/`)에서 세계 어느 지점을 폭심으로 고르면, **실제 격자 인구 자료**로 각 피해 반경 안의 상주 인구와 추정 사상자를 계산합니다. 자료가 없는 지역은 숫자를 만들어 내지 않고 "—"와 안내문을 보여 줍니다.

## 무엇이 들어갔나

| 구성 | 파일 | 하는 일 |
|---|---|---|
| 격자 변환기 | `scripts/pop/build_pop_tiles.py` | 세계 인구 GeoTIFF(위경도, 30″ 또는 3″) → 1°×1° 타일(120×120칸, 압축 Float32) + `index.json`. 3″ 자료는 30″ 칸으로 **합산**하므로 총인구가 보존됩니다. |
| 타일 제공 | `app/api/pop/[...path]/route.ts` | 서버판: `POP_DATA_DIR`(도커 볼륨 `popdata`)의 타일을 그대로 전달. 사이트를 다시 빌드하지 않고 자료를 설치·교체할 수 있습니다. |
| 브라우저 읽기 | `lib/pop/grid.ts` | 폭심 주변 300 km 안의 타일만 받아(사람이 사는 타일만 존재) 지점별 밀도, 반경 안 인구를 계산. 원과 걸친 칸은 칸 면적 중 원 안 비율만큼 셉니다(칸 안 인구는 고르게 분포한다고 가정). |
| 국가 인구 | `public/geo/country-pop.json`, `lib/pop/country.ts` | 세계은행 SP.POP.TOTL 최신 연도(215개국, 대부분 2025년). 폭심이 속한 나라를 1:110m 국경으로 판정해 함께 표시합니다. |
| 시뮬레이터 | `lib/sim/model.ts`, `components/sim/SimApp.tsx` | 인구 자료 출처 줄, 반경별 인구, 자료 없을 때 "—". 14개 언어 문구(`lib/sim/i18n-pop.ts`). |

## 인구 자료를 고르는 순서

1. **격자 자료(grid)** — 설치한 데이터셋 범위 안이면 그 값을 씁니다. 화면에 데이터셋 이름·기준 연도·제작 기관·라이선스·"상주(야간) 인구 · 30″(약 1 km) 격자"를 표시합니다.
2. **국내 근사(approx)** — 격자가 없고 폭심이 대한민국이면 기존 시뮬레이터의 근사 분포(30개 도시 인구·면적)를 쓰고 "실제 격자 자료가 아닙니다"라고 표시합니다. 기존 기능을 지우지 않기 위한 것입니다.
3. **자료 없음(none)** — 그 밖의 지역은 사망·부상·반경 인구·낙진 피해·대피 수요를 계산하지 않고 "—"로 표시합니다. (이전에는 국외도 1 km²당 60명으로 가정해 숫자가 나왔습니다. 근거 없는 숫자라 없앴습니다.)

## 추천 자료: GHS-POP R2023A (유럽연합 JRC)

- 전 세계 상주 인구, 1975–2030년 5년 간격, 위경도(EPSG:4326) 30″ 및 3″, 셀값 = 거주 인구 수.
- 라이선스 **CC BY 4.0** (© European Union; 출처 표기 필요). 시뮬레이터 화면에 출처가 표시됩니다.
- 내려받기 주소 형식 (2010년판 폴더에서 확인한 형식, 30″ 압축 파일 약 450 MB):
  `https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_POP_GLOBE_R2023A/GHS_POP_E2025_GLOBE_R2023A_4326_30ss/V1-0/GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.zip`
  (2025년판 폴더는 이 개발 환경에서 열 수 없어 직접 확인하지 못했습니다. 안 열리면 https://human-settlement.emergency.copernicus.eu 의 자료 목록에서 받으세요.)
- 다른 자료(WorldPop, GPW v4 등)도 위경도 GeoTIFF·인구 수(count) 형식이면 같은 방법으로 넣을 수 있습니다.

## 설치 — 서버판

```bash
# 1) 자료 받기
curl -LO https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_POP_GLOBE_R2023A/GHS_POP_E2025_GLOBE_R2023A_4326_30ss/V1-0/GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.zip
unzip GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.zip
# 2) 타일 만들기 (python3 + pip install rasterio numpy, 세계 전체 약 10~30분)
python3 scripts/pop/build_pop_tiles.py GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.tif --out data/pop \
  --name "GHS-POP R2023A" --producer "European Commission, JRC" --epoch 2025 --licence "CC BY 4.0" \
  --url https://human-settlement.emergency.copernicus.eu/ghs_pop.php \
  --citation "Schiavina M. et al. (2023): GHS-POP R2023A. European Commission, JRC. doi:10.2905/2FF68A52-5B5B-4A22-8F40-C41DA8332CFE"
# 3) 도커 볼륨으로 복사 (web 컨테이너의 /app/data/pop)
docker compose cp data/pop/. web:/app/data/pop/
```
한 지역만 넣으려면 `--bbox 124 33 132 44`처럼 서·남·동·북 경위도를 줍니다 (한반도 주변 약 수 MB).

## 설치 — 정적판(웹호스팅)

같은 명령으로 만든 `data/pop` 폴더를 FTP로 `public_html/pop/`에 올립니다. 세계 전체는 파일 수가 많으므로(사람이 사는 1° 칸 수만큼) 호스팅 용량·파일 수 제한을 확인하고, 필요하면 `--bbox`로 지역만 만드세요. 다른 주소에 두었다면 `aegis-config.js`의 `populationBase`에 그 주소를 적습니다.

## 한계 — 화면과 문서에 그대로 밝힙니다

- 상주(야간) 인구입니다. 낮 시간 직장·학교 인구 이동은 반영하지 않습니다.
- 30″ 칸(적도에서 약 0.9 km)보다 작은 반경은 칸 안에 사람이 고르게 산다고 보고 면적 비율로 셉니다.
- 사망·부상 추정은 기존 시뮬레이터의 교육용 근사 모델(폭압·열·방사선 확률식)에 인구를 곱한 값입니다. 검증된 피해 모델이 아니며, 화면에 "추정"으로 표시됩니다.
- 국가 판정은 1:110m 국경이라 국경 근처에서 틀릴 수 있습니다 (화면에 안내).
- 이 기능은 시민 교육·민방위 대비용입니다. 여러 도시의 피해를 비교·순위화하거나 피해가 큰 지점을 찾아 주는 기능은 넣지 않았습니다.

## 시험 (2026-11-04)

- `scripts/pop/test_build_pop_tiles.py` 4개: 타일 위치·합계·nodata·음수, 3″→30″ 합산 보존, `--bbox`, 투영 좌표계/잘못된 해상도 거부.
- `npm run test:pop` 16개: 타일 읽기, 범위 밖 null, 빈 타일 0, 칸 면적, 반경 합계(면적 비율), 경계 걸침 표시, 자료 미설치.
- `npm run e2e:pop` 6개 (시험용 합성 격자 — 1칸당 1000명 — 로 실행): `/api/pop` 제공·경로 차단, 격자 모드 출처 줄과 반경 인구가 기대값 ±5% 이내, 대한민국 국가 인구(51,684,564명, 2025), 부산=국내 근사 표시, 파리=모든 수치 "—".

**하지 못한 것** — 이 개발 환경은 JRC 서버 접속이 막혀 있어 **실제 GHS-POP 자료로는 아직 타일을 만들지 못했습니다.** 위 시험은 합성 시험 자료로만 했습니다. 실제 자료를 넣은 뒤 서울·뉴욕 등 몇 곳의 반경 인구를 공식 통계와 대조해 보는 확인이 남아 있습니다.
