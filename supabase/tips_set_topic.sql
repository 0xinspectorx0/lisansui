-- =============================================================================
-- TEK SEFERLİK: mevcut TÜM hap bilgi kartlarını
--   Tarih › İslamiyet Öncesi Türk Tarihi
-- konusuna bağlar. Kartların üstünde artık bu konunun adı yazar.
-- =============================================================================
-- Nasıl çalıştırılır: Supabase Dashboard → SQL Editor → bu dosyanın tam metnini
-- yapıştır → Run. Sonunda özet tablo görünür.
--
-- BİLEREK supabase/migrations/ DIŞINDA: oradaki dosyalar her kurulumda yeniden
-- çalışırdı; bu dosya yalnız elle, bir kez çalıştırılır. Tekrar çalıştırmak
-- zararsızdır (aynı sonucu verir).
--
-- Ne yapar:
--  1. Tarih dersinde “İslamiyet Öncesi Türk Tarihi” konusunu bulur
--     (adı birebir değilse “İslamiyet … Öncesi” geçen ilk konuyu alır).
--     Konu yoksa Tarih dersinin sonuna bu adla oluşturur.
--  2. Her kartın başındaki görünmez etiketi `[ders:tarih|konu:<docId>] ` yapar.
--     Kartın metnine dokunulmaz; öğrencilerin “öğrendim / kaydettim” işaretleri
--     korunur. Daha önce başka bir derse/konuya atanmış kartlar da taşınır.
--  3. Etiketle birlikte 600 karakteri aşacak kart olursa ona dokunmaz ve
--     özette “atlanan” olarak sayar.
--
-- `contentLock` açıksa içerik tetikleyicisi reddederdi; kilit işlem boyunca
-- kapatılır ve sonunda eski değerine döndürülür. Her şey tek transaction.
-- Koşullar pg_safeupdate ile uyumludur (WHERE her satırı kapsar).
--
-- Not: Panelde buluta gönderilmeyi bekleyen bir hap bilgi taslağın varsa
-- (Hap Bilgiler ekranında “Yerel taslak” yazıyorsa) önce onun gönderilmesini
-- bekle; yoksa taslak gönderildiğinde bu değişikliğin üzerine yazar.
-- =============================================================================

begin;

create temporary table _tip_topic_result (konu_doc_id text, konu_adi text, konu_olusturuldu boolean,
  guncellenen int, atlanan int) on commit drop;

do $$
declare
  v_lock    boolean;
  v_doc     text;
  v_name    text;
  v_created boolean := false;
  v_updated int := 0;
  v_skipped int := 0;
begin
  select coalesce(p."contentLock", false) into v_lock
    from public.membership_policy p where p.id = 1;
  if v_lock then
    update public.membership_policy set "contentLock" = false where id = 1;
  end if;

  -- 1) Konu: önce birebir ad, sonra benzer ad.
  select t."docId", t."name" into v_doc, v_name
    from public.topics t
   where t."courseId" = 'tarih' and lower(t."name") = lower('İslamiyet Öncesi Türk Tarihi')
   order by t."order" limit 1;
  if v_doc is null then
    select t."docId", t."name" into v_doc, v_name
      from public.topics t
     where t."courseId" = 'tarih' and t."name" ~* 'slamiyet' and t."name" ~* 'nces'
     order by t."order" limit 1;
  end if;
  if v_doc is null then
    v_doc := 'islamiyet_oncesi_turk_tarihi';
    v_name := 'İslamiyet Öncesi Türk Tarihi';
    insert into public.topics ("courseId", "docId", "id", "name", "order", "questionCount", "updatedAt")
    values ('tarih', v_doc, v_doc, v_name,
            coalesce((select max("order") + 1 from public.topics where "courseId" = 'tarih'), 0),
            0, to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    v_created := true;
  end if;
  if v_doc !~ '^[A-Za-z0-9_.-]{1,64}$' then
    raise exception 'Konu kimliği (%) uygulamanın kart etiketinde kullanılamıyor', v_doc;
  end if;

  -- 2) Etiketi yenile (eski [ders:…] / [ders:…|konu:…] etiketi atılır).
  with src as (
    select "ord",
           '[ders:tarih|konu:' || v_doc || '] ' || regexp_replace("body", '^\[ders:[^]]*\]\s*', '') as nb
      from public.tips where "ord" >= 0
  )
  update public.tips t set "body" = src.nb
    from src
   where t."ord" = src."ord" and char_length(src.nb) <= 600 and t."body" is distinct from src.nb;
  get diagnostics v_updated = row_count;

  select count(*) into v_skipped from public.tips
   where "ord" >= 0
     and char_length('[ders:tarih|konu:' || v_doc || '] ' || regexp_replace("body", '^\[ders:[^]]*\]\s*', '')) > 600;

  if v_lock then
    update public.membership_policy set "contentLock" = true where id = 1;
  end if;

  insert into _tip_topic_result values (v_doc, v_name, v_created, v_updated, v_skipped);
end $$;

select r.*,
       (select count(*) from public.tips where left("body", char_length('[ders:tarih|konu:' || r.konu_doc_id || ']')) = '[ders:tarih|konu:' || r.konu_doc_id || ']') as konudaki_kart,
       (select count(*) from public.tips) as toplam_kart
  from _tip_topic_result r;

commit;
