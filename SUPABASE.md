# Supabase kurulumu

Uygulamanın **tüm** verisi ve **tüm** ayarı Supabase'de: üyeler, onay/kota politikası,
ders/konu/soru içeriği, test sonuçları ve kişisel ilerleme. Yetki kuralları
`supabase/migrations/0001_init.sql` içinde (RLS + bekçi fonksiyonları).

## 1) Bir kez: hedefi depoya yaz

```bash
npm run setup:supabase -- --url https://<ref>.supabase.co --anon-key <anon>
```

Komut üç yere yazar ve hepsi aynı değeri taşır:

| Dosya | Ne tutar |
| --- | --- |
| `.env.local` | `EXPO_PUBLIC_SUPABASE_URL` / `_ANON_KEY` / `_SCHEMA` |
| `config/supabaseApp.ts` | depoya gömülü değerler (commit'lenir) |
| `app.json` → `expo.extra.supabase` | EAS/web derlemelerinin okuduğu kopya |

Kullanıcıdan hiçbir şey **yapıştırması istenmez**. Yalnızca **public/anon** anahtarı
kullanılır; `service_role` anahtarı uygulamanın hiçbir sürümünde yoktur (koruma RLS'dir).

**Ajana söylenen adres/anahtar kullanıcının işi değildir:** `https://<ref>.supabase.co` ve
anon anahtarı mesajda yaz; kurulum komutunu ajana çalıştırır. `--anon-key` verilmeden
çalıştırılan kurulum `config/supabaseApp.ts`'i olduğu gibi (boş) bırakırdı — yazıcı artık
hem `export const X = ''` hem `export const X: string = ''` biçimini tanır, adı tekrar
deklare etmez, **bulamazsa hata verir** ve yazdıktan sonra dosyayı geri okuyup doğrular
(`✓ config/supabaseApp.ts doğrulandı (ref:…, anon … karakter)`).

Anahtarın doğru projeye ait olduğu da dosyadan denetleniyor: JWT biçimindeyse `payload.ref`
adresi, `payload.role` `anon`'u olmak zorunda (`bash scripts/db-contract.sh`, blok [1b]).
`service_role`/secret anahtarı hiçbir yere yazılmaz: kurulum komutu böyle bir anahtarı
**reddeder**, repo kopyasında bulunursa panel uyarır (`Kaynak: … • YANLIŞ ANAHTAR:
service_role`), cihazda `EXPO_PUBLIC_*` olarak verilirse Auth istemcisi kuruluma dokunmadan
durur (`Bu anahtar yalnızca doğrulama komutları içindir`).

`npm run check:supabase` adres/anahtar sormaz: `.env.local` → `config/supabaseApp.ts`
sırasıyla okur; hiçbir kurulum yoksa tek komutu gösterir ve 2 ile çıkar.

Secret anahtarı yanlışlıkla **yazmak** da mümkün değil: `--anon-key sb_secret_…` ya da
`payload.role = service_role` taşıyan JWT verilirse kurulum hiçbir dosyaya dokunmadan
çıkar (2) ve “Client sekmesindeki public/anon anahtarı ver” der; aynı kontrol
`config/supabaseApp.ts` yazıldıktan sonra dosya geri okunarak tekrarlanır ve
`npm run check:supabase` bozuk depoyla yoklama yapmaz.

## Kurucu yönetici koruması

`0010_founder_protection.sql`, `gokhntekin@gmail.com` için mevcut ve e-postası
onaylanmış Supabase Auth hesabının **UID** değerini kurucuya bağlar. Uygulamadan
veya başka bir yöneticinin işlemlerinden kurucunun üyelik rolü, durumu, UID'si ve
yönetici kaydı değiştirilemez ya da silinemez. Auth hesabının silinmesi, e-postasının
ve doğrulama durumunun değiştirilmesi de engellenir; parola değiştirilebilir. Panel
erişimi rol etiketinden değil, sunucunun doğruladığı Auth UID'sinden gelir.

**Uygulamadan önce:** Supabase Auth'ta e-posta onayı açık olmalı ve hesabın gerçek
sahibi adresini doğrulamış olmalıdır. E-posta onayı kapalıyken otomatik doğrulanmış
bir hesabın adres sahipliği bu SQL ile doğrulanamaz; bu durumda migration'ı çalıştırmayın.
Hesap yoksa veya onaylanmamışsa migration hata ile durur; hesap veya parola oluşturmaz.
Mevcut projede önceki migration'lar uygulandıktan sonra `0010` uygulanmalıdır.
Tüm migration'ları içeren `?sql=1` metnini çalıştırmadan önce de hesap hazır olmalıdır.

Bu koruma uygulama/API işlemleri içindir; Supabase proje sahibi, service-role veya
veritabanı yöneticisi kimlik doğrulama hesabını ya da SQL kurallarını değiştirebilir.

## Üyelik onayı ve mevcut kurulumun güncellenmesi

Mevcut projelerde `supabase/migrations/0002_fix_member_write_format.sql` ve ardından
`0003_approval_queue.sql` sırasıyla Supabase SQL Editor'de çalıştırılmalıdır (ya da
migration aracıyla uygulanmalıdır). Git'e almak veya web uygulamasını yayınlamak SQL'i
kendiliğinden çalıştırmaz. `0003`, e-posta doğrulandığında `auth.users` tetikleyicisiyle
`pending` üyelik oluşturur; var olan üyelikleri veya kullanıcı verisini topluca değiştirmez.
Önceden doğrulanmış fakat `members` satırı olmayan eski hesaplar bir kez giriş denediğinde
bekleyen kayıt oluşturulur. Toplu geri doldurma yapılmaz; böylece daha önce silinen
hesaplar sessizce yeniden oluşturulmaz.

Güvenlik nedeniyle ilk yönetici artık istemciden otomatik atanmaz. `public.admins`
içinde zaten yönetici varsa mevcut kayıt korunur. Yoksa, önce e-postası doğrulanmış
ve `members` satırı oluşmuş kendi yönetici hesabınızı oluşturun. Ardından yalnızca
Supabase Dashboard'daki yetkili SQL Editor'de, aşağıdaki örnekte iki e-posta değerini
kendi adresinizle değiştirerek çalıştırın. Bu işlem yalnız ilgili hesabı etkinleştirir;
sonrasında aynı hesapla uygulamaya giriş yapıp panelden diğer üyeleri onaylayabilirsiniz.

```sql
begin;
-- Yalnız SQL Editor gibi ayrıcalıklı bir oturumda kullanın.
select set_config('request.jwt.claims', '{"app_admin":true}', true);
insert into public.admins (email) values (lower('yonetici@example.com'))
  on conflict (email) do nothing;
update public.members set status = 'active'
  where email = lower('yonetici@example.com');
commit;
```

`UPDATE 0` görülürse hesap için `members` kaydı yoktur; önce e-postayı doğrulayıp bir
kez giriş deneyin. Bu işlem Supabase Auth hesabının varlığını veya e-posta doğrulamasını
oluşturmaz. Yönetim paneline ayrıca PIN ile girilmez: uygulamada aktif yönetici
hesabıyla oturum açılmalı ve `kpss_is_admin()` bu oturum için true döndürmelidir.
Üyelik satırındaki `role` alanı tek başına yönetim yetkisi vermez; yetki
`public.admins` veya sunucunun güvenilir yönetici claim'i üzerinden denetlenir.
Yetki doğrulanamazsa panel açılmaz; mevcut panel erişimi yaklaşık 15 saniyede bir
ve uygulama ön plana geldiğinde tekrar kontrol edilir. Sunucu RLS kuralları her
istekte ayrıca uygulanır.

## 2) Bir kez: tablolar ve RLS

```bash
npm run sync:sql          # config/supabaseSqlCopy.ts üretir (panel bu metni gösterir)
```

Supabase Dashboard → **SQL Editor** → içeriği yapıştır → **Run**. Ya da CLI ile:

```bash
supabase link --project-ref <ref> && supabase db push
```

Kurulanlar: `membership_policy`, `admins`, `members`, `courses`, `topics`, `questions`,
`user_tests`, `tips`, `user_data` + `kpss_*` geçit fonksiyonları + 19 politika.
Aynı metin, uygulama adresinin sonuna `?sql=1` eklenerek açılan sayfadan da kopyalanabilir.

Doğrulama:

```bash
npm run check:supabase    # erişim, içerik okuma, Auth, RLS red davranışı
```

Beklenen dört satır:

```
✓ erişim: HTTP 200 (anon anahtar kabul edildi)
✓ içerik okuma: SQL kurulmuş, içerik kilizi kapalı (yazılabilir)
✓ Auth (GoTrue): HTTP 200
✓ RLS denetimi: kimliksiz üyelik yazması reddedildi (beklenen)
```

`POST /rest/v1/members` `201` dönerse RLS **çalışmıyor** demektir. `relation does not exist`
ise SQL hiç uygulanmamış demek.

**Gözle SQL okuma listesi yok** — üç kırılgan nokta kodda garanti edildi ve `bash
scripts/db-contract.sh` ile kilitlendi: (1) membership yazımında kolon listesi gövdede
**bulunan** anahtarlardan üretilir, eksik kolon `NULL` yazılıp `not null`u patlatmaz ve
varsayılanları tablonun `DEFAULT`u verir; (2) `boolean/int/numeric` dönüşümleri
`kpss_as_bool/kpss_as_int/kpss_as_num` üzerinden yapılır, `"1"`/`true`/`2.7` gibi
kaynaklar yazmayı kesmez, tip uyuşmazlığı **sessizce yok sayılmaz**; (3) `select "x".*`
kullanılan yolda tabloya eklenen kolon `p_doc`'ta zorla aranmaz.

Yine de sunucu tarafından emin olmak istersen SQL Editor'de çalıştır (hepsi yalnız okuma):

```sql
-- 1) dokuz tablo var mı?
select tablename from pg_tables where schemaname='public' order by 1;
-- 2) hepsinde RLS açık mı?
select relname, relrowsecurity from pg_class
 where relname in ('members','admins','membership_policy','courses','topics','questions','user_tests','tips','user_data')
 order by 1;
-- 3) politika sayısı
select count(*) from pg_policies where schemaname='public';
-- 4) geçit gerçekten varsayılanları veriyor mu? (kısmi gövde → tam kayıt)
select * from public.kpss_write_doc('memberships/deneme@ornek.com','{"displayName":"Deneme"}'::jsonb,'merge');
-- 5) temizlik
delete from public.members where email='deneme@ornek.com';
```

Beklenen: (1) dokuz tablo adı, (2) dokuz satırın hepsi `true`, (3) `19`,
(4) `status=pending` + `vip=true` + `exam='KPSS Lisans (GY-GK)'` + `testsCompleted=0`
(boş alanları sunucu veriyor), (5) `DELETE 1`.
Davranış denemeleri (kota, rol, yönetici-only alan) Admin → **Denetimler** panelinde ve
`scripts/db-contract-fake.mjs` sahte sunucusunda zaten yapılıyor.

## 3) Uygulamayı çalıştır

```bash
npx expo start --clear
```

* İlk yönetici: uygulamada **Admin → Ayarlar → Yönetici listesi → Kendimi ekle**
  (`public.admins` satırını panel yazar; sunucu anahtarı gerekmez).
* İçerik: Admin → İçerik → **Tohumla** (repo'daki başlangıç soruları) — ya da
  "Boş başla, sonra doldururum" diyerek hiçbir şey yazma.
* Başka projeden içerik: Admin → Ayarlar → **Diğer projeden içeriği kopyala**
  (kaynak yalnız okunur) veya `npm run migrate:content -- --in yedek.json`.

## Veri akışı kuralları (tasarım)

* **Anlık yazma.** Her düzenleme/üyelik işlemi doğrudan Supabase'e gider. Kuyruk,
  "sonra gönderilir", "Şimdi dene" yok.
* **Red = işlem yok.** Yazma reddedilirse işlem yapılmamış sayılır; tek cümlelik sebep
  ve **Yeniden dene** gösterilir. Cihazda bekleyen kopya bırakılmaz.
* **Cihaz yalnız önbellek.** `AsyncStorage` okuma içindir; üyelik önbelleğinde hak
  alanları (`vip`, `vipPlan`, `vipExpiresAt`, sayaçlar) **tutulmaz**. Hak, Supabase'den
  okunmadan verilmez.
* **Onay sunucuda.** `membership_policy.requireApproval` açıkken yeni üye `pending`
  doğar ve kendini `active`/VIP yapamaz — bunu `members_write_guard` tetikleyicisi
  (`kpss_guard_member_write` fonksiyonu) engeller, ara yüz değil.
* **Hak kararı istemciden gelmez.** Yeni üyenin deneme VIP'ini `defaultTrialDays`
  belirler: sunucu `vip/vipPlan/vipExpiresAt` alanlarını **yazma anında kendisi
  doldurur**, kullanıcının gönderdiği değer yok sayılır. Yani "VIP açan istemci"
  mümkün değil; `vipPlan` süresi `YYYY-MM-DD` biçiminde yazılır (`daysLeft` bunu okur).
* **Parola alanları kapalı.** `verifier/salt/iterations` kendi satırından yazılamaz;
  doğrulama GoTrue'dadır, o alanlar yalnız yönetici/tohumlama verisidir.
* **Ücretsiz kota.** Üye olmayan/ücretsiz üye ders başına `freeTestsPerCourse` test çözer.

## Üye hesabı ve parola

Kimlik doğrulama Supabase Auth'dadır; uygulamada parola hash'i tutulmaz.
Eski cihaz hesaplarında parola yerel hash idi; o üyeler
**bir kez** "Parolamı unuttum" ile Supabase Auth hesabı açar, üyelik satırı
(`status`, `vip`, sayaçlar) olduğu gibi kalır.

## Kapasite notları (ücretsiz plan)

* ~500 MB veritabanı; 7 gün hiç istek gelmezse proje **pause** olur → Dashboard'dan
  yeniden başlat, uygulama otomatik devam eder.
* Sorular satır satır `questions` tablosundadır; konu belgeleri yalnız meta taşır.

## SQL'ü panele hiç girmeden alma

Uygulamanın adresinin sonuna `?sql=1` ekle (ör. `https://…/?sql=1`): PIN sormayan,
hiçbir yere yazmayan salt-okunur bir sayfa açılır ve çalıştırılacak SQL'i olduğu gibi
basar. Panel bozuksa/erişemiyorsan kurulum yine tamamlanabilir. İçerik yedeği için
`?seed=` diye ayrı bir sayfa yok — panel "Ayarlar" ekranında `admin.exportJson()`
züccaciyesi zaten düz metin olarak basılıyor, kopyala → `yedek.json` olarak kaydet.

## Testler

```bash
npm run verify                     # hepsi bir arada (aşağıdaki kapıların tamamı)
npm run test:db                    # Supabase sözleşmesi (GoTrue + RPC + RLS metni)
npm run test:bulk && npm run test:copy && npm run test:ui
npm run test:personal              # kişisel ayar doğrulama, ekran akışı, hesap yarışı ve RLS
npm run migrate:content:selftest   # göç script'i sahte sunucuyla
npm run sync:sql -- --check        # paneldeki SQL kopyası bayatlamış mı?
```

### Cihazlar arası canlı içerik

Mevcut projelerde `supabase/migrations/0004_content_realtime.sql` dosyasını SQL
Editor üzerinden bir kez uygulayın ve Supabase Realtime servisinin etkin olduğunu
kontrol edin. Yayınlanmış konu/soru değişiklikleri `topics` tablosunun Realtime
bildirimiyle açık cihazlarda yeniden okunur; bağlantı kurulduğunda ve uygulama
öne geldiğinde de yenilenir. Realtime engellenirse uygulama tekrar öne geldiğinde veya bağlantı yeniden kurulduğunda kontrol eder. Değişiklikler yalnızca sunucuya başarıyla kaydedildikten sonra
başka cihazlara ulaşır. Devam eden sınavın soru listesi değiştirilmez. Yönetici
cihazındaki kaydedilmemiş veya başarısız taslaklar korunur.

Hap bilgilerin de açık cihazlarda canlı yenilenmesi için mevcut projelerde ayrıca
`supabase/migrations/0005_tips_realtime.sql` dosyasını çalıştırın. Realtime
kullanılamazsa uygulama öne geldiğinde veya bağlantı yeniden kurulduğunda bulutu kontrol eder.
`supabase/migrations/0006_fix_content_delete.sql` dosyası da mevcut projeye uygulanmalıdır.
Yeni hap bilgi düzenlemeleri otomatik gönderilir, başarısız yazımlar yeniden denenir.

Supabase `DELETE requires a WHERE clause` hatasını önlemek için mevcut projelerde
`supabase/migrations/0007_safeupdate_tips.sql` dosyasını SQL Editor'de çalıştırın.
Bu migration 0006'daki hap bilgi yazma düzeltmelerini de içerir; Realtime için
0005 ayrıca uygulanmalıdır. İşlem mevcut hap bilgileri silmez.

### Kişisel ilerleme eşitlemesi

Mevcut projelerde `0008_personal_data_realtime.sql` ve ardından
`0009_personal_test_keys.sql` migration'larını uygulayın. Bunlar kişisel veri
bildirimlerini açar ve test anahtarlarını kullanıcıya göre ayırır; mevcut test
satırları korunur. `0009` uygulama güncellemesinden önce uygulanmalıdır.

Onaylı oturumun verileri kullanıcıya özel cihaz önbelleğinden gösterilir, bulut
okumasıyla yenilenir. İlk kez kullanılan bir cihazın bulut verilerini indirmesi
ağ bağlantısına bağlıdır. Misafir verileri otomatik olarak bir hesaba taşınmaz.
Bağlantı veya yetki hatalarında veri diğer cihazlara ulaştı varsayılmamalıdır.
Kişisel veri türleri halen bütün belge olarak yazıldığından, aynı alanın iki
cihazda eşzamanlı değiştirilmesi çakışabilir; çevrimdışı yazılar için kalıcı
otomatik yeniden gönderme kuyruğu henüz yoktur. Realtime devre dışıysa açık
cihazlar, uygulama tekrar öne geldiğinde yeniden okur.

Ana ekrandaki **Hedef & Sınav** formu her Auth kullanıcısının günlük soru hedefini
(`dailyGoal`), hazır/özel sınav seçimini (`examMode`, `examPresetId`) ve kendi sınav
adı/tarihini (`customExamName`, `customExamDate`) aynı kullanıcıya ait
`user_data (userId = auth.uid(), kind = 'settings')` JSONB satırına kaydeder. Yeni bir
SQL migration'ı gerekmez; mevcut `user_data_self` RLS politikası satırları kullanıcılar
arasında ayırır. Form, bulut yazısı doğrulanmadan başarı bildirmez ve hesap değişiminde
önceki hesabın geciken yanıtını yok sayar. Özel sınav etkinse geri sayımda kişisel ad ve
tarih; değilse önce yöneticinin genel tarihi, yoksa seçilen hazır sınav tarihi kullanılır.
Misafir ve Auth UID'si olmayan eski oturumlar yalnızca kendi cihaz önbelleğine yazar ve
arayüzde bunu açıkça görür.

## Test istatistikleri

Mevcut projede `supabase/migrations/0012_member_test_stats.sql` dosyasını önceki
migration'lardan sonra Supabase SQL Editor'de çalıştırın. Uygulamayı yayınlamak
SQL değişikliğini kendiliğinden uygulamaz. Bu migration sayaçları oturum sahibine
açık, atomik bir işlemle günceller ve netleri iki ondalıkla saklar. Mevcut
`user_tests` kayıtlarından sayaçlar geri doldurulur; tekrarlanan konu testleri
test geçmişinde eski kaydın üzerine yazıldığı için, eksik geçmişten toplam net
kesin olarak yeniden oluşturulamıyorsa önceki değer korunur.

### Tamamlanan testlerin anlık istatistikleri

`0012` ve `0013` sonrasında `0014_completed_quiz_stats.sql` migration'ını
uygulayın. Yeni uygulama, yalnız test tamamlandığında sonuçları tek işlemle
veritabanına yazar. Testten kaydetmeden çıkılırsa sayaçlar artmaz. Ağ hatasında
kayıt hesaba özel cihaz kuyruğunda saklanıp yeniden denenir; tekrar denemeler
çift sayılmaz. Misafir sonuçları üye hesabına aktarılmaz. Profil ve yönetici
listesi Realtime ile, bildirim yoksa periyodik olarak yenilenir. `0013`, eski
uygulama sürümlerinden bekleyen kayıtların işlenmesi için korunur.

### Genel bakım modu

`0015_global_maintenance.sql` migration'ını önceki migration'lardan sonra ve
uygulama güncellemesinden **önce** Supabase SQL Editor'de çalıştırın. Yönetici,
Uygulama Ayarları'nda bakım durumunu düzenleyip “Bakım ayarını kaydet” ile
sunucuya kaydeder. Misafirler ve üyeler ortak ayarı Realtime veya en geç beş
saniyelik çevrimiçi yoklama ile okur. Yönetici erişimi sunucuda doğrulanır;
bakım durumuna erişilemezse uygulama, güvenlik için içeriği açmaz ve tekrar
deneme sunar. Yönetici girişi bakım sırasında erişilebilir kalır.

Bu, güncel uygulamanın ekranlarını engelleyen bir bakım kapısıdır; eski uygulama
sürümlerini veya Supabase API'sine doğrudan yapılan istekleri tek başına
engellemez. Çevrimdışı cihazlar sunucudaki değişiklikleri bağlantı sağlanana
kadar öğrenemez.

### Genel sınav tarihi

`0016_global_exam_date.sql` migration'ını önceki migration'lardan sonra ve
uygulama güncellemesiyle birlikte Supabase SQL Editor'de çalıştırın. Bu migration
tek satırlı `app_settings` tablosunu kurar: misafirler ve üyeler tarihi
okuyabilir, yalnızca sunucuda doğrulanan yöneticiler `exam_date_override` alanını
güncelleyebilir. Tablo Supabase Realtime yayınına da eklenir.

Yönetici **Admin → Ayarlar → Sınav tarihi (tüm cihazlar)** bölümünde `yyyy-aa-gg`
biçimindeki tarihi girip **Sınav tarihini kaydet** düğmesine basar. Başarılı
sunucu yanıtından sonra açık cihazlar değişikliği Realtime ile, Realtime
kullanılamıyorsa en geç beş saniyelik çevrimiçi yoklama ile alır; uygulama öne
geldiğinde ve bağlantı yeniden kurulduğunda da yeniden okunur. Alan boş
kaydedilirse ortak tarih kalkar ve her kullanıcı kendi sınav seçimine döner.
Geçersiz tarihler veya reddedilen yazmalar kaydedilmiş gibi gösterilmez.

Önceki sürümlerde yalnızca cihazın `AsyncStorage` alanına yazılan tarih diğer
cihazlara gönderilmiyordu. Eski yerel tarih buluta otomatik kopyalanmaz;
migration'dan sonra istenen tarihi yeni bölümde bir kez kaydedin.
