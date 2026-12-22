-- Şema sürümü 2: satışın yazar kasaya (POS) gidip gitmeyeceği.
--
-- posa: kasiyerin SEÇİMİDİR (1 = posa gönder, 0 = sadece stoktan düş, ör. fatura kesilecek).
-- Cihazın fişi gerçekten kestiği anlamına gelmez; o bilgi POS bağlantısı yazılınca ayrı tutulacak.
-- NULL: bu seçenek gelmeden önceki satışlar.
ALTER TABLE satis ADD COLUMN posa INTEGER CHECK (posa IN (0, 1));

-- Not: stokta olmayan mal satılınca eksik kadar 'sayim' hareketi eklenir ve belge_id'sine satışın
-- kimliği yazılır; elle yapılan sayımlardan böyle ayırt edilir.
