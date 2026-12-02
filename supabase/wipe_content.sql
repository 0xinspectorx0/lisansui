-- =============================================================================
-- TEK SEFERLİK: veritabanındaki TÜM içeriği siler (konular, sorular, hap bilgiler)
-- =============================================================================
-- Nasıl çalıştırılır: Supabase Dashboard → SQL Editor → bu dosyanın tam metnini
-- yapıştır → Run. Sonunda kalan satır sayıları tablo olarak görünür (hepsi 0).
--
-- BİLEREK supabase/migrations/ DIŞINDA: oradaki dosyalar paneldeki
-- “SQL'i kopyala” metnine eklenir ve her yeniden çalıştırmada içerik yeniden
-- silinirdi. Bu dosya yalnız elle çalıştırılır.
--
-- SİLİNENLER : public.questions, public.topics, public.tips
-- KALANLAR   : public.courses (5 ders başlığı), members, admins,
--              membership_policy, user_tests, user_data
--
-- `contentLock` açıksa silme tetikleyicisi reddederdi; kilit işlem boyunca
-- kapatılır ve sonunda eski değerine döndürülür. Her şey tek transaction:
-- bir adım hata verirse hiçbir şey silinmez.
-- `where true`: Supabase'deki pg_safeupdate koşulsuz DELETE'i reddeder.
-- =============================================================================

begin;

do $$
declare
  v_lock boolean;
begin
  select coalesce(p."contentLock", false) into v_lock
    from public.membership_policy p where p.id = 1;

  if v_lock then
    update public.membership_policy set "contentLock" = false where id = 1;
  end if;

  delete from public.questions where true;
  delete from public.topics where true;
  delete from public.tips where true;

  if v_lock then
    update public.membership_policy set "contentLock" = true where id = 1;
  end if;
end $$;

commit;

select
  (select count(*) from public.topics)    as kalan_konu,
  (select count(*) from public.questions) as kalan_soru,
  (select count(*) from public.tips)      as kalan_hap_bilgi,
  (select count(*) from public.courses)   as ders_basligi;
