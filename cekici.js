import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';

// URL'yi doğrudan buraya sabitliyoruz (hata ihtimalini sıfırlamak için)
const supabaseUrl = 'https://supabase.co';
const supabaseKey = (process.env.SUPABASE_KEY || '').trim();
const rssUrl = (process.env.RSS_URL || '').trim();

const parser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  }
});

const supabase = createClient(supabaseUrl, supabaseKey);

async function ilanlariGuncelle() {
  try {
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

    const { error } = await supabase
      .from('ilanlar')
      .upsert(islenecekIlanlar, { onConflict: 'link', ignoreDuplicates: true });

    if (error) throw error;
    console.log('Başarıyla tamamlandı!');
  } catch (err) {
    console.error('Hata mesajı:', err.message);
    if (err.cause) console.error('Asıl sebep:', err.cause);
    process.exit(1);
  }
}

ilanlariGuncelle();
