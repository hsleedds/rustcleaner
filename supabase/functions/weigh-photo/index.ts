// 러스트 클리너 2단계: 기구 사진 → 무게 자동 인식 (관리자 전용으로 먼저 연결)
// 비밀 키는 코드에 넣지 않는다. Supabase 대시보드 → Edge Functions → Secrets 에
//   ANTHROPIC_API_KEY 를 넣는다. (대화·저장소에 키를 적지 말 것)
// 배포: supabase functions deploy weigh-photo   (로그인한 사용자만 부를 수 있음: JWT 확인 켜 둠)

const MODEL = Deno.env.get("WEIGH_MODEL") ?? "claude-sonnet-5-5";
const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PROMPT = `사진 속 운동 기구의 무게를 계산하세요. 기구 종류(barbell|dumbbell|machine)를 정하고,
바벨이면 한쪽 원판을 안쪽부터 나열(색과 표시 숫자 근거), 덤벨이면 표시 숫자, 머신이면 핀 위치·칸 수를 적으세요.
확실하지 않으면 confidence를 낮게 주고 이유를 note에 짧은 한국어로. 반드시 아래 JSON 하나만 출력:
{"equipment":"barbell|dumbbell|machine","unit":"kg|lb","bar":number|null,"platesPerSide":[number],"perHand":number|null,
 "machine":{"pin":number|null,"perPlate":number|null,"plates":number|null}|null,"totalKg":number|null,"confidence":0..1,"note":"..."}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return new Response("POST only", { status: 405, headers: CORS });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "서버에 키가 아직 없어요(Secrets 설정 필요)" }, 503);

  let body: { image?: string; mediaType?: string; hint?: string };
  try { body = await req.json(); } catch { return json({ error: "잘못된 요청" }, 400); }
  const image = (body.image ?? "").replace(/^data:[^,]+,/, "");
  if (!image || image.length > 7_000_000) return json({ error: "사진이 없거나 너무 커요" }, 400);

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL, max_tokens: 600,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: body.mediaType ?? "image/jpeg", data: image } },
        { type: "text", text: PROMPT + (body.hint ? `\n사용자 힌트: ${String(body.hint).slice(0, 200)}` : "") },
      ] }],
    }),
  });
  if (!r.ok) return json({ error: "인식 서버 오류", status: r.status }, 502);
  const data = await r.json();
  const text = (data.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
  const m = text.match(/\{[\s\S]*\}/);
  try { return json(JSON.parse(m ? m[0] : text)); }
  catch { return json({ error: "결과를 읽지 못했어요", raw: text.slice(0, 500) }, 502); }
});

function json(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
}
