import Parser from 'rss-parser';

const rawUrl = (process.env.SUPABASE_URL || '').trim();
const baseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const supabaseKey = (process.env.SUPABASE_KEY || '').trim();
const rssUrl = (process.env.RSS_URL || '').trim();

const parser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  }
});

function parmakIziUret(baslik) {
  return (baslik || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9ğüşıöç]/g, '')
    .slice(0, 75);
}

// 1. Kaynak: Kariyer Kapısı RSS
async function kariyerKapisiCek() {
  try {
    console.log('1/2: Kariyer Kapısı RSS taranıyor...');
    const feed = await parser.parseURL(rssUrl);

    return feed.items.map((item) => {
      const temizBaslik = item.title?.trim() || 'Başlıksız İlan';
      return {
        baslik: temizBaslik,
        kurum: item.creator || item.author || 'Kamu Kurumu',
        link: item.link?.trim(),
        yayin_tarihi: item.isoDate ? new Date(item.isoDate).toISOString() : new Date().toISOString(),
        kaynak: 'Kariyer Kapısı',
        parmak_izi: parmakIziUret(temizBaslik)
      };
    }).filter(ilan => ilan.link && ilan.parmak_izi);
  } catch (err) {
    console.error('Kariyer Kapısı hatası:', err.message);
    return [];
  }
}

// 2. Kaynak: Resmî Gazete / SBB (Son 4 günün Çeşitli İlanları)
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

      console.log(`${gun}.${ay}.${yil} durumu: HTTP ${res.status}`);
      if (!res.ok) continue;

      const buffer = await res.arrayBuffer();
      let html = new TextDecoder('windows-1254').decode(buffer);
      if (html.includes('Ã')) {
        html = new TextDecoder('utf-8').decode(buffer);
      }

      const linkRegex = /<a[^>]+href=["']([^"']+\.(?:htm|html|pdf))["'][^>]*>([\s\S]*?)<\/a>/gi;
      let eslesme;

      while ((eslesme = linkRegex.exec(html)) !== null) {
        let yol = eslesme[1].trim();
        let metin = eslesme[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

        const kamuAnahtarKelimeler = /(personel|memur|sözleşmeli|işçi|öğretim|asistan|uzman|müfettiş|sınav|alım)/i;
        if (metin.length > 15 && kamuAnahtarKelimeler.test(metin)) {
          const tamLink = yol.startsWith('http')
            ? yol
            : `${klasorYolu}/${yol.replace(/^\.?\//, '')}`;

          ilanlar.push({
            baslik: metin,
            kurum: 'Resmî Gazete / SBB',
            link: tamLink,
            yayin_tarihi: tarih.toISOString(),
            kaynak: 'Resmî Gazete',
            parmak_izi: parmakIziUret(metin)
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

// Ana Çalıştırıcı
async function hepsiniGuncelle() {
  try {
    const [kkIlanlar, rgIlanlar] = await Promise.all([
      kariyerKapisiCek(),
      resmiGazeteCek()
    ]);

    const tekilHarita = new Map();
    for (const ilan of [...kkIlanlar, ...rgIlanlar]) {
      if (!tekilHarita.has(ilan.parmak_izi)) {
        tekilHarita.set(ilan.parmak_izi, ilan);
      }
    }

    const temizIlanListesi = Array.from(tekilHarita.values());
    console.log(`Bulunan: KK (${kkIlanlar.length}), RG (${rgIlanlar.length}) -> Tekil toplam: ${temizIlanListesi.length}`);

    if (temizIlanListesi.length === 0) return;

    const response = await fetch(`${baseUrl}/rest/v1/ilanlar?on_conflict=parmak_izi`, {
      method: 'POST',
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=ignore-duplicates,return=minimal'
      },
      body: JSON.stringify(temizIlanListesi)
    });

    if (!response.ok) {
      const hataMetni = await response.text();
      throw new Error(`HTTP ${response.status}: ${hataMetni}`);
    }

    console.log('Başarıyla Supabase veritabanına kaydedildi!');
  } catch (err) {
    console.error('Genel hata:', err.message);
    process.exit(1);
  }
}

hepsiniGuncelle();
