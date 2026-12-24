import { addCategory, addSubject, deduplicateCourseData, getCategories, getSettings, getSubjects, saveSetting } from '../db/database'
import { getStudyTopics, saveStudyTopics } from './topics'
import type { StudyTopic } from '../types/study'
import { createId } from '../utils/id'
import { normalizeText } from '../utils/normalize'

type SeedTopic = { name: string; priority?: 'high' | 'normal' }
type SeedCourse = { exam: 'TYT' | 'AYT' | 'YDT'; subject: string; topics: SeedTopic[] }

export const CURRICULUM_SEED_KEY = 'yks.curriculumSeed.v2'
const high = (name: string): SeedTopic => ({ name, priority: 'high' })
const normal = (name: string): SeedTopic => ({ name, priority: 'normal' })

/**
 * Starter topic pool compiled from published TYT/AYT/YDT curricula and
 * historical question-distribution analyses. "high" means historically
 * frequent/strategically foundational, never a promise about a future exam.
 */
export const DEFAULT_YKS_COURSES: SeedCourse[] = [
  // TYT
  { exam: 'TYT', subject: 'Türkçe', topics: [
    high('Paragrafta Anlam'), high('Cümlede Anlam'), high('Sözcükte Anlam'),
    high('Yazım Kuralları'), high('Noktalama İşaretleri'), normal('Ses Bilgisi'),
    normal('Sözcükte Yapı ve Ekler'), normal('Sözcük Türleri'), normal('Fiiller'),
    normal('Fiilimsiler'), normal('Cümlenin Ögeleri'), normal('Cümle Türleri'),
    normal('Anlatım Bozuklukları'), normal('Sözel Mantık'),
  ] },
  { exam: 'TYT', subject: 'Matematik', topics: [
    high('Temel Kavramlar ve Sayı Kümeleri'), high('Problemler'), high('Birinci Dereceden Denklemler ve Eşitsizlikler'),
    high('Üslü ve Köklü İfadeler'), normal('Sayı Basamakları'), normal('Bölme ve Bölünebilme'),
    normal('EBOB – EKOK'), normal('Rasyonel Sayılar'), normal('Mutlak Değer'),
    normal('Çarpanlara Ayırma'), normal('Oran – Orantı'), normal('Kümeler'),
    normal('Mantık'), normal('Fonksiyonlar'), normal('Polinomlar'),
    normal('İkinci Dereceden Denklemler'), normal('Permütasyon ve Kombinasyon'),
    normal('Olasılık'), normal('Veri ve İstatistik'),
  ] },
  { exam: 'TYT', subject: 'Geometri', topics: [
    high('Açılar ve Üçgenler'), high('Dörtgenler'), high('Katı Cisimler'),
    high('Çokgenler'), normal('Çember ve Daire'), normal('Analitik Geometri'),
    normal('Doğruda ve Üçgende Açılar'), normal('Özel Üçgenler'),
    normal('Üçgende Eşlik ve Benzerlik'), normal('Üçgende Alan'),
  ] },
  { exam: 'TYT', subject: 'Fizik', topics: [
    high('Optik'), high('Hareket ve Kuvvet'), high('Isı, Sıcaklık ve Genleşme'),
    high('Elektrik ve Manyetizma'), normal('Fizik Bilimine Giriş'), normal('Madde ve Özellikleri'),
    normal('İş, Güç ve Enerji'), normal('Basınç'), normal('Kaldırma Kuvveti'),
    normal('Elektrostatik'), normal('Dalgalar'),
  ] },
  { exam: 'TYT', subject: 'Kimya', topics: [
    high('Atom ve Periyodik Sistem'), high('Kimyasal Türler Arası Etkileşimler'),
    high('Kimyanın Temel Kanunları ve Kimyasal Hesaplamalar'), high('Karışımlar'),
    high('Asit, Baz ve Tuz'), normal('Kimya Bilimi'), normal('Maddenin Halleri'),
    normal('Doğa ve Kimya'), normal('Kimya Her Yerde'),
  ] },
  { exam: 'TYT', subject: 'Biyoloji', topics: [
    high('Hücre ve Organeller'), high('Canlıların Temel Bileşenleri'), high('Kalıtım'),
    high('Hücre Bölünmeleri ve Üreme'), normal('Canlıların Ortak Özellikleri'),
    normal('Canlıların Sınıflandırılması'), normal('Hücre Zarından Madde Geçişi'),
    normal('Ekosistem Ekolojisi'), normal('Güncel Çevre Sorunları'),
  ] },
  { exam: 'TYT', subject: 'Tarih', topics: [
    high('İlk ve Orta Çağlarda Türk Dünyası'), high('Türklerin İslamiyet’i Kabulü ve İlk Türk-İslam Devletleri'),
    high('Millî Mücadele'), high('Osmanlı Devleti ve Kültür–Medeniyet'),
    normal('Tarih ve Zaman'), normal('İnsanlığın İlk Dönemleri'),
    normal('İslam Medeniyetinin Doğuşu'), normal('Orta Çağ’da Dünya'),
    normal('Beylikten Devlete Osmanlı'), normal('Dünya Gücü Osmanlı'),
    normal('Değişen Dünya Dengeleri'), normal('XX. Yüzyıl Başlarında Osmanlı'),
    normal('I. Dünya Savaşı'), normal('Atatürk İlke ve İnkılapları'),
  ] },
  { exam: 'TYT', subject: 'Coğrafya', topics: [
    high('Atmosfer, İklim ve Bitki Örtüsü'), high('İç ve Dış Kuvvetler'),
    high('Nüfus, Göç ve Yerleşmeler'), high('Bölgeler ve Harita Bilgisi'),
    high('Afetler'), normal('Dünya’nın Şekli ve Hareketleri'),
    normal('Coğrafi Konum'), normal('Su, Toprak ve Bitkiler'),
    normal('Ekonomik Faaliyetler'), normal('Doğal Kaynaklar'),
  ] },
  { exam: 'TYT', subject: 'Felsefe', topics: [
    high('Felsefenin Alanı'), high('Bilgi Felsefesi'), high('Ahlak Felsefesi'),
    high('Varlık Felsefesi'), normal('Bilim Felsefesi'), normal('Siyaset Felsefesi'),
    normal('Din Felsefesi'), normal('Sanat Felsefesi'),
  ] },
  { exam: 'TYT', subject: 'Din Kültürü ve Ahlak Bilgisi', topics: [
    high('Kur’an-ı Kerim’de Bazı Kavramlar'), high('İnanç'), high('İbadet'),
    normal('Hz. Muhammed’in Hayatı ve Örnekliği'), normal('İslam ve Bilim'),
    normal('Ahlak ve Değerler'), normal('Din, Kültür ve Medeniyet'),
  ] },

  // AYT
  { exam: 'AYT', subject: 'Matematik', topics: [
    high('Trigonometri'), high('Limit'), high('Türev'), high('İntegral'),
    high('Permütasyon, Kombinasyon, Olasılık ve Binom'), high('Fonksiyonlar'),
    high('Logaritma'), normal('Temel Kavramlar ve Sayılar'), normal('Kümeler ve Mantık'),
    normal('Polinomlar'), normal('İkinci Dereceden Denklemler ve Eşitsizlikler'),
    normal('Parabol'), normal('Diziler'),
  ] },
  { exam: 'AYT', subject: 'Geometri', topics: [
    high('Çember ve Daire'), high('Analitik Geometri'), high('Üçgenler'),
    high('Dörtgenler'), high('Katı Cisimler'), normal('Doğruda ve Üçgende Açılar'),
    normal('Özel Üçgenler'), normal('Üçgende Eşlik ve Benzerlik'),
    normal('Çokgenler'), normal('Dönüşüm Geometrisi'),
  ] },
  { exam: 'AYT', subject: 'Fizik', topics: [
    high('Dalga Mekaniği ve Elektromanyetik Dalgalar'),
    high('İndüksiyon, Alternatif Akım ve Transformatörler'),
    high('Çembersel Hareket'), high('Basit Harmonik Hareket'),
    high('Elektrik Alan ve Potansiyel'), normal('Vektörler'),
    normal('Kuvvet, Tork ve Denge'), normal('Kütle Merkezi'),
    normal('İş, Güç ve Enerji'), normal('Atışlar'), normal('İtme ve Momentum'),
    normal('Manyetik Alan ve Manyetik Kuvvet'), normal('Dönme ve Açısal Momentum'),
    normal('Kütle Çekim ve Kepler Yasaları'), normal('Atom Fiziği ve Radyoaktivite'),
    normal('Modern Fizik'), normal('Modern Fiziğin Teknolojideki Uygulamaları'),
  ] },
  { exam: 'AYT', subject: 'Kimya', topics: [
    high('Organik Kimya'), high('Kimyasal Tepkimelerde Denge'),
    high('Kimyasal Tepkimelerde Enerji'), high('Kimyasal Tepkimelerde Hız'),
    high('Asit–Baz Dengesi'), normal('Modern Atom Teorisi'), normal('Gazlar'),
    normal('Sıvı Çözeltiler ve Çözünürlük'), normal('Çözünürlük Dengesi'),
    normal('Kimya ve Elektrik'), normal('Karbon Kimyasına Giriş'),
    normal('Atom ve Periyodik Sistem'), normal('Kimyasal Hesaplamalar'),
    normal('Kimyasal Türler Arası Etkileşimler'), normal('Maddenin Halleri ve Karışımlar'),
  ] },
  { exam: 'AYT', subject: 'Biyoloji', topics: [
    high('Sistemler'), high('Nükleik Asitler (DNA ve RNA)'),
    high('Genden Proteine ve Protein Sentezi'), high('Komünite ve Popülasyon Ekolojisi'),
    normal('Sinir Sistemi'), normal('Endokrin Sistem ve Hormonlar'),
    normal('Duyu Organları'), normal('Destek ve Hareket Sistemi'),
    normal('Sindirim Sistemi'), normal('Dolaşım ve Bağışıklık Sistemi'),
    normal('Solunum Sistemi'), normal('Üriner Sistem'),
    normal('Üreme Sistemi ve Embriyonik Gelişim'), normal('Bitki Biyolojisi'),
    normal('Fotosentez ve Hücresel Solunum'), normal('Genetik Şifre ve Protein Sentezi'),
  ] },
  { exam: 'AYT', subject: 'Türk Dili ve Edebiyatı', topics: [
    high('Şiir Bilgisi ve Söz Sanatları'), high('Divan Edebiyatı'),
    high('Tanzimat Edebiyatı'), high('Millî Edebiyat'),
    high('Cumhuriyet Dönemi Türk Edebiyatı'), normal('Anlam Bilgisi'),
    normal('Edebî Türler'), normal('İslamiyet Öncesi Türk Edebiyatı'),
    normal('Halk Edebiyatı'), normal('Servet-i Fünun Edebiyatı'),
    normal('Fecr-i Âti Edebiyatı'), normal('Dünya Edebiyatı ve Edebî Akımlar'),
    normal('Yazar–Eser Bilgisi'),
  ] },
  { exam: 'AYT', subject: 'Tarih-1', topics: [
    high('Millî Mücadele ve Atatürkçülük'), high('Osmanlı Devleti: Kuruluş ve Yükselme'),
    high('XX. Yüzyıl Başlarında Osmanlı'), normal('Tarih ve Zaman'),
    normal('İlk Türk Devletleri'), normal('Türk-İslam Devletleri'),
    normal('Orta Çağ’da Dünya'), normal('Yeni Çağ’da Avrupa ve Osmanlı'),
    normal('Değişen Dünya Dengeleri'), normal('I. Dünya Savaşı'),
    normal('İki Savaş Arası Dönem'), normal('II. Dünya Savaşı ve Sonrası'),
    normal('Soğuk Savaş Dönemi'), normal('Küreselleşen Dünya'),
  ] },
  { exam: 'AYT', subject: 'Coğrafya-1', topics: [
    high('Nüfus Politikaları ve Yerleşmeler'), high('Ekonomik Faaliyetler ve Türkiye Ekonomisi'),
    normal('Ekosistemler ve Biyoçeşitlilik'), normal('Türkiye’nin İklimi ve Yer Şekilleri'),
    normal('Türkiye’de Nüfus ve Göç'), normal('Bölgeler ve Ülkeler'),
    normal('Küresel Ortam: Bölgeler ve Ülkeler'), normal('Çevre ve Toplum'),
  ] },
  { exam: 'AYT', subject: 'Tarih-2', topics: [
    high('Türk İnkılabı ve Atatürk İlkeleri'), high('Osmanlı Siyasi Tarihi'),
    high('Çağdaş Türk ve Dünya Tarihi'), normal('İlk Çağ Uygarlıkları'),
    normal('İslam Tarihi ve Medeniyeti'), normal('Türk-İslam Devletleri'),
    normal('Avrupa Tarihi'), normal('XX. Yüzyılda Dünya'),
    normal('I. ve II. Dünya Savaşları'), normal('Soğuk Savaş ve Yumuşama Dönemi'),
    normal('Küreselleşen Dünya'),
  ] },
  { exam: 'AYT', subject: 'Coğrafya-2', topics: [
    high('Türkiye’de Ekonomik Faaliyetler'), high('Nüfus, Göç ve Yerleşme'),
    high('Çevre Sorunları ve Sürdürülebilirlik'), normal('Doğal Sistemler'),
    normal('Ekosistemler ve Madde Döngüleri'), normal('Türkiye’nin Coğrafi Konumu'),
    normal('Küresel Ortam ve Bölgeler'), normal('Jeopolitik Konum'),
    normal('Doğal Kaynaklar ve Enerji'), normal('Kültür Bölgeleri ve Turizm'),
  ] },
  { exam: 'AYT', subject: 'Felsefe Grubu', topics: [
    high('Felsefenin Temel Problemleri'), high('Bilgi, Varlık ve Ahlak Felsefesi'),
    high('Psikolojinin Temel Kavramları'), high('Öğrenme, Bellek ve Gelişim'),
    high('Sosyolojinin Temel Kavramları'), high('Toplumsal Yapı ve Değişme'),
    high('Mantık ve Akıl Yürütme'), normal('Bilim, Siyaset ve Din Felsefesi'),
    normal('Psikolojide Araştırma Yöntemleri'), normal('Kültür ve Toplumsallaşma'),
    normal('Önermeler ve Sembolik Mantık'),
  ] },
  { exam: 'AYT', subject: 'Din Kültürü / İlave Felsefe', topics: [
    high('İslam ve Bilgi'), high('İnanç, İbadet ve Ahlak'),
    high('Kur’an’da İnsan ve Toplum'), normal('Hz. Muhammed ve Örnekliği'),
    normal('İslam Düşüncesinde Yorumlar'), normal('Din, Kültür ve Medeniyet'),
    normal('Din Felsefesi'), normal('Din ve Bilim'),
  ] },

  // YDT languages. Test skill topics are shared; examples/materials remain language-specific.
  ...(['İngilizce', 'Almanca', 'Fransızca', 'Arapça', 'Rusça'] as const).map((language) => ({
    exam: 'YDT' as const,
    subject: language,
    topics: [
      high('Reading Comprehension / Okuduğunu Anlama'), high('Vocabulary / Kelime Bilgisi'),
      high('Sentence Completion / Cümle Tamamlama'), high('Cloze Test'),
      normal('Grammar / Dil Bilgisi'), normal('Tenses / Zamanlar'),
      normal('Modals ve Conditionals'), normal('Passive Voice / Edilgen Yapı'),
      normal('Relative ve Noun Clauses'), normal('Gerund ve Infinitive'),
      normal('Prepositions ve Conjunctions'), normal('Paragraph Completion'),
      normal('Dialogue Completion'), normal('Translation / Çeviri'),
      normal('Restatement / Anlamca En Yakın Cümle'),
      normal('Irrelevant Sentence / Anlam Akışını Bozan Cümle'),
      normal('Paragraph Flow / Paragraf Akışı'),
    ],
  })),
]

