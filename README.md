# 러스트 클리너 (Rust Cleaner)

**Shake off the rust.** 맨몸운동 템포·자세 코치 웹앱 (1단계, 관리자 시험판)

> 러프 클리너·Roundcast와 저장소·도메인·Supabase·키를 모두 따로 씁니다.
> 공개 저장소입니다. **비밀 키는 절대 올리지 않습니다.**

## 구조
```
index.html            화면 틀
manifest.webmanifest  홈 화면 추가용 정보
icon-180/192/512.png  앱 아이콘 (엠블럼)
emblem.png, wordmark.png, logo-wide.png  로고
css/app.css           공통 스타일
js/app.js             경로·첫 화면·촬영·결과·공유·설정
js/sound.js           소리·화면 색·진동·화면 꺼짐 방지
js/store.js           폰 안 저장소(IndexedDB 'rustcleaner')
js/analysis.js        자동 세기(무게중심 골짜기·봉우리) + 실시간 준비 안내
js/draw.js            선·각도·몸 일직선·코치 펜/메모
js/compare.js         두 영상 비교(1회 바닥 기준)
js/tempo.js           3구간 템포 박자 소리
js/timers.js          운동 타이머(20·10 인터벌·EMOM·AMRAP 등)
js/tools.js (+weigh)  일지·최고 기록·계산기·무게 사진·리더보드
CONTRACT.md           모듈 규약
supabase/             2단계(서버) 준비물 — 1단계 앱은 아직 사용 안 함
```

## 실행
빌드가 없습니다. GitHub Pages(main 브랜치, / root)로 바로 열립니다. **https** 주소여야 카메라가 켜집니다.

## 관리자 모드
처음에는 「곧 만나요」 화면만 보입니다. 화면 아래 **「버전 1.0」 글자를 빠르게 5번** 누르면 관리자 모드가 켜집니다.
끄기: 설정 → 「관리자 모드 끄기」.

## 비밀 키
저장소·코드·대화에 키를 넣지 않습니다. 2단계 키는 **Supabase 대시보드 → Edge Functions → Secrets** 에만 넣습니다.
