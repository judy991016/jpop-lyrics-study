# J-Pop Lyrics Study

J-POP 음악 감상과 일본어 학습을 결합한 웹 기반 어학 학습 서비스입니다.
곡 제목으로 가사를 검색하면 줄별 재생 시간, 후리가나, 발음, 한국어 해석, 단어 뜻이 자동으로 만들어지고,
YouTube 영상 재생에 맞춰 가사를 한 줄씩 따라가며 학습할 수 있습니다.

## 화면 구성

| 파일 | 화면 | 기능 |
|---|---|---|
| index.html | 가사 학습 | 추천 J-POP 695곡 목록, 영상 재생 동기화, 학습 모드(전체·절 반복·한 줄 반복), 가리기, 재생 속도, 싱크 보정, 단어 저장 |
| artists.html | 가수별 찾기 | 가수 183명을 가나다·자음별로 찾고 곡 바로 학습 |
| search.html | 곡 검색 | 미리 준비된 695곡 안에서 제목·가수(일본어/한국어)로 검색 |
| vocab.html | 단어·해석 편집 | 단어 뜻·가사 해석 자동 번역 및 직접 수정, 백업 |
| wordbook.html | 내 단어장 | 저장한 단어 목록, 뜻 가리기, 플래시카드 |
| print.html | 단어장 인쇄 | 내 단어장을 A4로 인쇄하거나 PDF로 저장 (곡별·あいうえお순 정렬, 예문 넣기/빼기) |
| check.html | 곡 목록 점검 (관리용) | 695곡의 줄별 시간 정보 유무 확인 |

## 사용 기술

- HTML / CSS / JavaScript (서버 없이 브라우저에서 동작)
- kuromoji.js: 일본어 형태소 분석 (MeCab과 같은 IPA 사전)
- YouTube IFrame Player API: 영상 재생·재생 시간 확인
- MyMemory API: 구글 번역 하루 한도를 다 썼을 때만 쓰는 임시 무료 번역
- LRCLIB API: 줄별 시간이 포함된 공개 가사 데이터베이스
- JMdict: 일본어 사전 (Electronic Dictionary Research and Development Group, CC BY-SA 4.0, jmdict-simplified 변환본). data/dict-ja-en.json
- YouTube Data API v3: 곡에 맞는 영상 자동 찾기 (js/config.js에 키 설정)
- localStorage: 추가한 곡과 내 단어장 저장

## 실행 방법

VS Code의 Live Server로 index.html을 열거나, GitHub Pages로 공개한 주소로 접속합니다.
(파일을 더블클릭해서 열면 사전 파일을 불러오지 못합니다.)

## 저작권 안내

저장소의 data/catalog.json에는 곡 제목과 가수만 들어 있고 가사는 포함되어 있지 않습니다.
실제 곡의 가사는 사용자가 곡을 고를 때 LRCLIB에서 받아와 사용자 브라우저에만 저장됩니다.

## 공개할 때 참고 (API 키 사용량)
- 모든 방문자가 config.js의 키 하나를 같이 씁니다. 구글 번역은 하루 15,000자, YouTube 검색은 하루 약 100번이 전체 한도입니다.
- 한 사람이 다 써 버리지 않도록 브라우저 한 곳당 하루 몫을 나눠 두었습니다 (config.js의 GOOGLE_CHARS_PER_BROWSER = 6,000자, YT_SEARCHES_PER_BROWSER = 20번).
- 몫이나 전체 한도를 다 쓰면 번역은 무료 번역(MyMemory)으로 임시 번역하고, 영상은 'YouTube에서 찾기'로 직접 찾도록 안내합니다. 한도는 미국 태평양 시간 자정(한국 오후 4~5시)에 초기화됩니다.
- 글씨체: M PLUS Rounded 1c, Noto Sans KR (Google Fonts, SIL Open Font License). 주먹밥 캐릭터는 직접 그린 SVG입니다.
