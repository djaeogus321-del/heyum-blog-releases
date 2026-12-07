# 헤엄 오픈마켓 · 비회원 주문 (미리보기)

계좌이체만으로 주문하는 비회원 몰입니다. 상품은 **티테이블 · 원형 테이블 매트 · 살롱 운영 풀 키트** 3종입니다.

- 미리보기 : `https://djaeogus321-del.github.io/heyum-blog-releases/open-mall-preview/`
- 기존 몰(`/open-mall/`)은 그대로 두었습니다. 이 미리보기를 확인하고 "적용"이라고 하시면 그때 옮깁니다.

## 지금 동작하는 것

| 구분 | 내용 |
|---|---|
| 상품 | 티테이블 25,000원 / 원형 테이블 매트 60~160cm 9종 18,000~38,000원 / 살롱 운영 풀 키트 19,900원 |
| 가격 표기 | 부가세 포함, 취소선·"저렴" 문구 없음, `word-break: keep-all` |
| 담기 | `+ 담기` → 담은 뒤 `담기 N개` |
| 배송비 | 실물 상품은 금액과 무관하게 3,500원 · 제주는 금액과 무관하게 3,000원 추가(총 6,500원). 주소에 ‘제주’ 또는 우편번호 63000~63644일 때 적용. 디지털 상품만 주문하면 0원 |
| 배송비 안내 | 하단 고정 장바구니 바에 "배송비 3,500원 · 제주도는 주문서에서 +3,000원" 표기 (무료배송 진행바 없음) |
| 결제 | 국민은행 704902-00-046072 / 예금주 엄대현 · 계좌 복사 버튼 |
| 입금자명 | 일반 입금자명만 입력, 주문자와 다르면 빨간 강조 안내 (꼬리표 없음) |
| 입금 마감 | “오후 2시 30분까지 입금 확인 시 당일 출고”, “당일 밤 12시 미입금 시 자동 취소” |
| 증빙 | 현금영수증(휴대폰·사업자번호) / 세금계산서(사업자번호·이메일) + 사업자등록증 첨부 |
| 주문번호 | `YYMMDD-0001` |
| 조회 | 주문번호 + 연락처 |
| 자동 취소 | 브라우저 계산(조회 시 취소 표시) + Supabase `pg_cron` 5분 주기 실제 취소 |
| 알림 | 새 주문 시 ntfy 푸시 (Supabase 연결 시) |
| 보안 | 테이블 직접 접근 차단(RLS), RPC로만 주문·조회, 사업자등록증은 비공개 버킷 |

## Supabase 연결 (5분)

1. https://supabase.com → **New project** → 이름·비밀번호 입력 → 생성
2. 좌측 **SQL Editor** → `supabase/schema.sql` 전체를 붙여넣고 **Run**
   - 상품·설정·주문 테이블, `place_order`, `get_guest_order`, 자동 취소 크론이 한 번에 만들어집니다.
3. 좌측 **Project Settings → API** 에서 두 값을 복사
   - `Project URL`
   - `anon public` 키
4. `index.html` 위쪽 `const SUPABASE = { url: '', anonKey: '' }` 에 붙여넣기 → 저장·배포
5. 확인: 사이트 아래쪽 “운영자 확인·설정 항목”에 **Supabase 연결됨**으로 표시되면 정상입니다.
6. 주문 1건 테스트 → Supabase **Table Editor → orders** 에 행이 쌓이는지 확인

> `service_role` 키와 DB 비밀번호는 절대 `index.html`에 넣지 마세요. 공개해도 되는 것은 `anon` 키뿐이고,
> 테이블 접근은 RLS로 막아 두었습니다.

## ntfy 새 주문 알림

1. 핸드폰에 **ntfy** 앱 설치 → 구독할 주제 이름을 정합니다 (예: `heyum-orders-8f3k`)
2. 앱에서 **+ → 주제 구독** → 같은 이름 입력
3. Supabase **SQL Editor** 에서 한 번 실행
   ```sql
   select vault.create_secret('heyum-orders-8f3k', 'ntfy_topic');
   ```
4. 그다음 주문부터 `https://ntfy.sh/<주제>` 로 푸시가 갑니다 (본문: 주문자 · 금액 · 상품)
5. 갤럭시는 **설정 → 배터리 → ntfy → 제한 없음** 으로 두어야 알림이 늦지 않습니다.

`pg_net` 대신 Edge Function을 쓰려면 `supabase/functions/notify-order/index.ts` 를 배포하고
Database Webhook(orders / INSERT)에 연결하세요. 자세한 명령은 파일 맨 위 주석에 있습니다.

## 자동 취소가 도는 방식

- 주문의 `expires_at` = 주문한 날 **24:00 (Asia/Seoul)**
- `pg_cron` 이 5분마다 `public.cancel_expired_orders()` 실행 → `입금대기` 이면서 시간이 지난 주문을 `취소`로 변경
- 고객이 조회하는 순간에도 `get_guest_order` 가 같은 조건을 먼저 반영하므로 크론을 기다리지 않고 바로 `취소`로 보입니다.

## 파일

```
open-mall-preview/
  index.html                       화면 + 로직 (단일 파일)
  og.png                           공유 미리보기 이미지
  supabase/schema.sql              테이블·RPC·RLS·자동취소 크론·저장소 정책
  supabase/functions/notify-order/index.ts   ntfy 알림 Edge Function
  README.md                        이 문서
```

## 운영자 확인이 필요한 것

- 사업자 정보(상호·사업자등록번호·주소·고객센터·통신판매업 신고번호)와 약관·개인정보처리방침·교환/환불 규정 확정
- Supabase 프로젝트 생성 후 URL·anon 키 입력 (지금은 브라우저 저장 모드)
- ntfy 주제 이름 확정
- 원형 테이블 매트의 해외배송 문구·통관부호 필수 유지 여부
- 입금 확인·출고 처리 화면(관리자)은 이번 범위에 없습니다 — 다음 단계에서 `orders` 테이블 기준으로 만들면 됩니다.
