-- =============================================================================
-- KURTARMA (kısmi): wipe_content.sql sonrası, kullanıcıların kayıtlı verisinden
-- konu, soru ve hap bilgileri geri oluşturur.
--
-- Kaynak: public.user_data (silme işleminden etkilenmedi)
--   • favorites / mistakes  → favoriye eklenen ya da yanlış yapılan soruların
--                             TAM kopyası (soru, şıklar, cevap, açıklama, konu).
--   • learnedTips / savedTips → "Öğrendim"/"Kaydet" işaretlenen hap bilgilerin
--                             metni (anahtar = etiketsiz metin).
--
-- Yalnız EKSİK olanı ekler: var olan konu/soru/hap bilgiye dokunmaz, iki kez
-- çalıştırmak güvenlidir. Kullanıcı verisi DEĞİŞMEZ.
--
-- Önce bölüm 1'i (ÖNİZLEME) tek başına çalıştırıp ne kurtarılacağını görebilirsin.
-- Supabase → SQL Editor'e tamamını yapıştırıp Run.
-- =============================================================================

-- ---------------------------------------------------------------- 1) ÖNİZLEME
with q as (
  select distinct on (e ->> 'id') e
  from public.user_data d, jsonb_array_elements(
    case when jsonb_typeof(d.payload) = 'array' then d.payload else '[]'::jsonb end) e
  where d.kind in ('favorites', 'mistakes')
    and coalesce(e ->> 'id', '') <> '' and coalesce(e ->> 'topicDocId', '') <> ''
)
select
  (select count(*) from q)                                   as kurtarilabilir_soru,
  (select count(distinct (e ->> 'courseId', e ->> 'topicDocId')) from q) as kurtarilabilir_konu,
  (select count(distinct k) from public.user_data d,
     jsonb_object_keys(case when jsonb_typeof(d.payload) = 'object' then d.payload else '{}'::jsonb end) k
   where d.kind in ('learnedTips', 'savedTips') and btrim(k) <> '') as kurtarilabilir_hap_bilgi;

-- ---------------------------------------------------------------- 2) GERİ YÜKLE
begin;

do $$
declare
  v_lock boolean;
  v_next int;
begin
  select coalesce(p."contentLock", false) into v_lock
    from public.membership_policy p where p.id = 1;
  if v_lock then
    update public.membership_policy set "contentLock" = false where id = 1;
  end if;

  -- Kayıtlı sorular (aynı id birden çok kullanıcıda olabilir → tekilleştir)
  create temp table _rq on commit drop as
  select distinct on (e ->> 'id')
    e ->> 'id'          as id,
    e ->> 'courseId'    as course_id,
    e ->> 'topicDocId'  as doc_id,
    nullif(btrim(coalesce(e ->> 'topicName', '')), '') as topic_name,
    coalesce(e ->> 'question', '')    as question,
    e -> 'options'                    as options,
    case when (e ->> 'answer') ~ '^\d+$' then (e ->> 'answer')::int else 0 end as answer,
    coalesce(e ->> 'explanation', '') as explanation,
    coalesce(e ->> 'savedAt', '')     as saved_at
  from public.user_data d, jsonb_array_elements(
    case when jsonb_typeof(d.payload) = 'array' then d.payload else '[]'::jsonb end) e
  where d.kind in ('favorites', 'mistakes')
    and coalesce(e ->> 'id', '') <> ''
    and coalesce(e ->> 'topicDocId', '') <> ''
    and coalesce(e ->> 'question', '') <> ''
    and jsonb_typeof(e -> 'options') = 'array'
  order by e ->> 'id', d."updatedAt" desc;

  -- Tablo kurallarına uymayanlar (2–8 şık, cevap şık aralığında) atlanır;
  -- dersi artık olmayan sorular da atlanır.
  delete from _rq r
   where jsonb_array_length(r.options) not between 2 and 8
      or r.answer >= jsonb_array_length(r.options)
      or not exists (select 1 from public.courses c where c.id = r.course_id);

  -- Konular (ad: soruların topicName'i; yoksa docId). Sıra: ilk görülme.
  insert into public.topics ("courseId", "docId", "id", "name", "order", "questionCount", "updatedAt", "schemaVersion")
  select t.course_id, t.doc_id, t.doc_id, coalesce(t.topic_name, t.doc_id),
         (coalesce((select max(x."order") from public.topics x where x."courseId" = t.course_id), -1)
           + row_number() over (partition by t.course_id order by t.doc_id))::int,
         0, now()::text, 1
  from (
    select course_id, doc_id, max(topic_name) as topic_name
    from _rq group by course_id, doc_id
  ) t
  where not exists (select 1 from public.topics x where x."docId" = t.doc_id);

  -- Sorular (var olan id'ler atlanır)
  insert into public.questions ("id", "docId", "courseId", "ord", "question", "options", "answer", "explanation")
  select r.id, r.doc_id, r.course_id,
         (coalesce((select max(x."ord") + 1 from public.questions x where x."docId" = r.doc_id), 0)
           + row_number() over (partition by r.doc_id order by r.id) - 1)::int,
         r.question, r.options, r.answer, r.explanation
  from _rq r
  where exists (select 1 from public.topics t where t."docId" = r.doc_id)
    and not exists (select 1 from public.questions x where x.id = r.id);

  update public.topics t
     set "questionCount" = (select count(*) from public.questions q where q."docId" = t."docId")
   where t."docId" in (select doc_id from _rq);

  -- Hap bilgiler: işaret anahtarı etiketsiz metindir → Tarih dersi etiketiyle
  -- geri eklenir. (Konu etiketi için ardından tips_set_topic.sql çalıştırılabilir.)
  select coalesce(max("ord") + 1, 0) into v_next from public.tips;
  insert into public.tips ("ord", "body")
  select v_next + row_number() over (order by k.body) - 1, '[ders:tarih] ' || k.body
  from (
    select distinct btrim(key) as body
    from public.user_data d,
         jsonb_object_keys(case when jsonb_typeof(d.payload) = 'object' then d.payload else '{}'::jsonb end) key
    where d.kind in ('learnedTips', 'savedTips') and btrim(key) <> ''
  ) k
  where char_length('[ders:tarih] ' || k.body) <= 600
    and not exists (
      select 1 from public.tips t
       where t.body = k.body or regexp_replace(t.body, '^\[[^\]]*\]\s*', '') = k.body
    );

  if v_lock then
    update public.membership_policy set "contentLock" = true where id = 1;
  end if;
end $$;

commit;

-- ---------------------------------------------------------------- 3) SONUÇ
select
  (select count(*) from public.topics)    as konu,
  (select count(*) from public.questions) as soru,
  (select count(*) from public.tips)      as hap_bilgi;
