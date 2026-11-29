# 러스트 클리너 — 모듈 규약 (CONTRACT.md)

웹앱, 빌드 없음, ES 모듈(`<script type="module">`), 외부 라이브러리·CDN 없음.
대상: 폴드8 펼침(884×1104), 폴드8 접음(390 너비), 아이폰 사파리(393×852).
모든 화면 문구는 한국어. 의료 표현(교정·치료·재활 효과) 금지.

## 공통 디자인 변수 (css/app.css 에 정의, 모듈은 var()로만 사용)
--bg:#161616 --panel:#202020 --panel2:#2a2a2a --line:#3a3a3a
--text:#f3eee8 --dim:#a8a19a --accent:#d0642a (녹 주황) --accent-ink:#1a0e06
--go:#4cc38a (운동/초록) --rest:#4f8fe8 (휴식/파랑) --last:#f0a030 (마지막 10초/주황) --bad:#ef6f5e
--ph-down:#d0642a --ph-hold:#f2c14e --ph-up:#4cc38a
--r:14px --font:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif
버튼 최소 높이 44px, 글자 16px 이상(입력칸 16px — 아이폰 확대 방지).
모듈 CSS는 접두사 붙여 `<style id="...">`로 한 번만 주입.

## js/sound.js (관리자 작성 — 공용)
- `unlockAudio(): Promise<void>` 첫 화면 탭에서 호출. AudioContext 생성·재개.
- `isUnlocked(): boolean`
- `beep({freq=880, dur=0.12, vol=0.5, type='sine', at=0})` at = 지금부터 몇 초 뒤
- `cue(name, at=0)` 이름: 'tick' 'go' 'rest' 'half' 'last' 'done' 'down' 'hold' 'up' 'count'
- `flash(color, ms=180)` 화면 전체 색 번쩍(아이폰 신호)
- `vibrate(pattern)` 안드로이드만, 아이폰은 아무것도 안 함
- `canVibrate: boolean`
- `keepAwake(on: boolean)` 화면 꺼짐 방지(Wake Lock, 없으면 무시)
- `now(): number` AudioContext 시각(초)

## js/store.js (관리자 작성)
DB 'rustcleaner'. 저장소: videos, logs, kv
- 영상: `newId() putVideo(rec) getVideo(id) listVideos() deleteVideo(id) updateVideo(id,patch) urlFor(rec) askPersist() usage()`
- 영상 레코드: `{id, blob, exercise:'squat'|'pushup'|'lunge'|'plank', date:'YYYY-MM-DD', view:'side'|'front', memo, reps:[{start,bottom,end,down,hold,up,side:'L'|'R'|null}], holdSec, plank:{sag:number|null}, shapes:[], coachNote:'', createdAt, updatedAt, trim:{start,end}|null}`
- 일지: `putLog(rec) listLogs() deleteLog(id)` 레코드 `{id, date, title, mode, scoreType:'time'|'rounds'|'load'|'reps', score:{sec?,rounds?,reps?,kg?}, rx:true|false, rpe:1..10|null, note, movements:[{name, reps?, kg?}] , benchmark?:string}`
- 키값: `getKV(key, def) setKV(key, val)` (PR 보드, 리더보드, 설정 등)

## js/analysis.js (서브에이전트 B)
러프 클리너 analysis.js의 움직임 곡선(배경 중앙값 + 움직이는 픽셀 무게중심)을 재사용. 타구음 분석 삭제.
- `analyzeReps(src: Blob|string, {exercise, view='side', start=null, end=null, firstSide='L', onProgress}) → Promise<Result>`
  Result = `{reps:[{start,bottom,end,down,hold,up,side}], holdSec:number|null, plank:{holdSec, steadiness:0..1}|null, curve:{t:[],y:[]}, notes:[문장], fpsGuess, duration}`
  - 무게중심 y(위아래)의 골짜기·봉우리로 1회 = 위→아래→위. down=내려가기 초, hold=바닥 멈춤 초, up=올라가기 초.
  - 런지는 번갈아 side 'L'/'R' (firstSide부터).
  - 플랭크는 reps 빈 배열, holdSec = 큰 움직임 없이 버틴 시간.
  - 영상을 자르지 않는다. start/end는 사용자가 고른 구간일 때만 들어옴.
- `createLiveWatcher(videoEl, {exercise, onReady(bool, msg), onRep(rep, count)}) → {stop()}`
  카메라 미리보기 위에서: 움직이는 몸 영역이 화면 위·아래 가장자리에 닿지 않고 높이 30% 이상이면 onReady(true,'준비됐어요'). 실시간 반복 세기(onRep).
- `formatRep(rep) → '내려가기 2.8초 · 멈춤 0.4초 · 올라가기 1.1초'`
- `summarize(reps) → {count, avg:{down,hold,up}, left, right}`

