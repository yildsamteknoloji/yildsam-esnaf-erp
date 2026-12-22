-- Şema sürümü 4: KDV oranı (yüzde). Yazar kasa fişi için gerekir.
-- NULL: henüz seçilmedi. Hangi oranların seçilebildiği komut/katalog.rs içindedir (oranlar yasayla değişebilir).
ALTER TABLE urun ADD COLUMN kdv INTEGER CHECK (kdv BETWEEN 0 AND 100);
-- Satış anındaki oran; ürünün oranı sonradan değişse de geçmiş doğru kalır.
ALTER TABLE satis_satir ADD COLUMN kdv INTEGER CHECK (kdv BETWEEN 0 AND 100);
