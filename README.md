# 모카 갤러리 PWA (Mocha Gallery PWA)

Chrome Android에서 **독립 앱(PWA)** 으로 설치해 쓰는 개인 갤러리 웹앱이에요.
Pickle 미니앱(WebView)의 한계 — 192KB 응답 제한, 크레딧 소모, 시간당 백엔드 호출 제한, 삼성 공유 시트 — 없이
**내 Google 드라이브와 브라우저가 직접 통신**해요.

## 핵심 원칙: 앱에는 개인 자료가 0

이 저장소(공개 GitHub Pages)에는 **앱 셸만** 들어 있어요. 사진 목록, Drive 파일 ID, 파일명, 이메일, 토큰은 전혀 없어요.
Google 로그인(`drive.readonly` 읽기 전용) 후, 앱이 내 드라이브의 **`앱인덱스`** 폴더(예: `모카/앱인덱스`)를 자동으로 찾아
`manifest.json` 과 그룹별 JSON 청크를 **내 Bearer 토큰으로만** 내려받아 기기(IndexedDB)에 캐시해요.

```
[공개 GitHub Pages: 앱 셸 0% 개인정보]
        │  Google OAuth (GIS token client, drive.readonly)
        ▼
[내 Drive: 모카/앱인덱스/manifest.json + g_*.json + c_*.json]  ← 비공개
        │  Authorization: Bearer <access token>
        ▼
[브라우저 IndexedDB 캐시]  +  [Drive 원본/썸네일 직접 요청]
```

## 기능

