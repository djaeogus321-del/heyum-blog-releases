// ============================================================================
// 헤엄 오픈마켓 · 새 주문 ntfy 알림 (Supabase Edge Function)
//
// pg_net 대신 이 함수를 쓰려면:
//   1) supabase secrets set NTFY_TOPIC=원하는-주제
//   2) supabase functions deploy notify-order --no-verify-jwt
//   3) Database → Webhooks → Create hook
//        table: orders / event: INSERT / type: Supabase Edge Function
//        function: notify-order
//   (JWT 검증을 끄는 대신, 아래에서 WEBHOOK_SECRET 을 확인합니다.)
//
// 필요한 환경변수
//   NTFY_TOPIC      : ntfy 주제 이름 (예: heyum-orders-8f3k)
//   WEBHOOK_SECRET  : (선택) 웹훅 호출 시 x-webhook-secret 헤더 값
// ============================================================================

const NTFY_BASE = 'https://ntfy.sh';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const expected = Deno.env.get('WEBHOOK_SECRET');
  if (expected && req.headers.get('x-webhook-secret') !== expected) {
    return new Response('Forbidden', { status: 403 });
  }

  const topic = Deno.env.get('NTFY_TOPIC');
  if (!topic) {
    return new Response(JSON.stringify({ ok: false, error: 'NTFY_TOPIC 미설정' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  // Supabase Database Webhook 은 { type, table, record } 형태로 보냅니다.
  const record = (body.record ?? body) as {
    order_no?: string;
    name?: string;
    total?: number;
    items?: Array<{ name: string; option: string; qty: number }>;
  };

  const items = (record.items ?? [])
    .map((i) => `${i.name}(${i.option}) ×${i.qty}`)
    .join(', ');

  const message = [
    record.name ?? '',
    record.total ? `${Number(record.total).toLocaleString('ko-KR')}원` : '',
    items,
  ].filter(Boolean).join(' · ');

  const res = await fetch(`${NTFY_BASE}/${encodeURIComponent(topic)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Title': encodeURIComponent('새 주문 ' + (record.order_no ?? '')),
      'Tags': 'shopping_cart',
      'Priority': '5',
    },
    body: message,
  });

  return new Response(JSON.stringify({ ok: res.ok, status: res.status }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
