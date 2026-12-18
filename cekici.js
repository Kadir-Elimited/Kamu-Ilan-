import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';

const parser = new Parser();
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

async function ilanlariGuncelle() {
  try {
    console.log('Kariyer Kapısı RSS taranıyor...');
    const feed = await parser.parseURL(process.env.RSS_URL);

    const islenecekIlanlar = feed.items.map((item) => ({
      baslik: item.title?.trim() || 'Başlıksız İlan',
      kurum: item.creator || item.author || 'Kamu Kurumu',
      link: item.link?.trim(),
      yayin_tarihi: item.isoDate ? new Date(item.isoDate).toISOString() : new Date().toISOString(),
      kaynak: 'Kariyer Kapısı'
    })).filter(ilan => ilan.link);

    const { error } = await supabase
      .from('ilanlar')
      .upsert(islenecekIlanlar, { onConflict: 'link', ignoreDuplicates: true });

    if (error) throw error;
    console.log(`${islenecekIlanlar.length} ilan kontrol edildi ve yenileri veritabanına eklendi.`);
  } catch (err) {
    console.error('Hata oluştu:', err.message);
    process.exit(1);
  }
}

ilanlariGuncelle();