- **⚡ 인덱스 증분(MD5) 캐시 동기화 (v1.5)**: 드라이브 `앱인덱스` 폴더를 나열할 때 받는 파일별 **`md5Checksum`**을 IndexedDB에 저장한 지문(`meta.chunkMd5s`)과 비교해, md5가 같은 샤드는 다시 받지 않고 그대로 재사용하고 **바뀐·새로 추가된 샤드만 내려받아요**. 폴더/매니페스트에서 사라진 구형 샤드는 정리하고, `manifest.json`도 md5가 같으면 다운로드를 건너뛰어요. 결과는 시작 토스트와 설정의 `증분 동기화 (MD5)` 줄에 `재사용 N개 (M MB 절약) · 갱신 K개 · 정리 R개`로 표시돼요. v1.4의 `${version}:${name}` 레거시 캐시 키는 같은 버전일 때 자동 마이그레이션하고, 로컬 `data/` 모드에서도 동작해요.
- **🤏 라이트박스 진짜 핀치 줌 · 패닝 · 더블탭 (v1.5)**: 사진 슬라이드에서 **두 손가락 핀치 줌 1x~4x**(손가락 중점 기준), 확대 상태에서 **한 손가락 드래그 패닝**(이미지 경계 클램프), **두 번 탭/더블클릭 2.5배 ↔ 1배**(탭 위치 중심). 배율이 1.02 이하일 때만 좌우 스와이프(이전·다음)·아래 스와이프(닫기)가 동작해 충돌하지 않고, 슬라이드 전환·닫기 때 transform 상태를 초기화해요. 데스크톱은 `+`/`-`/`0` 키로도 확대·복귀.
- **💛 하트 백업 · 복원 (v1.5)**: 설정에 **하트 백업 (JSON 저장)** · **하트 복원 (JSON 불러오기)**(스키마·타입 검증, 중복 안전 병합, 추가/중복 건수 토스트). 드라이브 연결 상태에서는 **드라이브에 하트 백업**(인덱스 폴더의 `favs_backup.json`을 새로 만들거나 덮어쓰기만 하고 **삭제는 하지 않음**)과 **드라이브에서 하트 복원**도 돼요. 드라이브 백업을 처음 누를 때만 읽기 전용에 더해 `drive.file` 권한을 Google이 한 번 더 물어봐요.
- **🎲 랜덤 감상 피드 & 일괄 하트 (v1.5)**: 홈의 `🎲 랜덤 감상` 배너나 상단 셔플 버튼으로 진입. 보고 있던 목록이 있으면 그 목록에서, 홈에서는 건수 가중치로 고른 무작위 그룹에서 120장을 안전하게 샘플링해 보여주고(원본 튜플만 메모리에 두고 샘플만 아이템으로 변환), 스크롤·라이트박스를 끝까지 넘기면 60장씩 더 뽑혀요. 다중 선택 바에는 **♥ 담기** · **♡ 해제** 일괄 버튼이 추가돼 타일 하트가 즉시 동기화되고 하트 탭이면 바로 재계산돼요.
- **🛡 대용량 샤드 진행률 · 연타 안정화 (v1.5)**: 16.6MB `g_ive.json` 같은 큰 샤드도 `% · 현재/전체 MB · 캐시/해석 중` 단계를 rAF로 부드럽게 표시하고, 전체 보기는 바이트 가중치로 정확한 진행률을 보여줘요. 라이트박스 `lbPrev`/`lbNext` 연타 시 `slideSeq` 가드 + `AbortController` + Blob URL 회수 연쇄를 점검·보강하고, 메모리 캐시 키도 md5로 묶었어요.
- **홈(메인 화면)이 기본 진입점 (v1.4)**: 앱을 열면 항상 홈이 먼저 보여요. 아카이브 규모 히어로(사진·움짤·영상·직접제작·용량), 빠른 탐색 카드(`전체 보기 · 사진 · 움짤 · 영상 · 즐겨찾기 · 직접제작 v2 · 직접제작 단독`), 그룹 카드 그리드(대표 썸네일 lazy 로드, 없으면 모노그램 그라데이션). 이전에 마지막으로 보던 화면이나 인덱스 첫 추천(featured[0])으로 바로 들어가던 동작을 없앴어요. 상단 홈 버튼·바텀 `홈` 탭·뒤로가기로 언제든 홈 ↔ 라이브러리를 오가요.
- **원탭 `다시 연결` 배너 + `login_hint` (v1.4)**: 로그인 성공 시 `about?fields=user(emailAddress)`로 받은 계정을 **`localStorage` (`mocha.loginHint.v1`)에만** 저장하고, `requestAccessToken({ prompt, login_hint })`로 계정 선택을 건너뛰어요. 토큰이 10분 내 만료되면 `세션이 곧 만료돼요`, 만료·401이면 `세션이 만료됐어요` 배너가 화면을 유지한 채 상단에 뜨고, `다시 연결`을 누르면 현재 화면·라이트박스 그대로 다시 불러와요. (서버 없는 정적 앱이라 Refresh Token 자동 연장은 불가 — 설정에 안내)
- **서비스워커 자동 업데이트 (v1.4)**: `register('./sw.js', { updateViaCache: 'none' })` + 포커스/복귀 시 `reg.update()`, 새 버전 `installed` 시 `skipWaiting()`, `controllerchange` 때 무한루프 방지 플래그와 함께 안전하게 1회 자동 새로고침. 설정에 `업데이트 확인` · **`강제 새로고침 (캐시 초기화)`** 버튼.
- **쫀득한 모션 (v1.4)**: 화면 전환 fade+slide, 홈 첫 진입 stagger, 카드/칩/타일 눌림 스프링, 썸네일 페이드인, 바텀 시트 slide-up, 라이트박스 scale-fade, 배너/토스트 slide-fade. GPU(`transform`/`opacity`)만 사용하고 `prefers-reduced-motion`을 존중해요.
- **수십만 건 규모의 정적 청크 인덱스**를 클라이언트에서 필터·정렬 (그룹 / 멤버 / 출처 / 종류 / 버전 / 검색)
- **다중 선택 → 개별 원본 저장 (ZIP 아님!)**: Drive `files.get?alt=media` 원본을 한 장씩 `<a download>` 로 `Download/` 에 저장 → 삼성 갤러리 자동 인식.
  `showDirectoryPicker` 를 지원하는 Chrome 에서는 **폴더 선택 저장**도 가능 — 선택한 폴더 안에 **`그룹/멤버/` 하위 폴더를 자동 생성**해 정리 저장하고, 저장 파일명 앞에는 **`[그룹_멤버]_` 접두사**를 없는 경우에만 자동으로 붙여요(중복 방지). 진행률 패널(`3/10 저장 중 · 실패 0`)·중단 지원.
- **공유 시트 0회**: 일반 브라우저 다운로드만 사용.
- **뒤로가기 보호**: 라이트박스 → 시트 → 선택 모드 → 검색/컬렉션/탭 순으로 먼저 닫고, 맨 앞에서 한 번 더 누르면 `"한 번 더 뒤로가면 나가요"` 안내.
- **진짜 움직이는 움짤·영상**: GIF/WebP 원본을 Blob URL 로 재생, MP4 는 `<video controls playsinline>`. 80MB 초과 영상은 드라이브 열기로 안내.
- **썸네일**: Drive `thumbnailLink` 를 `=s360`(그리드) / `=s1600`↔`=s2048`(라이트박스 HD 1탭 토글) 로 사용, 폴더 단위 `files.list` 로 1,000개씩 받아 IndexedDB 에 캐시(TTL 6시간).
- **Samsung Gallery × Apple Photos OLED 다크룸 UI**: 순흑 `#000`, 유리 재질 크롬, 플로팅 하단 탭(`보관함 · 앨범 · 컬렉션 · 하트`), 히어로 스포트라이트(대표 사진 고정), 3/4/5열 · 3:4/1:1, `v1 구형 숨김` 토글(기본 ON), 2줄 컴팩트 칩(`이름 위 / 숫자 아래`), 무한 스크롤, 라이트박스 스와이프·줌·정보 시트·슬라이드쇼·원본 저장, 길게 누르기 플로팅 팝오버.
- **PWA**: `manifest.webmanifest`, 오프라인 앱 셸 `sw.js`, 아이콘 PNG. 홈 화면에 추가하면 독립 앱으로 열려요.

