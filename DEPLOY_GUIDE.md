# 모카 갤러리 PWA — 배포 & Google Cloud OAuth 설정 가이드

처음 한 번만 따라 하면 돼요. 순서는 **① GitHub Pages 배포 → ② Google Cloud OAuth 클라이언트 ID 만들기 → ③ 비공개 인덱스를 드라이브 `모카/앱인덱스` 에 올리기 → ④ 설치**예요.

---

## ① GitHub Pages 배포 (공개 저장소 = 앱 셸만)

공개 저장소에는 **앱 셸만** 올려요. `data/` 폴더(개인 목록)는 **절대 올리지 마세요.**

```
kidmipk0001/mocha-gallery   (public, main 브랜치 / 루트)
├─ index.html
├─ app.css
├─ app.js
├─ sw.js
├─ manifest.webmanifest
├─ icon-192.png
├─ icon-512.png
├─ .nojekyll
├─ README.md
└─ DEPLOY_GUIDE.md
```

1. 저장소 `main` 브랜치에 위 파일만 push (또는 GitHub 웹에서 **Add file → Upload files**).
2. 저장소 → **Settings → Pages** → *Build and deployment* → Source: **Deploy from a branch** → Branch: **main** / 폴더: **/ (root)** → **Save**.
3. 1~2분 뒤 배포 주소가 나와요: `https://<GitHub아이디>.github.io/mocha-gallery/`
   (이 저장소 기준: `https://kidmipk0001.github.io/mocha-gallery/`)

> push 전에 `git ls-files` 또는 `grep -rn "AIza\|apps.googleusercontent\|@gmail.com\|data/" .` 로 개인 정보·`data/` 가 없는지 꼭 확인하세요.

---

## ② Google Cloud OAuth 클라이언트 ID 만들기 (1회, 약 3분)

