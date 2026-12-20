async function resmiGazeteCek() {
  try {
    console.log('2/2: Resmî Gazete taranıyor...');
    const ilanlar = [];
    const protokol = 'https:/';
    const domain = 'www.resmigazete.gov.tr';

    for (let gunFarki = 0; gunFarki < 4; gunFarki++) {
      const tarih = new Date(Date.now() + 3 * 60 * 60 * 1000 - gunFarki * 86400000);
      const yil = tarih.getUTCFullYear();
      const ay = String(tarih.getUTCMonth() + 1).padStart(2, '0');
      const gun = String(tarih.getUTCDate()).padStart(2, '0');

      const klasorYolu = [protokol, domain, 'ilanlar', 'eskiilanlar', yil, ay].join('/');
      const rgUrl = `${klasorYolu}/${yil}${ay}${gun}-4.htm`;

      const res = await fetch(rgUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });

      if (!res.ok) continue;

      const buffer = await res.arrayBuffer();
      let html = new TextDecoder('windows-1254').decode(buffer);
      if (html.includes('Ã')) {
        html = new TextDecoder('utf-8').decode(buffer);
      }

      // Tüm <a> etiketlerini yakala (uzantı kısıtlaması olmadan)
      const linkRegex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let eslesme;

      while ((eslesme = linkRegex.exec(html)) !== null) {
        let yol = eslesme[1].trim();
        let hamMetin = eslesme[2].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
        let kucukMetin = hamMetin.toLocaleLowerCase('tr-TR');

        // Türkçe küçük harfe çevrilmiş metin üzerinden geniş kamu ilanı kontrolü
        const kamuMi = /(personel|memur|sözleşmeli|işçi|öğretim|asistan|uzman|müfettiş|sınav|alım|üniversite|bakanlığı|başkanlığı|müdürlüğü)/.test(kucukMetin);
        const icraIhaleMi = /(icra|ihale|mahkeme|iflas|artırma|eksiltme|kayyum|tebligat)/.test(kucukMetin);

        if (hamMetin.length > 15 && kamuMi && !icraIhaleMi && !yol.startsWith('#') && !yol.startsWith('javascript')) {
          const tamLink = yol.startsWith('http')
            ? yol
            : `${klasorYolu}/${yol.replace(/^\.?\//, '')}`;

          ilanlar.push({
            baslik: hamMetin,
            kurum: 'Resmî Gazete / SBB',
            link: tamLink,
            yayin_tarihi: tarih.toISOString(),
            kaynak: 'Resmî Gazete',
            parmak_izi: parmakIziUret(hamMetin)
          });
        }
      }
    }

    return ilanlar;
  } catch (err) {
    console.error('Resmî Gazete hatası:', err.message);
    return [];
  }
}