function matchesSubjectName(existingName: string, targetName: string, exam: string): boolean {
  const existing = normalizeText(existingName)
  const target = normalizeText(targetName)
  return existing === target || existing === normalizeText(`${exam} ${targetName}`)
}

const COURSE_DEDUP_SEED_KEY = 'yks.courseDedup.v1'

let seedPromise: Promise<void> | undefined

async function performCurriculumSeed(force = false): Promise<void> {
  const settings = await getSettings()
  const seedDone = settings.some((setting) => setting.key === CURRICULUM_SEED_KEY && setting.value === 'done')
  const dedupDone = settings.some((setting) => setting.key === COURSE_DEDUP_SEED_KEY && setting.value === 'done')

  if (!force && seedDone) {
    if (!dedupDone) {
      // One-time repair for repeated course rows from legacy/imported data.
      await deduplicateCourseData()
      await saveSetting(COURSE_DEDUP_SEED_KEY, 'done')
    }
    return
  }

  await deduplicateCourseData()
  await saveSetting(COURSE_DEDUP_SEED_KEY, 'done')

  const categories = await getCategories()
  for (const exam of ['TYT', 'AYT', 'YDT'] as const) {
    if (!categories.some((category) => normalizeText(category.name) === normalizeText(exam))) {
      categories.push(await addCategory(exam))
    }
  }

  const subjects = await getSubjects()
  const subjectIdByCourse = new Map<string, string>()
  for (const course of DEFAULT_YKS_COURSES) {
    const category = categories.find((item) => normalizeText(item.name) === normalizeText(course.exam))
    if (!category) continue
    let subject = subjects.find((item) => item.categoryId === category.id && matchesSubjectName(item.name, course.subject, course.exam))
    if (!subject) {
      subject = await addSubject(course.subject, category.id)
      subjects.push(subject)
    }
    subjectIdByCourse.set(`${course.exam}:${normalizeText(course.subject)}`, subject.id)
  }

  const existingTopics = await getStudyTopics()
  const nextTopics: StudyTopic[] = [...existingTopics]
  const topicIndexByKey = new Map<string, number>()
  existingTopics.forEach((topic, index) => {
    const key = `${topic.subjectId}:${normalizeText(topic.name)}`
    if (!topicIndexByKey.has(key)) topicIndexByKey.set(key, index)
  })
  const now = new Date().toISOString()

  for (const course of DEFAULT_YKS_COURSES) {
    const subjectId = subjectIdByCourse.get(`${course.exam}:${normalizeText(course.subject)}`)
    if (!subjectId) continue
    for (const seedTopic of course.topics) {
      const key = `${subjectId}:${normalizeText(seedTopic.name)}`
      const existingIndex = topicIndexByKey.get(key)
      if (existingIndex !== undefined) {
        const existing = nextTopics[existingIndex]
        if (seedTopic.priority === 'high' && existing.priority !== 'high') {
          nextTopics[existingIndex] = { ...existing, priority: 'high', updatedAt: now }
        }
        continue
      }
      topicIndexByKey.set(key, nextTopics.length)
      nextTopics.push({
        id: createId(),
        subjectId,
        name: seedTopic.name,
        completed: false,
        priority: seedTopic.priority ?? 'normal',
        createdAt: now,
        updatedAt: now,
      })
    }
  }

  await saveStudyTopics(nextTopics)
  await saveSetting(CURRICULUM_SEED_KEY, 'done')
}

/**
 * Ensures the default YKS categories, subjects and topic lists exist.
 * `force` is used by the explicit data-reset flow to rebuild defaults even
 * when a seed marker was left by an earlier version.
 * The promise is shared only while a seed is in progress, not for the entire
 * lifetime of the page, so a later reset can run the seeder again.
 */
export function seedDefaultYksCurriculum(options: { force?: boolean } = {}): Promise<void> {
  if (!seedPromise) {
    seedPromise = performCurriculumSeed(options.force ?? false).finally(() => {
      seedPromise = undefined
    })
  }
  return seedPromise
}