브라우저에서 [Google Cloud 콘솔](https://console.cloud.google.com/) 에 접속해요.

1. **프로젝트 만들기** — 위쪽 프로젝트 선택 → *새 프로젝트* → 이름 예: `mocha-gallery` → 만들기.
2. **Google Drive API 사용 설정** — *API 및 서비스 → 라이브러리* → `Google Drive API` 검색 → **사용 설정**.
3. **OAuth 동의 화면** — *API 및 서비스 → OAuth 동의 화면* (또는 *Google Auth Platform → 시작하기*)
   - 앱 이름: `모카 갤러리`, 지원 이메일: 내 이메일, 대상: **외부(External)** → 저장
   - **테스트 사용자(Test users)** 에 **로그인할 내 Google 이메일을 추가** ← 이걸 빼먹으면 403 `access_denied` 가 나요.
   - (선택) 게시 상태는 *테스트* 그대로 두어도 됩니다. 본인 계정만 쓰니까요. 단, 테스트 모드의 재동의 유효기간(보통 7일)이 지나면 다시 로그인을 요청할 수 있어요.
4. **OAuth 클라이언트 ID 만들기** — *API 및 서비스 → 사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID*
   - 애플리케이션 유형: **웹 애플리케이션**
   - 이름: `모카 갤러리 PWA`
   - **승인된 자바스크립트 원본** → *URI 추가* → **경로 없이 origin만** 입력:
     ```
     https://<GitHub아이디>.github.io
     ```
     예: `https://kidmipk0001.github.io` (끝에 `/` 나 `/mocha-gallery/` 를 붙이지 않아요!)
   - 로컬 PC에서 미리 볼 거면 `http://localhost:8000` 도 함께 추가.
   - **만들기** → 나오는 `xxxx-xxxx.apps.googleusercontent.com` 값을 복사.
   - 리디렉션 URI 는 필요 없어요 (토큰 클라이언트 = 브라우저에서 바로 access token 발급).

> 앱의 **설정 시트**에도 같은 4단계 안내와 "승인된 자바스크립트 원본" 원터치 복사 버튼이 있어요.
> 클라이언트 ID 는 비밀번호가 아니며, 앱 셸 코드에는 하드코딩하지 않고 실행 중인 기기의 `localStorage` 에만 저장돼요.

---

## ③ 비공개 인덱스 — Google Drive `모카/앱인덱스`

인덱스(사진 목록)는 공개 저장소가 아니라 **내 구글 드라이브의 비공개 폴더**에 둬요.

```
모카/앱인덱스/
├─ manifest.json
├─ g_<그룹슬러그>.json      (그룹이 18MB를 넘으면 g_<slug>-p2.json … 로 분할)
└─ c_<컬렉션키>.json        (가요대전 DAY1, 보물창고, 직접제작 v2 등 이벤트/버전 컬렉션)
```

- 로그인 후 앱이 드라이브 전체에서 이름이 **`앱인덱스`** 인 폴더를 찾고, 그 안의 `manifest.json` 존재를 확인해 자동 선택해요. (공유 드라이브 포함 조회)
- 폴더가 여러 개거나 자동 감지를 못 하면: 앱 **설정 → 비공개 인덱스 → 인덱스 폴더 ID** 에 폴더 ID 를 직접 넣으면 돼요. (드라이브 폴더 URL `drive.google.com/drive/folders/<여기>` 값)
- 앱을 처음 열 때 `manifest.json` + 보고 있는 그룹 청크만 내려받아 **IndexedDB 에 캐시**해요. 두 번째부터는 즉시 열려요.
- 인덱스를 갱신할 때: `data/` 를 새로 만들어 Drive `모카/앱인덱스` 에 같은 이름으로 덮어쓰기 업로드 → `manifest.json` 의 `version` 값이 바뀌면 앱이 오래된 캐시를 자동 폐기해요. (설정 → 캐시 비우기 로 강제 초기화도 가능)

### 인덱스 다시 만드는 방법 (운영 메모)

`/workspace/work/pwa_export_gallery.py` 스크립트가 SQLite 인덱스(`mocha_gallery_index.db`)를 `data/` 로 내보내요.
새로 만든 뒤 나온 `data/` 의 파일들(`manifest.json`, `g_*.json`, `c_*.json`)을 Drive `모카/앱인덱스` 에 업로드하면 끝.

---

## ④ Android Chrome에서 설치

1. Chrome 에서 `https://kidmipk0001.github.io/mocha-gallery/` 열기
2. **설정(⚙) → OAuth 클라이언트 ID** 붙여넣기 → 저장 → **Google 로그인** → 계정 선택 → `drive.readonly` 허용
   - "Google에서 확인하지 않은 앱" 경고가 나오면 *고급 → (앱 이름)으로 이동 → 계속* (테스트 사용자 본인 계정)
3. 사진이 뜨면 오른쪽 위 **⋮ → 홈 화면에 추가** → `모카 갤러리` 앱이 생겨요. (설정 시트의 "앱으로 설치" 버튼이 보이면 그걸 눌러도 돼요)

### 사용 팁

- **여러 장 저장**: `선택` → 사진 고르기 → `저장`. 처음 한 번 Chrome 이 *"여러 파일 다운로드 허용"* 을 물으면 **[허용]**. 파일은 `Download/` 에 원본 이름 그대로 저장돼요 (ZIP 아님 → 삼성 갤러리 자동 표시).
- **여러 장을 폴더로**: Chrome 이 `showDirectoryPicker` 를 지원하면 선택 바에 `폴더` 버튼이 생겨요. 폴더를 고르면 그 안에 바로 써요.
- **HD**: 라이트박스의 `HD` 버튼으로 1600px ↔ 2048px 원터치 전환.
- **진짜 움짤/영상**: 움짤·영상은 원본을 통째로 받아 재생해요. 80MB 가 넘는 영상은 용량을 아끼도록 드라이브 열기로 안내해요.
- **v1 구형**: 기본 숨김. 필터 덱의 `v1 숨김` 을 끄면 보여요.

---

## 문제 해결

| 증상 | 원인 / 해결 |
| --- | --- |
| 로그인 창에서 `403 access_denied` / `invalid_client` | OAuth 동의 화면 **테스트 사용자**에 내 이메일이 있는지, 클라이언트 ID 가 맞는지, **승인된 자바스크립트 원본**이 `https://<아이디>.github.io` (경로 없이)인지 확인. 방금 추가했으면 5분 기다렸다가 다시. |
| "`앱인덱스` 폴더를 찾지 못했어요" | 드라이브에 `앱인덱스` 폴더와 그 안의 `manifest.json` 이 있는지 확인. 공유 드라이브라면 계정이 멤버인지 확인. 그래도 안 되면 설정 → 인덱스 폴더 ID 직접 입력. |
| 사진이 회색 "불러오기 대기" | 드라이브 접근 권한 만료(다시 로그인) 또는 네트워크 문제. 설정 → 인덱스 새로고침 / 캐시 비우기. |
| 여러 장 저장 시 첫 파일만 저장됨 | Chrome 주소창 왼쪽 사이트 설정 → **자동 다운로드 / 여러 파일 다운로드 허용**을 꺼 주세요. |
| 글자가 옛 버전 그대로 | 서비스 워커 캐시. Chrome 을 완전히 종료 후 다시 열거나 설정 → 캐시 비우기. |
| 세션 만료 | access token 은 약 1시간 유효예요. 게이트의 **Google 로그인**을 한 번 누르면 바로 이어져요. |

---

## 보안 메모

- 요청 권한은 `https://www.googleapis.com/auth/drive.readonly` **하나뿐**이에요 (읽기 전용, 수정·삭제·공유 불가).
- access token 은 **메모리 + sessionStorage**(탭을 닫으면 삭제)에만 보관하고 어떤 서버로도 보내지 않아요.
- 앱 셸은 정적 파일이라 서버가 없어요. 모든 요청은 브라우저에서 Google API(`www.googleapis.com`, `lh3.googleusercontent.com`)로 직접 가요.
- 공개 저장소에는 개인 자료가 0: 목록·썸네일 주소·원본은 오직 **내 계정의 OAuth 토큰**이 있어야 받을 수 있어요.
- 하트·대표사진·설정 값은 이 기기의 `localStorage`, 인덱스 청크·썸네일 주소는 이 기기의 `IndexedDB` 에만 있어요. (설정 → 캐시 비우기로 삭제)
