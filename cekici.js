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

// Aynı ilanın farklı kaynaklardan çift kaydını önleyen "Parmak İzi" üretici
function parmakIziUret(baslik) {
  return (baslik || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9ğüşıöç]/g, '') // Noktalama ve boşlukları sil
    .slice(0, 75); // İlk 75 karakteri baz al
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

// 2. Kaynak: Resmî Gazete (SBB & Akademik & Kamu Personel İlanları)
async function resmiGazeteCek() {
  try {
    console.log('2/2: Resmî Gazete Çeşitli İlanlar taranıyor...');
    const bugun = new Date();
    const yil = bugun.getFullYear();
    const ay = String(bugun.getMonth() + 1).padStart(2, '0');
    const gun = String(bugun.getDate()).padStart(2, '0');
    
    const rgUrl = `https://resmigazete.gov.tr{yil}/${ay}/${yil}${ay}${gun}-4.htm`;
    const res = await fetch(rgUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });

    if (!res.ok) {
      console.log('Bugüne ait Çeşitli İlanlar sayfası henüz yayımlanmamış.');
      return [];
    }

    const buffer = await res.arrayBuffer();
    let html = new TextDecoder('windows-1254').decode(buffer);
    if (html.includes('Ã')) {
      html = new TextDecoder('utf-8').decode(buffer);
    }

    const ilanlar = [];
    const linkRegex = /<a[^>]+href=["']([^"']+\.(?:htm|html|pdf))["'][^>]*>([\s\S]*?)<\/a>/gi;
    let eslesme;

    while ((eslesme = linkRegex.exec(html)) !== null) {
      let yol = eslesme[1].trim();
      let metin = eslesme[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

      const kamuAnahtarKelimeler = /(personel|memur|sözleşmeli|işçi|öğretim|asistan|uzman|müfettiş|sınav|alım)/i;
      if (metin.length > 15 && kamuAnahtarKelimeler.test(metin)) {
        const tamLink = yol.startsWith('http') 
          ? yol 
          : `https://resmigazete.gov.tr{yil}/${ay}/${yol.replace(/^\.?\//, '')}`;

        ilanlar.push({
          baslik: metin,
          kurum: 'Resmî Gazete / SBB',
          link: tamLink,
          yayin_tarihi: bugun.toISOString(),
          kaynak: 'Resmî Gazete',
          parmak_izi: parmakIziUret(metin)
        });
      }
    }

    return ilanlar;
  } catch (err) {
    console.error('Resmî Gazete hatası:', err.message);
    return [];
  }
}

async function hepsiniGuncelle() {
  try {
    const [kkIlanlar, rgIlanlar] = await Promise.all([
      kariyerKapisiCek(),
      resmiGazeteCek()
    ]);

    // Önce kendi içinde aynı parmak izine sahip olanları tekilleştir (Kariyer Kapısı öncelikli)
    const tekilHarita = new Map();
    for (const ilan of [...kkIlanlar, ...rgIlanlar]) {
      if (!tekilHarita.has(ilan.parmak_izi)) {
        tekilHarita.set(ilan.parmak_izi, ilan);
      }
    }

    const temizIlanListesi = Array.from(tekilHarita.values());
    console.log(`Bulunan: KK (${kkIlanlar.length}), RG (${rgIlanlar.length}) -> Kesişimler elendikten sonra: ${temizIlanListesi.length} tekil ilan.`);

    if (temizIlanListesi.length === 0) return;

    // Hem link hem de parmak_izi çakışmalarını yoksayarak Supabase'e yaz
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

    console.log('Tüm kaynaklar tekilleştirilerek başarıyla Supabase veritabanına kaydedildi!');
  } catch (err) {
    console.error('Genel hata:', err.message);
    process.exit(1);
  }
}

hepsiniGuncelle();
