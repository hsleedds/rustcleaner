# 시험 도구 (러스트 클리너)
- shot.mjs: 세 화면 크기(폴드 펼침 884×1104 · 폴드 접음 390 · 아이폰 393×852)로 화면을 찍음. `node shot.mjs <앱 폴더> <출력 폴더> '#/,#/timer'`
- flow.mjs: 불러오기 → 자동 세기 → 자세 보기 → 타이머 흐름 시험.
- light.mjs: 밝은 모드 시안 촬영. app-light-mockup.css = 시안용 색(밝은 모드 확정 전).
- 시험 영상 만들기(스쿼트 흉내, 16초에 5번):
  `ffmpeg -f lavfi -i "color=c=gray:s=360x640:d=16:r=30" -f lavfi -i "color=c=white:s=80x260:d=16:r=30" -filter_complex "[0][1]overlay=x=140:y='120+150*(1-cos(2*PI*t/3))/2'" -c:v libx264 -pix_fmt yuv420p squat.mp4`
- 경로는 시험한 작업 공간 기준이라 쓰기 전에 맞춰 고칠 것. playwright·크롬 필요.
