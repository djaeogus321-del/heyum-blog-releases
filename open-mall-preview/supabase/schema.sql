-- ============================================================================
-- 헤엄 오픈마켓 · Supabase 스키마 (2026-12-08, 배송비 무료 기준 제거판)
--  - 상품·설정·주문·주문번호 일련번호
--  - place_order()      : 서버에서 가격·배송비 최종 계산 후 주문 생성 (비회원)
--  - get_guest_order()  : 주문번호 + 연락처로 조회
--  - cancel_expired_orders() : 당일 24:00 미입금 자동 취소 (pg_cron)
--  - notify_new_order() : ntfy 푸시 (pg_net, 주제는 Vault에 보관)
--
--  실행 방법: Supabase 대시보드 → SQL Editor → 이 파일 전체 붙여넣기 → Run
--  먼저 Database → Extensions 에서 pg_cron, pg_net, supabase_vault 가 켜져 있어야 합니다.
--  (이미 켜져 있으면 create extension 문은 그냥 넘어갑니다.)
--  주의: service_role 키·DB 비밀번호는 어디에도 저장하지 않습니다.
--        이 파일은 anon(공개) 키로만 호출되며, 테이블 직접 접근은 RLS로 막습니다.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists supabase_vault;

-- ── 1. 상품 ────────────────────────────────────────────────────────────────
create table if not exists public.products (
  id          text primary key,
  name        text not null,
  category    text not null default '',
  type        text not null check (type in ('physical','digital')),
  price       integer not null check (price >= 0),      -- 부가세 포함
  customs     boolean not null default false,           -- 개인통관고유부호 필요
  active      boolean not null default true,
  sort_order  integer not null default 0,
  options     jsonb not null default '[]'::jsonb,       -- [{"id":"60","label":"60cm","price":18000}]
  updated_at  timestamptz not null default now()
);

insert into public.products (id, name, category, type, price, customs, sort_order, options) values
  ('table', '8차 공구로 검증된 미용실 티테이블', '미용실 가구', 'physical', 25000, false, 1,
   '[{"id":"basic","label":"기본 구성","price":25000}]'::jsonb),
  ('mat-round', '방수·방오 원형 테이블 매트', '테이블 매트', 'physical', 18000, true, 2,
   '[{"id":"60","label":"60cm","price":18000},
     {"id":"70","label":"70cm","price":19000},
     {"id":"80","label":"80cm","price":20000},
     {"id":"100","label":"100cm","price":24000},
     {"id":"110","label":"110cm","price":26000},
     {"id":"120","label":"120cm","price":28000},
     {"id":"130","label":"130cm","price":30000},
     {"id":"140","label":"140cm","price":32000},
     {"id":"160","label":"160cm","price":38000}]'::jsonb),
  ('salon-kit', '살롱 운영 풀 키트 (디지털 전자책)', '디지털', 'digital', 19900, false, 3,
   '[{"id":"full","label":"풀 키트","price":19900}]'::jsonb),
  -- 2027 전자책 2종: 화면은 첫 로드 36시간 동안 18,900원, 이후 48시간 29,900원, 그 뒤 상시 할인 39,900원입니다.
  -- 아래 가격은 1차 얼리버드(18,900) 기준입니다. 단계가 바뀌면 맨 아래 '가격 단계 전환' SQL을 실행해
  -- 서버 가격도 맞춰 주세요. (서버는 시간에 따른 가격 전환을 스스로 하지 않습니다)
  ('ebook-salon', '[원장·디자이너용] 검색이, 예약이 되는 미용실 블로그 (2027 실전판 · 55쪽)', '전자책 · 미용실', 'digital', 18900, false, 4,
   '[{"id":"full","label":"본문 PDF 55쪽 + 실전자료 21종","price":18900}]'::jsonb),
  ('ebook-blogger', '[개인 블로그·N잡용] 블로그 실전 마스터 2027 (52쪽)', '전자책 · 블로그', 'digital', 18900, false, 5,
   '[{"id":"full","label":"본문 PDF 52쪽 + 부록 3종","price":18900}]'::jsonb)