## 파일 구조

| 파일 | 설명 |
| --- | --- |
| `index.html`, `app.css`, `app.js` | 앱 셸 (개인 정보 없음) |
| `sw.js` | 서비스 워커(`mg-pwa-v1.5.0`) — 앱 셸 network-first, Drive API·썸네일·`data/` 는 건드리지 않음, `SKIP_WAITING` 메시지 처리 |
| `manifest.webmanifest`, `icon-192.png`, `icon-512.png` | PWA 매니페스트·아이콘 |
| `.nojekyll` | GitHub Pages Jekyll 비활성화 |
| `DEPLOY_GUIDE.md` | 배포 + Google Cloud OAuth 클라이언트 ID 1회 설정 안내 |
| `data/` (커밋 금지) | 비공개 인덱스(manifest + 청크). Drive `앱인덱스` 폴더에만 업로드 |

> **업데이트할 때**: `app.js`/`app.css`를 고치면 `index.html`·`sw.js`의 쿼리(`?v=…`)와 `sw.js`의 `VERSION`을 꼭 같이 올려요. GitHub Pages CDN 캐시(약 10분) 때문에 같은 주소로는 잔은 파일이 잠시 계속 내려올 수 있어요. v1.4.0 안에서의 CSS/JS 보정은 `&b=2` 쿼리로 캐시를 무효화했어요. (v1.5.0은 `?v=1.5.0&b=1`, 서비스 워커 `mg-pwa-v1.5.0`)

## 변경 이력

- **v1.5.0**: 인덱스 증분(MD5) 캐시, 라이트박스 핀치 줌·패닝·더블탭, 하트 JSON/드라이브 백업·복원, 🎲 랜덤 감상 피드, 다중 선택 일괄 하트(♥ 담기/♡ 해제), 대용량 샤드 MB·% 진행률, 연타 스와이프 안정화.
- **v1.4.0**: 홈 메인 화면, 원탭 `다시 연결` 배너 + `login_hint`, 서비스 워커 자동 업데이트, GPU 모션.

## 인덱스 데이터 형식

`manifest.json`

```jsonc
{
  "schema": 1, "app": "mocha-gallery-pwa", "version": "20261225-0826",
  "total": 0, "totalBytes": 0, "totalGB": 0,
  "kinds": { "사진": 0, "움짤": 0, "영상": 0 },
  "dtMin": "…", "dtMax": "…", "v1Count": 0,
  "groups": [{ "g": "…", "slug": "…", "n": 0, "k": {}, "mem": [["…", 0]],
               "cover": "<driveId>", "coverP": "<parentId>",
               "parts": [{ "f": "g_<slug>.json", "n": 0, "b": 0 }] }],
  "featured": [{ "g": "…", "m": "…", "label": "…", "tag": "…", "n": 0, "cover": "…", "coverP": "…" }],
  "collections": [{ "k": "…", "label": "…", "sub": "…", "n": 0, "cover": "…", "coverP": "…", "f": "c_<key>.json" }],
  "sources": [{ "s": "…", "n": 0 }]
}
```

그룹 청크 `g_<slug>.json`: `{"g":"…","p":1,"items":[[id,parent,mem,kind,name,size,dt,ver,col], …]}` — `dt DESC, name ASC` 정렬, 파일당 18MB 이하로 분할.

컬렉션 청크 `c_<key>.json`: 같은 튜플에 10번째로 `grp` 가 붙음.

## 로컬 미리보기

```bash
cd mocha-gallery
python3 -m http.server 8000
# Chrome(데스크톱)에서 http://localhost:8000 열기 → 설정에서 Google Cloud 자바스크립트 원본에 http://localhost:8000 추가
```

`data/` 폴더를 이 디렉터리에 두면 설정에서 **로컬 data/ 모드**로도 인덱스를 읽을 수 있어요(비공개 호스팅 전용).
