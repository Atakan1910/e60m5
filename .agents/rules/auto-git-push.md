---
trigger: always_on
---

# Otomatik GitHub Commit & Push Kuralı

Bu çalışma alanında (`3de60`) yapılan **her görev / prompt sonunda** aşağıdaki adımlar otomatik ve kesintisiz olarak uygulanır:

1. **Değişiklik Kontrolü:** `git status --short` ile çalışma alanındaki değişiklikleri kontrol et.
2. **Güvenlik Kontrolü:** `.env`, API anahtarı, secret veya kimlik bilgisi içeren dosyaların stage edilmediğinden emin ol.
3. **Commit:** Değişiklik varsa ilgili dosyaları stage et (`git add`) ve yapılan işi özetleyen net, açıklayıcı bir commit mesajıyla `git commit` çalıştır. Değişiklik yoksa boş commit atma.
4. **GitHub'a Gönderim:** Aktif branch'i `git push` ile `origin` (`https://github.com/Atakan1910/e60m5.git`) deposuna gönder.
5. **Güvenlik Sınırı:** Asla `--force` veya geçmişi ezen yıkıcı git komutları kullanma. Push çakışması (non-fast-forward) olursa zorlama; durumu raporla.
6. **Raporlama:** Kapanış raporunda commit hash'ini ve push sonucunu belirt.