on conflict (id) do update
  set name = excluded.name, category = excluded.category, type = excluded.type,
      price = excluded.price, customs = excluded.customs, sort_order = excluded.sort_order,
      options = excluded.options, updated_at = now();

-- ── 1-b. 가격 단계 전환 (해당 단계가 끝나는 시점에 한 번씩 실행) ──────────────
-- 1차(36시간) → 2차:  set price = 29900,  options ... 'price', 29900
-- 2차(84시간) → 상시:  set price = 39900,  options ... 'price', 39900
-- 아래는 예시(29,900원으로 올릴 때). 39,900원도 같은 방식으로 숫자만 바꿔서 실행합니다.
-- update public.products
--    set price = 29900,
--        options = jsonb_build_array(jsonb_build_object(
--          'id', options->0->>'id', 'label', options->0->>'label', 'price', 29900)),
--        updated_at = now()
--  where id in ('ebook-salon','ebook-blogger');

-- ── 2. 상점 설정 (계좌·배송비) ─────────────────────────────────────────────
create table if not exists public.shop_settings (
  id              integer primary key default 1 check (id = 1),
  bank            text not null default '국민은행',
  account_no      text not null default '704902-00-046072',
  account_holder  text not null default '엄대현',
  shipping_fee    integer not null default 3500,   -- 실물 상품 기본 배송비 (금액과 무관)
  jeju_extra      integer not null default 3000,   -- 제주도 추가 배송비
  updated_at      timestamptz not null default now()
);
insert into public.shop_settings (id) values (1) on conflict (id) do nothing;

-- 이전 버전(70,000원 이상 무료 · 제주 100,000원 이상 무료)에서 올라온 경우 무료 기준 컬럼을 정리합니다.
-- (create table if not exists 로는 기존 컬럼이 지워지지 않으므로 따로 둡니다.)
alter table public.shop_settings drop column if exists free_over;
alter table public.shop_settings drop column if exists jeju_free_over;

-- ── 3. 주문 ────────────────────────────────────────────────────────────────
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  order_no      text not null unique,                      -- YYMMDD-0001
  created_at    timestamptz not null default now(),
  status        text not null default '입금대기'
                check (status in ('입금대기','입금확인','출고완료','취소')),
  name          text not null,
  phone         text not null,
  email         text,
  zip           text,
  address       text,
  depositor     text not null,
  evidence      jsonb not null default '{}'::jsonb,        -- {type, phone, biz_no, email, file_name, file_path}
  memo          text,
  customs_id    text,
  overseas_agree boolean not null default false,
  items         jsonb not null,                            -- [{pid,name,option,qty,unit,line_total}]
  items_total   integer not null,
  shipping      integer not null,
  jeju          boolean not null default false,
  total         integer not null,
  expires_at    timestamptz not null,
  confirmed_at  timestamptz,
  shipped_at    timestamptz,
  courier       text,
  tracking_no   text,
  cancelled_at  timestamptz,
  cancel_reason text,
  source        text not null default 'web'
);
create index if not exists orders_phone_idx on public.orders (phone);
create index if not exists orders_status_idx on public.orders (status, expires_at);

-- 날짜별 주문번호 일련번호
create table if not exists public.order_counters (
  day      text primary key,      -- YYMMDD
  last_no  integer not null default 0
);

-- ── 4. RLS: 테이블 직접 접근 차단, 함수(RPC)로만 ──────────────────────────
alter table public.products       enable row level security;
alter table public.orders         enable row level security;
alter table public.shop_settings  enable row level security;
alter table public.order_counters enable row level security;

drop policy if exists products_read on public.products;
create policy products_read on public.products for select using (active);

-- orders / settings / counters 는 정책을 만들지 않습니다 → anon 접근 전면 차단

