-- Şema sürümü 3: veresiye satışta posa bir şey gitmez; borç tahsil edilirken gönderilip gönderilmeyeceği seçilir.
-- Anlamı satis.posa ile aynıdır: kasiyerin seçimi. Borç satırlarında ve eski tahsilatlarda NULL.
ALTER TABLE cari_hareket ADD COLUMN posa INTEGER CHECK (posa IN (0, 1));