## js/draw.js (서브에이전트 C)
- `createDrawLayer(container, video, {shapes=[], mode='member'|'coach', onChange}) → {setTool(name), undo(), clear(), getShapes(), destroy()}`
  도구: 'line' 선, 'angle' 세 점 각도(무릎·엉덩이), 'body' 세 점 일직선 판정(어깨·엉덩이·발목 → 처짐/솟음 %), 'pen' 자유 그리기(코치), 'text' 메모(코치)
  모양 좌표는 영상 기준 0..1 비율, 시각 t 포함.
- `judgeBodyLine(a,b,c) → {devPct, verdict:'일직선이에요'|'엉덩이가 조금 처졌어요'|'엉덩이가 많이 처졌어요'|'엉덩이가 조금 솟았어요'|'엉덩이가 많이 솟았어요'}`
- `angleDeg(a,b,c)`

## js/compare.js (서브에이전트 C)
- `mountCompare(root, {a, b, mode='side'|'overlay'})`  a,b = `{url, label, reps}`
  기준 맞추기: 「1회째 가장 낮은 지점」(reps[0].bottom). 없으면 처음부터. 겹쳐 보기 투명도 슬라이더, 같이 재생·느리게·한 장면씩.

## js/tempo.js (서브에이전트 D)
- `mountTempo(root, {})` 3구간 박자: 내려가기·멈춤·올라가기(+선택 위 멈춤). 「3-1-1」「2-0-1」「4-2-1」「3-1-1-1」 고르기 + 직접 입력, 횟수(기본 10), 세트 사이 쉬는 시간. sound.js 사용. 구간마다 화면 색(--ph-*) + 큰 글자 「내려가기」「멈춤」「올라가기」, 남은 횟수. 아이폰은 진동 옵션 숨김.

## js/timers.js (서브에이전트 E)
- `mountTimers(root, {onSaveLog(logDraft), getLiveWatcher})`
  방식: 20·10 인터벌, EMOM, AMRAP, 기록 재기(For Time+제한 시간), 내 맘대로 인터벌, 스테이션 순환, 사다리·피라미드, 매분 하나씩 더, 스톱워치, 카운트다운.
  「크로스핏」「머프」 등 남의 상표·고유 운동 이름 금지. 「타바타」는 설명 문장에만 「타바타 방식」.
  실행 화면: 남은 시간 아주 크게, 「라운드 3 / 8」, 바탕색 운동 초록/휴식 파랑/마지막 10초 주황, 화면 탭 = 라운드 +1, 아래 [일시정지][건너뛰기][끝내기], 오른쪽 위 「자동 세기 켜기」(카메라 → analysis.createLiveWatcher). 3·2·1 신호, 절반 알림, 마지막 10초.
  「수업 화면」 보기 버튼: 폴드 펼침·태블릿용 큰 숫자 + 스테이션 이름.
  끝나면 「수고했어요! …」 + [일지에 저장][보내기].

## js/tools.js (서브에이전트 F)
- `mountRecords(root, {plan:'free'|'plus'|'coach'})` 위쪽 탭 [일지][최고 기록][계산기][무게 사진][리더보드][준비·정리]
  - 일지: store logs 목록·추가·삭제. 점수 형식 4가지, Rx/줄여서, RPE.
  - 최고 기록: 종목별 최고 무게/횟수/시간, 새 기록 축하.
  - 계산기: 1RM(Epley·Brzycki 평균), % 무게표(50~100%), 원판 계산기(바 20/15/10kg, kg↔lb), 단위 변환.
  - 무게 사진: 사진 찍기/고르기 → 기구 종류 [바벨][덤벨][머신] →
     바벨: 사진 위 원판을 한쪽만 탭 → 탭한 곳 색으로 원판 추정(국제 색 규격: 빨강25 파랑20 노랑15 초록10 흰5, 작은 원판은 숫자 직접) 확인 버튼으로 고침 → 「바 20kg + 한쪽 원판 × 2 = 총 OOkg」
     덤벨: 숫자 입력 칸 + 한 손/양손 → 총 무게
     머신: 무게판 칸 수 탭 또는 핀 위치 번호 × 칸당 무게 + 기본 무게
     자동 인식(AI)은 2단계(서버)라 「곧 자동 인식」 표시만.
  - 자체 기준 운동 목록(우리가 지은 이름): 「1분 버피 테스트」「21-15-9 스쿼트·푸시업」「5분 최대 런지」「플랭크 최대 버티기」「100회 맨몸 사다리」
  - 리더보드: 폰 안에서만, 코치가 이름·점수 입력, 기준 운동별 순위.
  - 준비·정리운동 순서표(타이머로 바로 시작 버튼 → location.hash='#/timer?preset=warmup').

## 화면 경로 (app.js, 관리자 작성)
#/ 홈 · #/shoot 촬영 · #/import 불러오기 · #/v/:id 결과 · #/pose/:id 자세 보기 · #/compare 비교 · #/tempo 템포 · #/timer 타이머 · #/records 기록 · #/lib 영상함 · #/settings 설정
관리자 모드: 설정 맨 아래 「버전 1.0」 5번 연속 탭. 꺼져 있으면 「곧 만나요」만 보임. localStorage 'rc.admin'='1'.