-- ── 5. ntfy 새 주문 알림 ───────────────────────────────────────────────────
-- Vault 에 주제를 저장합니다. (SQL Editor에서 한 번만)
--   select vault.create_secret('your-topic-name', 'ntfy_topic');
create or replace function public.notify_new_order(p_msg text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_topic text;
begin
  select decrypted_secret into v_topic
    from vault.decrypted_secrets where name = 'ntfy_topic' limit 1;

  if v_topic is null or length(v_topic) = 0 then
    return;   -- 주제 미설정 → 조용히 건너뜀
  end if;

  perform net.http_post(
    url     := 'https://ntfy.sh',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body    := jsonb_build_object(
                 'topic',    v_topic,
                 'title',    '새 주문',
                 'message',  p_msg,
                 'priority', 5,
                 'tags',     jsonb_build_array('shopping_cart')
               ),
    timeout_milliseconds := 5000
  );
exception when others then
  -- 알림 실패가 주문을 막지 않게 합니다.
  raise warning 'ntfy 알림 실패: %', sqlerrm;
end;
$$;

-- ── 6. 주문 생성 (서버 최종 계산) ─────────────────────────────────────────
create or replace function public.place_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name      text := btrim(coalesce(p_payload->>'name',''));
  v_phone     text := regexp_replace(coalesce(p_payload->>'phone',''), '[^0-9]', '', 'g');
  v_email     text := nullif(btrim(coalesce(p_payload->>'email','')), '');
  v_zip       text := nullif(btrim(coalesce(p_payload->>'zip','')), '');
  v_address   text := nullif(btrim(coalesce(p_payload->>'address','')), '');
  v_depositor text := btrim(coalesce(p_payload->>'depositor',''));
  v_memo      text := nullif(btrim(coalesce(p_payload->>'memo','')), '');
  v_customs   text := nullif(btrim(coalesce(p_payload->>'customs_id','')), '');
  v_overseas  boolean := coalesce((p_payload->>'overseas_agree')::boolean, false);
  v_items_in  jsonb := coalesce(p_payload->'items', '[]'::jsonb);
  v_evidence  jsonb := coalesce(p_payload->'evidence', '{}'::jsonb);

  v_settings  record;
  v_item      jsonb;
  v_prod      record;
  v_opt       jsonb;
  v_unit      integer;
  v_qty       integer;
  v_line      integer;
  v_items     jsonb := '[]'::jsonb;
  v_items_total integer := 0;
  v_has_physical boolean := false;
  v_has_digital  boolean := false;
  v_has_customs  boolean := false;
  v_jeju      boolean := false;
  v_shipping  integer := 0;
  v_total     integer := 0;
  v_day       text := to_char(now() at time zone 'Asia/Seoul', 'YYMMDD');
  v_seq       integer;
  v_order_no  text;
  v_expires   timestamptz;
  v_summary   text;
  v_order_id  uuid;
begin
  -- 기본 검증
  if v_name = '' then raise exception '받는 분 성함을 입력해 주세요'; end if;
  if length(v_phone) < 10 then raise exception '연락처를 정확히 입력해 주세요'; end if;
  if v_depositor = '' then raise exception '입금자명을 입력해 주세요'; end if;
  if jsonb_array_length(v_items_in) = 0 then raise exception '주문 상품이 없습니다'; end if;
  if jsonb_array_length(v_items_in) > 50 then raise exception '한 번에 담을 수 있는 상품 수를 넘었습니다'; end if;

  -- 스팸·허위 주문 방지: 같은 연락처 10분 내 5건까지
  if (select count(*) from public.orders
       where phone = v_phone and created_at > now() - interval '10 minutes') >= 5 then
    raise exception '같은 연락처로 주문이 너무 많습니다. 잠시 후 다시 시도해 주세요';
  end if;

  select * into v_settings from public.shop_settings where id = 1;

  -- 상품별 서버 계산 (클라이언트가 보낸 금액은 쓰지 않습니다)
  for v_item in select * from jsonb_array_elements(v_items_in) loop
    select * into v_prod from public.products
      where id = (v_item->>'pid') and active = true;
    if not found then
      raise exception '판매 중지되었거나 없는 상품입니다: %', coalesce(v_item->>'pid','?');
    end if;

    v_qty := greatest(1, least(99, coalesce((v_item->>'qty')::int, 1)));

    v_unit := null;
    select (o->>'price')::int into v_unit
      from jsonb_array_elements(v_prod.options) o
      where o->>'id' = (v_item->>'option_id') limit 1;

    if v_unit is null then
      if jsonb_array_length(v_prod.options) > 0 then
        raise exception '옵션을 다시 선택해 주세요: %', v_prod.name;
      end if;
      v_unit := v_prod.price;
    end if;

    select o into v_opt from jsonb_array_elements(v_prod.options) o
      where o->>'id' = (v_item->>'option_id') limit 1;

    v_line := v_unit * v_qty;
    v_items_total := v_items_total + v_line;

    if v_prod.type = 'physical' then v_has_physical := true; else v_has_digital := true; end if;
    if v_prod.customs then v_has_customs := true; end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'pid', v_prod.id,
      'name', v_prod.name,
      'option', coalesce(v_opt->>'label', '기본 구성'),
      'option_id', v_item->>'option_id',
      'qty', v_qty,
      'unit', v_unit,
      'line_total', v_line
    ));
  end loop;

  -- 필수 조건
  if v_has_physical and v_address is null then
    raise exception '배송 주소를 입력해 주세요';
  end if;
  if v_has_digital and v_email is null then
    raise exception '디지털 상품을 받을 이메일을 입력해 주세요';
  end if;
  if v_has_customs then
    if v_customs is null or v_customs !~ '^P[0-9]{12}$' then
      raise exception '개인통관고유부호는 P로 시작하는 13자리입니다';
    end if;
    if not v_overseas then
      raise exception '해외배송 안내(평일 7~10일)에 동의해 주세요';
    end if;
  end if;

  -- 제주 판단: 우편번호 63000~63644 또는 주소에 '제주'
  v_jeju := (coalesce(v_zip,'') ~ '^[0-9]{5}$'
             and (v_zip::int between 63000 and 63644))
            or (coalesce(v_address,'') like '%제주%');

  -- 배송비: 실물 상품은 금액과 무관하게 기본 3,500원, 제주도는 3,000원 추가(총 6,500원). 디지털만이면 0원.
  if v_has_physical then
    v_shipping := v_settings.shipping_fee
                  + (case when v_jeju then v_settings.jeju_extra else 0 end);
  else
    v_shipping := 0;  -- 디지털만
  end if;

  v_total := v_items_total + v_shipping;

  -- 당일 24:00 (Asia/Seoul) 만료
  v_expires := ((date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day')
                at time zone 'Asia/Seoul');

  -- 주문번호 YYMMDD-0001
  insert into public.order_counters as c (day, last_no) values (v_day, 1)
  on conflict (day) do update set last_no = c.last_no + 1
  returning last_no into v_seq;
  v_order_no := v_day || '-' || lpad(v_seq::text, 4, '0');

  insert into public.orders (
    order_no, status, name, phone, email, zip, address, depositor,
    evidence, memo, customs_id, overseas_agree, items,
    items_total, shipping, jeju, total, expires_at
  ) values (
    v_order_no, '입금대기', v_name, v_phone, v_email, v_zip, v_address, v_depositor,
    v_evidence, v_memo, v_customs, v_overseas, v_items,
    v_items_total, v_shipping, v_jeju, v_total, v_expires
  ) returning id into v_order_id;

  -- ntfy 알림
  select string_agg(format('%s(%s) ×%s', i->>'name', i->>'option', i->>'qty'), ', ')
    into v_summary from jsonb_array_elements(v_items) i;
  perform public.notify_new_order(
    format('%s · %s원 · %s', v_name, to_char(v_total, 'FM999,999,999'), coalesce(v_summary,''))
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_order_id,
    'order_no', v_order_no,
    'status', '입금대기',
    'created_at', now(),
    'expires_at', v_expires,
    'name', v_name,
    'phone', v_phone,
    'depositor', v_depositor,
    'items', v_items,
    'items_total', v_items_total,
    'shipping', v_shipping,
    'jeju', v_jeju,
    'total', v_total,
    'account', jsonb_build_object(
      'bank', v_settings.bank,
      'number', v_settings.account_no,
      'holder', v_settings.account_holder
    )
  );
end;
$$;

-- ── 7. 비회원 주문조회 (주문번호 + 연락처) ─────────────────────────────────
create or replace function public.get_guest_order(p_order_no text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_no    text := upper(regexp_replace(coalesce(p_order_no,''), '\s', '', 'g'));
  v_phone text := regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
  o       public.orders;
  v_settings record;
begin
  select * into v_settings from public.shop_settings where id = 1;

  -- 만료된 입금대기 주문은 조회 시점에 바로 취소 반영
  update public.orders
     set status = '취소', cancelled_at = now(), cancel_reason = '당일 24:00 미입금 자동취소'
   where order_no = v_no and phone = v_phone
     and status = '입금대기' and expires_at <= now();

  select * into o from public.orders
   where order_no = v_no and phone = v_phone limit 1;

  if not found then return null; end if;

  return jsonb_build_object(
    'order_no', o.order_no,
    'status', o.status,
    'created_at', o.created_at,
    'expires_at', o.expires_at,
    'name', o.name,
    'phone', o.phone,
    'depositor', o.depositor,
    'items', o.items,
    'items_total', o.items_total,
    'shipping', o.shipping,
    'jeju', o.jeju,
    'total', o.total,
    'account', jsonb_build_object(
      'bank', v_settings.bank,
      'number', v_settings.account_no,
      'holder', v_settings.account_holder
    )
  );
end;
$$;

-- ── 8. 자정 자동 취소 ──────────────────────────────────────────────────────
create or replace function public.cancel_expired_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with upd as (
    update public.orders
       set status = '취소',
           cancelled_at = now(),
           cancel_reason = '당일 24:00 미입금 자동취소'
     where status = '입금대기' and expires_at <= now()
     returning 1
  )
  select count(*)::int into v_count from upd;
  return v_count;
end;
$$;

-- 5분마다 실행 → 자정이 지나면 다음 5분 안에 취소됩니다.
select cron.unschedule('cancel-unpaid-orders')
  where exists (select 1 from cron.job where jobname = 'cancel-unpaid-orders');
select cron.schedule('cancel-unpaid-orders', '*/5 * * * *',
                     $$select public.cancel_expired_orders();$$);

-- ── 9. 권한 ────────────────────────────────────────────────────────────────
revoke all on public.orders, public.order_counters, public.shop_settings from anon, authenticated;
grant execute on function public.place_order(jsonb)          to anon, authenticated;
grant execute on function public.get_guest_order(text, text) to anon, authenticated;
-- cancel_expired_orders / notify_new_order 는 cron·서버 전용 (anon 실행 권한 없음)
revoke all on function public.cancel_expired_orders() from anon, authenticated;
revoke all on function public.notify_new_order(text) from anon, authenticated;

-- ── 10. 사업자등록증 비공개 저장소 ─────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('biz-license', 'biz-license', false)
on conflict (id) do nothing;

-- 비회원은 업로드만 가능, 목록·다운로드는 관리자(service_role)만
drop policy if exists biz_license_anon_insert on storage.objects;
create policy biz_license_anon_insert on storage.objects
  for insert to anon
  with check (bucket_id = 'biz-license');

-- ── 11. 확인용 ─────────────────────────────────────────────────────────────
-- select * from public.products order by sort_order;
-- select * from public.shop_settings;
-- select jobname, schedule from cron.job;
