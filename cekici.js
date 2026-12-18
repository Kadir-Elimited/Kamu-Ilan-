import Parser from 'rss-parser';

const rawUrl = (process.env.SUPABASE_URL || '').trim();
// Eğer URL'nin sonunda /rest/v1/ varsa otomatik temizler:
const baseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const supabaseKey = (process.env.SUPABASE_KEY || '').trim();
const rssUrl = (process.env.RSS_URL || '').trim();

const parser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  }
});

async function ilanlariGuncelle() {
  try {
    console.log('Hedef Supabase adresi uzunluğu:', baseUrl.length);
    console.log('Kariyer Kapısı RSS taranıyor...');
    const feed = await parser.parseURL(rssUrl);

    const islenecekIlanlar = feed.items.map((item) => ({
      baslik: item.title?.trim() || 'Başlıksız İlan',
      kurum: item.creator || item.author || 'Kamu Kurumu',
      link: item.link?.trim(),
      yayin_tarihi: item.isoDate ? new Date(item.isoDate).toISOString() : new Date().toISOString(),
      kaynak: 'Kariyer Kapısı'
    })).filter(ilan => ilan.link);

    console.log(`Toplam ${islenecekIlanlar.length} ilan bulundu, veritabanına aktarılıyor...`);

    const response = await fetch(`${baseUrl}/rest/v1/ilanlar?on_conflict=link`, {
      method: 'POST',
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=ignore-duplicates,return=minimal'
      },
      body: JSON.stringify(islenecekIlanlar)
    });

    if (!response.ok) {
      const hataMetni = await response.text();
      throw new Error(`HTTP ${response.status}: ${hataMetni}`);
    }

    console.log('Başarıyla tamamlandı! İlanlar veritabanına yazıldı.');
  } catch (err) {
    console.error('Hata mesajı:', err.message);
    if (err.cause) console.error('Teknik detay:', err.cause);
    process.exit(1);
  }
}

ilanlariGuncelle();
