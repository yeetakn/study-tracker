import { useI18n, type Language } from '../localization/i18n'
import { useEffect, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import {
  BookOpen,
  Check,
  Save,
  FolderPlus,
  Pencil,
  Plus,
  Settings,
  Trash2,
  Moon,
  Sun,
  Palette,
  Upload,
  X,
} from 'lucide-react'
import {
  addCategory,
  addSubject,
  deleteCategory,
  deleteSubject,
  getCategories,
  getSubjects,
  mergeBackupData,
  renameCategory,
  renameSubject,
  resetAllData,
  updateSubjectCategory,
} from '../db/database'
import type { Category, Subject } from '../types/study'
import { downloadBackup, readBackupFile } from '../services/backup'
import type { BackupImportResult } from '../types/backup'
import { ACCENT_PALETTE, useAppearance } from '../appearance/AppearanceContext'
import { isSqliteRuntime } from '../db/sqliteAdapter'
import type { AccentName, ThemeMode } from '../appearance/AppearanceContext'
import { DEFAULT_YKS_COURSES, seedDefaultYksCurriculum } from '../services/yksCurriculum'

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'
const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50'

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : (document.documentElement.lang === 'tr' ? 'İşlem tamamlanamadı. Lütfen tekrar dene.' : 'The operation could not be completed. Please try again.')
}

export default function SettingsPage() {
  const { language, isLanguageLoaded, setLanguage, t } = useI18n()
  const { theme, accent, setTheme, setAccent } = useAppearance()
  const tr = language === 'tr'
  const copy = {
    appearance: tr ? 'Görünüm' : 'Appearance',
    appearanceDescription: tr ? 'Uygulamanın temasını ve vurgu rengini kişiselleştir.' : 'Customize the app theme and accent color.',
    theme: tr ? 'Tema' : 'Theme',
    light: tr ? 'Açık' : 'Light',
    dark: tr ? 'Koyu' : 'Dark',
    accent: tr ? 'Aksan rengi' : 'Accent color',
    categories: tr ? 'Kategoriler' : 'Categories',
    categoriesDescription: tr ? 'Derslerini kendi oluşturduğun gruplara ayır. Herhangi bir kategori oluşturmak zorunlu değil.' : 'Group your subjects as you like. Creating categories is optional.',
    newCategory: tr ? 'Yeni kategori adı' : 'New category name',
    addCategory: tr ? 'Kategori ekle' : 'Add category',
    categoriesLoading: tr ? 'Kategoriler yükleniyor…' : 'Loading categories…',
    noCategories: tr ? 'Henüz kategori oluşturulmadı. İstersen yukarıdan bir kategori oluşturabilir veya kategorisiz ders ekleyebilirsin.' : 'No categories yet. Create one above or add a subject without a category.',
    subjectCount: tr ? 'ders' : 'subjects',
    newCategoryLabel: tr ? 'Yeni kategori adı' : 'New category name',
    save: tr ? 'Kaydet' : 'Save', cancel: tr ? 'İptal' : 'Cancel',
    rename: tr ? 'Adını değiştir' : 'Rename', delete: tr ? 'Sil' : 'Delete',
    languageTitle: tr ? 'Dil tercihi' : 'Language preference',
    languageDescription: tr ? 'Uygulamanın arayüz dilini seç. Tercihin kaydedilir.' : 'Choose the interface language. Your preference is saved.',
    subjects: tr ? 'Dersler' : 'Subjects',
    subjectsDescription: tr ? 'Bir ders bir kategoriye bağlı olabilir veya kategorisiz kalabilir. Aynı kategori içinde yinelenen ders adlarına izin verilmez.' : 'A subject can belong to a category or remain uncategorized. Duplicate subject names within the same category are not allowed.',
    subjectName: tr ? 'Ders adı' : 'Subject name',
    subjectPlaceholder: tr ? 'Örn. İleri Matematik' : 'e.g. Advanced Mathematics',
    categoryOptional: tr ? 'Kategori (isteğe bağlı)' : 'Category (optional)',
    uncategorized: tr ? 'Kategorisiz' : 'Uncategorized',
    addSubject: tr ? 'Ders ekle' : 'Add subject',
    subjectsLoading: tr ? 'Dersler yükleniyor…' : 'Loading subjects…',
    noSubjects: tr ? 'Henüz ders eklenmemiş. Varsayılan YKS dersleri ilk açılışta eklenir; istersen buradan kendi derslerini oluşturabilirsin.' : 'No subjects yet. Default YKS subjects are added on first launch; you can also add your own here.',
    backup: tr ? 'Veri yedekleme' : 'Data backup',
    backupDescription: isSqliteRuntime()
      ? (tr ? 'JSON yedekleri işletim sisteminin Belgeler dizinindeki Study Tracker/Yedekler klasörüne kaydedilir. Tarayıcı sürümündeki IndexedDB verilerini buraya JSON yedeğiyle taşıyabilirsin. Masaüstü sürümü SQLite kullanır.' : 'JSON backups are saved under the OS-resolved Documents/Study Tracker/Backups folder. You can move browser IndexedDB data here using a JSON backup. The desktop app uses SQLite.')
      : (tr ? 'Kategorilerini, derslerini, çalışma kayıtlarını ve ayarlarını JSON dosyası olarak sakla veya bir yedeği geri yükle.' : 'Export your categories, subjects, study records, and settings to a JSON file, or restore a backup.'),
    busy: tr ? 'İşlem sürüyor…' : 'Working…', downloadBackup: tr ? 'JSON yedeğini kaydet' : 'Save JSON backup',
    restoreBackup: tr ? 'Yedekten geri yükle' : 'Restore from backup',
    dataSafety: tr ? 'Veri güvenliği:' : 'Data safety:',
    dataSafetyDescription: tr ? 'Geri yükleme mevcut verilerini silmez. Yinelenen çalışma kayıtları atlanır; konu listeleri ve tamamlanma durumları birleştirilir. Eski JSON yedekleri de desteklenir.' : 'Restoring does not delete existing data. Duplicate study records are skipped; topic lists and completion states are merged. Older JSON backup formats are also supported.',
    danger: tr ? 'Tehlikeli alan' : 'Danger zone',
    dangerDescription: tr ? 'Çalışma geçmişin, deneme sonuçların, aylık notların ve kişisel ayarların silinir. Ardından varsayılan TYT, AYT ve YDT dersleri ile konu listeleri yeniden oluşturulur.' : 'Your study history, mock exam results, monthly notes, and personal settings are deleted. Default TYT, AYT, and YDT subjects and topic lists are then recreated.',
    irreversible: tr ? 'Bu işlem geri alınamaz. Önce JSON yedeği al.' : 'This action cannot be undone. Create a JSON backup first.',
    reset: tr ? 'Tüm verileri sıfırla' : 'Reset all data',
    localData: tr ? 'Yerel verilerin hakkında' : 'About your local data',
    localDataDescription: isSqliteRuntime()
      ? (tr ? 'Masaüstü sürümü verilerini cihazındaki SQLite veritabanında saklar. Veritabanı uygulama verileri klasöründedir. JSON yedeklerini düzenli olarak sakla.' : 'The desktop app stores data in a SQLite database on this device, in the app data folder. Keep regular JSON backups.')
      : (tr ? 'Derslerin ve çalışma kayıtların bu tarayıcının IndexedDB depolamasında tutulur. Tarayıcı verilerini temizlemek kayıtlarını silebilir. Düzenli olarak yedek almanı öneririz.' : 'Your subjects and study records are stored in this browser’s IndexedDB. Clearing browser data may delete them. We recommend making regular backups.'),
  }
  const [categories, setCategories] = useState<Category[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newSubjectName, setNewSubjectName] = useState('')
  const [newSubjectCategoryId, setNewSubjectCategoryId] = useState('')
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null)
  const [editingCategoryName, setEditingCategoryName] = useState('')
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null)
  const [editingSubjectName, setEditingSubjectName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const backupInputRef = useRef<HTMLInputElement>(null)
  const [backupBusy, setBackupBusy] = useState(false)

  async function refreshData() {
    const [loadedCategories, loadedSubjects] = await Promise.all([
      getCategories(),
      getSubjects(),
    ])
    setCategories(loadedCategories)
    setSubjects(loadedSubjects)
    setNewSubjectCategoryId((current) =>
      current && loadedCategories.some((category) => category.id === current)
        ? current
        : '',
    )
  }

  useEffect(() => {
    let cancelled = false
    async function loadData() {
      try {
        const [loadedCategories, loadedSubjects] = await Promise.all([
          getCategories(),
          getSubjects(),
        ])
        if (!cancelled) {
          setCategories(loadedCategories)
          setSubjects(loadedSubjects)
        }
      } catch (caught) {
        if (!cancelled) setError(getErrorMessage(caught))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void loadData()
    return () => { cancelled = true }
  }, [])

  async function handleAddCategory(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const category = await addCategory(newCategoryName)
      await refreshData()
      setNewCategoryName('')
      setNewSubjectCategoryId(category.id)
      setMessage(tr ? `"${category.name}" kategorisi oluşturuldu.` : `Category "${category.name}" created.`)
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleRenameCategory(category: Category) {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await renameCategory(category.id, editingCategoryName)
      await refreshData()
      setEditingCategoryId(null)
      setEditingCategoryName('')
      setMessage(tr ? 'Kategori adı güncellendi.' : 'Category name updated.')
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteCategory(category: Category) {
    const attachedCount = subjects.filter((subject) => subject.categoryId === category.id).length
    const confirmed = window.confirm(
      (tr ? `"${category.name}" kategorisi silinsin mi?\n\n` : `Delete category "${category.name}"?\n\n`) +
      (attachedCount > 0
        ? (tr ? `${attachedCount} ders silinmeyecek; kategori olmadan bırakılacak. Çalışma geçmişi korunacak.` : `${attachedCount} subject(s) will remain and become uncategorized. Study history will be preserved.`)
        : (tr ? 'Bu kategoride ders yok.' : 'This category has no subjects.')),
    )
    if (!confirmed) return

    setSaving(true)
    setError('')
    setMessage('')
    try {
      const movedCount = await deleteCategory(category.id)
      await refreshData()
      setMessage(tr ? `Kategori silindi. ${movedCount} ders kategorisiz bırakıldı; çalışma kayıtları korunuyor.` : `Category deleted. ${movedCount} subject(s) are now uncategorized; study records were preserved.`)
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleAddSubject(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await addSubject(newSubjectName, newSubjectCategoryId || undefined)
      await refreshData()
      setNewSubjectName('')
      setMessage(tr ? 'Ders oluşturuldu.' : 'Subject created.')
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleRenameSubject(subject: Subject) {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await renameSubject(subject.id, editingSubjectName)
      await refreshData()
      setEditingSubjectId(null)
      setEditingSubjectName('')
      setMessage(tr ? 'Ders adı güncellendi.' : 'Subject name updated.')
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleMoveSubject(subject: Subject, categoryId: string) {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await updateSubjectCategory(subject.id, categoryId || undefined)
      await refreshData()
      setMessage(tr ? `"${subject.name}" dersinin kategorisi güncellendi.` : `Category updated for subject "${subject.name}".`)
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteSubject(subject: Subject) {
    const confirmed = window.confirm(
      (tr ? `"${subject.name}" dersi silinsin mi?\n\n` : `Delete subject "${subject.name}"?\n\n`) +
      (tr ? 'Derse bağlı çalışma kayıtları varsa silme engellenir; geçmiş kayıtlar otomatik silinmez.' : 'Deletion is blocked if study records are linked to this subject; history is not automatically deleted.'),
    )
    if (!confirmed) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await deleteSubject(subject.id)
      await refreshData()
      setMessage(tr ? `"${subject.name}" dersi silindi.` : `Subject "${subject.name}" deleted.`)
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setSaving(false)
    }
  }

  async function handleDownloadBackup() {
    setBackupBusy(true)
    setError('')
    setMessage('')
    try {
      const savedPath = await downloadBackup()
      setMessage(savedPath
        ? (tr ? `JSON yedeği kaydedildi: ${savedPath}` : `JSON backup saved: ${savedPath}`)
        : (tr ? 'JSON yedeği tarayıcının kayıt konumuna kaydedildi.' : 'JSON backup was saved to the browser save location.'))
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setBackupBusy(false)
    }
  }

  async function handleRestoreFile(file?: File) {
    if (!file) return
    setBackupBusy(true)
    setError('')
    setMessage('')
    try {
      const backup = await readBackupFile(file)
      const confirmed = window.confirm(
        `Yedek dosyası doğrulandı.\n\n` +
        `${tr ? 'Yedek tarihi' : 'Backup date'}: ${new Date(backup.createdAt).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}\n` +
        `${tr ? 'Kategori' : 'Categories'}: ${backup.data.categories.length}\n` +
        `${tr ? 'Ders' : 'Subjects'}: ${backup.data.subjects.length}\n` +
        `${tr ? 'Çalışma kaydı' : 'Study records'}: ${backup.data.records.length}\n` +
        `${tr ? 'Ayar' : 'Settings'}: ${backup.data.settings.length}\n\n` +
        (tr ? 'Mevcut verilerin silinmeyecek. Yeni veriler eklenecek; aynı kimlikli kayıtlar tekrar eklenmeyecek. Konu ilerlemeleri birleştirilecek; yedekteki dil, tema ve aksan rengi de geri yüklenecek. Devam edilsin mi?' : 'Existing data will not be deleted. New data will be added; records with duplicate IDs will be skipped. Topic progress will be merged, and the backup language, theme, and accent will be restored. Continue?'),
      )
      if (!confirmed) return
      const result: BackupImportResult = await mergeBackupData(backup.data)
      const restoredTheme = backup.data.settings.find((setting) => setting.key === 'ui.theme')?.value
      const restoredAccent = backup.data.settings.find((setting) => setting.key === 'ui.accent')?.value
      const restoredLanguage = backup.data.settings.find((setting) => setting.key === 'ui.language')?.value
      if (restoredTheme === 'light' || restoredTheme === 'dark') await setTheme(restoredTheme)
      if (ACCENT_PALETTE.some((item) => item.id === restoredAccent)) await setAccent(restoredAccent as AccentName)
      if (restoredLanguage === 'tr' || restoredLanguage === 'en') await setLanguage(restoredLanguage)
      await refreshData()
      setMessage(
        tr ? `Yedek içe aktarıldı. ${result.categoriesAdded} kategori, ${result.subjectsAdded} ders ve ${result.recordsAdded} çalışma kaydı eklendi; ${result.recordsSkipped} yinelenen kayıt atlandı.` : `Backup imported. Added ${result.categoriesAdded} categories, ${result.subjectsAdded} subjects, and ${result.recordsAdded} study records; skipped ${result.recordsSkipped} duplicates.`,
      )
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setBackupBusy(false)
    }
  }

  async function handleResetAllData() {
    const confirmed = window.confirm(
      (tr ? 'DİKKAT: Çalışma kayıtların, deneme sonuçların, aylık notların ve kişisel ayarların silinecek. Varsayılan TYT, AYT ve YDT dersleri ile konu listeleri yeniden oluşturulacak.\n\nİşlem geri alınamaz. Önce JSON yedeği aldığından emin ol. Devam etmek istiyor musun?' : 'WARNING: Your study records, mock exam results, monthly notes, and personal settings will be deleted. Default TYT, AYT, and YDT subjects and topic lists will be recreated.\n\nThis cannot be undone. Make sure you have a JSON backup first. Continue?'),
    )
    if (!confirmed) return
    const confirmationText = window.prompt(tr ? 'Son onay için aşağıya tam olarak SIFIRLA yaz.' : 'For final confirmation, type RESET exactly below.')
    if (confirmationText !== (tr ? 'SIFIRLA' : 'RESET')) {
      if (confirmationText !== null) setMessage(tr ? 'Sıfırlama iptal edildi. Verilerin değiştirilmedi.' : 'Reset cancelled. Your data was not changed.')
      return
    }

    setBackupBusy(true)
    setError('')
    setMessage('')
    try {
      const deletedCount = await resetAllData()
      // Rebuild the shipped starter curriculum after clearing the database.
      // Do not write the seed marker directly: the seeder must create the
      // categories, subjects and topic rows before marking itself complete.
      await seedDefaultYksCurriculum({ force: true })
      await setTheme('light')
      await setAccent('green')
      // Keep the currently selected interface language as the reset default.
      await setLanguage(language)
      await refreshData()
      setNewCategoryName('')
      setNewSubjectName('')
      setEditingCategoryId(null)
      setEditingSubjectId(null)
      setMessage(tr
        ? `Sıfırlama tamamlandı. ${deletedCount} çalışma kaydı silindi. ${DEFAULT_YKS_COURSES.length} varsayılan dersin ve konu listelerinin tamamı yeniden oluşturuldu.`
        : `Reset complete. Deleted ${deletedCount} study records. All ${DEFAULT_YKS_COURSES.length} default subjects and their topic lists have been recreated.`)
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setBackupBusy(false)
    }
  }

  const categoryNameById = new Map(categories.map((category) => [category.id, category.name]))

  return (
    <div className="space-y-6">
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-sm text-[#315b3d]">{message}</div>}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]"><Palette size={19} /></div>
          <div><h3 className="text-sm font-semibold text-slate-900">{copy.appearance}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{copy.appearanceDescription}</p></div>
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-700">{copy.theme}</p>
            <div className="flex gap-2">
              {(['light', 'dark'] as ThemeMode[]).map((mode) => {
                const active = theme === mode
                const Icon = mode === 'light' ? Sun : Moon
                return <button key={mode} type="button" onClick={() => void setTheme(mode)} className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${active ? 'border-[var(--accent-color)] bg-transparent text-[var(--accent-color)]' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}` } style={active ? { backgroundColor: 'color-mix(in srgb, var(--accent-color) 14%, transparent)' } : undefined}><Icon size={15} />{mode === 'light' ? copy.light : copy.dark}</button>
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-slate-700">{copy.accent}</p>
            <div className="flex flex-wrap items-center gap-3">
              {ACCENT_PALETTE.map((item) => <button key={item.id} type="button" onClick={() => void setAccent(item.id as AccentName)} aria-label={tr ? item.label : item.labelEn} aria-pressed={accent === item.id} title={tr ? item.label : item.labelEn} className={`flex size-9 items-center justify-center rounded-full border-2 transition ${accent === item.id ? 'scale-110 accent-swatch-selected' : 'border-transparent hover:scale-105'}`}><span className="size-6 rounded-full" style={{ backgroundColor: item.color }} /></button>)}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]"><FolderPlus size={19} /></div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{copy.categories}</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">{copy.categoriesDescription}</p>
          </div>
        </div>

        <form onSubmit={handleAddCategory} className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder={copy.newCategory} maxLength={80} required className={inputClass} />
          <button type="submit" disabled={saving || !newCategoryName.trim()} className={`${buttonClass} shrink-0 bg-[#244b38] px-4 py-3 text-white hover:bg-[#193b2a]`}><Plus size={15} />{copy.addCategory}</button>
        </form>

        {loading ? <p className="mt-4 text-sm text-slate-500">{copy.categoriesLoading}</p> : categories.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs leading-5 text-slate-500">{copy.noCategories}</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {categories.map((category) => {
              const editing = editingCategoryId === category.id
              const count = subjects.filter((subject) => subject.categoryId === category.id).length
              return (
                <div key={category.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  {editing ? <input aria-label={copy.newCategoryLabel} autoFocus value={editingCategoryName} onChange={(event) => setEditingCategoryName(event.target.value)} maxLength={80} className={`min-w-0 flex-1 ${inputClass}`} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void handleRenameCategory(category) } if (event.key === 'Escape') setEditingCategoryId(null) }} /> : (
                    <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-800">{category.name}</p><p className="mt-0.5 text-[11px] text-slate-500">{count} {copy.subjectCount}</p></div>
                  )}
                  {editing ? <>
                    <button type="button" disabled={saving} onClick={() => void handleRenameCategory(category)} className={`${buttonClass} text-[#315b3d] hover:bg-[#edf4ee]`}><Check size={14} />{copy.save}</button>
                    <button type="button" onClick={() => { setEditingCategoryId(null); setEditingCategoryName('') }} className={`${buttonClass} text-slate-500 hover:bg-slate-100`}><X size={14} />{copy.cancel}</button>
                  </> : <>
                    <button type="button" disabled={saving} onClick={() => { setEditingCategoryId(category.id); setEditingCategoryName(category.name); setError(''); setMessage('') }} className={`${buttonClass} settings-subject-action`}><Pencil size={14} />{copy.rename}</button>
                    <button type="button" disabled={saving} onClick={() => void handleDeleteCategory(category)} className={`${buttonClass} text-red-600 hover:bg-red-50`}><Trash2 size={14} />{copy.delete}</button>
                  </>}
                </div>
              )
            })}
          </div>
        )}
      </section>


      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {t('settings.languageTitle')}
          </h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {t('settings.languageDescription')}
          </p>
        </div>

        <div className="max-w-sm">
          <label
            htmlFor="interface-language"
            className="text-xs font-medium text-slate-700"
          >
            {t('settings.languageLabel')}
          </label>

          <select
            id="interface-language"
            value={language}
            disabled={!isLanguageLoaded}
            onChange={(event) =>
              void setLanguage(event.target.value as Language)
            }
            className={`${inputClass} mt-1.5`}
          >
            <option value="tr">{t('settings.languageTurkish')}</option>
            <option value="en">{t('settings.languageEnglish')}</option>
          </select>
        </div>
      </section>


      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]"><BookOpen size={19} /></div>
          <div><h3 className="text-sm font-semibold text-slate-900">{copy.subjects}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{copy.subjectsDescription}</p></div>
        </div>

        <form onSubmit={handleAddSubject} className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_auto] sm:items-end">
          <div><label htmlFor="new-subject-name" className="text-xs font-medium text-slate-700">{copy.subjectName}</label><input id="new-subject-name" value={newSubjectName} onChange={(event) => setNewSubjectName(event.target.value)} placeholder={copy.subjectPlaceholder} maxLength={80} required className={`${inputClass} mt-1.5`} /></div>
          <div><label htmlFor="new-subject-category" className="text-xs font-medium text-slate-700">{copy.categoryOptional}</label><select id="new-subject-category" value={newSubjectCategoryId} onChange={(event) => setNewSubjectCategoryId(event.target.value)} className={`${inputClass} mt-1.5`}><option value="">{copy.uncategorized}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
          <button type="submit" disabled={saving || !newSubjectName.trim()} className={`${buttonClass} bg-[#244b38] px-4 py-3 text-white hover:bg-[#193b2a]`}><Plus size={15} />{copy.addSubject}</button>
        </form>

        {loading ? <p className="mt-4 text-sm text-slate-500">{copy.subjectsLoading}</p> : subjects.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs leading-5 text-slate-500">{copy.noSubjects}</p>
        ) : (
          <div className="settings-subject-list mt-4 rounded-xl border border-slate-200">
            {subjects.map((subject) => {
              const editing = editingSubjectId === subject.id
              return (
                <div key={subject.id} className="settings-subject-row flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="settings-subject-icon flex size-9 shrink-0 items-center justify-center rounded-xl"><BookOpen size={17} /></div>
                  {editing ? <input aria-label={tr ? "Yeni ders adı" : "New subject name"} autoFocus value={editingSubjectName} onChange={(event) => setEditingSubjectName(event.target.value)} maxLength={80} className={`min-w-0 flex-1 ${inputClass}`} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void handleRenameSubject(subject) } if (event.key === 'Escape') setEditingSubjectId(null) }} /> : <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium text-slate-800">{subject.name}</p><p className="mt-0.5 text-[11px] text-slate-500">{subject.categoryId ? categoryNameById.get(subject.categoryId) ?? copy.uncategorized : copy.uncategorized}</p></div>}
                  {!editing && <select aria-label={tr ? `${subject.name} kategorisi` : `${subject.name} category`} disabled={saving} value={subject.categoryId ?? ''} onChange={(event) => void handleMoveSubject(subject, event.target.value)} className="max-w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"><option value="">{copy.uncategorized}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>}
                  {editing ? <>
                    <button type="button" disabled={saving} onClick={() => void handleRenameSubject(subject)} className={`${buttonClass} text-[#315b3d] hover:bg-[#edf4ee]`}><Check size={14} />{copy.save}</button>
                    <button type="button" onClick={() => { setEditingSubjectId(null); setEditingSubjectName('') }} className={`${buttonClass} text-slate-500 hover:bg-slate-100`}><X size={14} />{copy.cancel}</button>
                  </> : <>
                    <button type="button" disabled={saving} onClick={() => { setEditingSubjectId(subject.id); setEditingSubjectName(subject.name); setError(''); setMessage('') }} className={`${buttonClass} settings-subject-action`}><Pencil size={14} />{copy.rename}</button>
                    <button type="button" disabled={saving} onClick={() => void handleDeleteSubject(subject)} className={`${buttonClass} text-red-600 hover:bg-red-50`}><Trash2 size={14} />{copy.delete}</button>
                  </>}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]"><Settings size={19} /></div><div><h3 className="text-sm font-semibold text-slate-900">{copy.backup}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{copy.backupDescription}</p></div></div>
        <input ref={backupInputRef} type="file" accept=".json,application/json" className="hidden" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void handleRestoreFile(file) }} />
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" disabled={backupBusy || saving} onClick={() => void handleDownloadBackup()} className={`${buttonClass} bg-[#244b38] px-4 py-3 text-white hover:bg-[#193b2a]`}><Save size={16} />{backupBusy ? copy.busy : copy.downloadBackup}</button>
          <button type="button" disabled={backupBusy || saving} onClick={() => backupInputRef.current?.click()} className={`${buttonClass} border border-slate-200 bg-white px-4 py-3 text-slate-700 hover:bg-slate-50`}><Upload size={16} />{copy.restoreBackup}</button>
        </div>
        <div className="mt-4 rounded-xl bg-[#fafbf9] px-4 py-3"><p className="text-xs leading-5 text-slate-600"><strong>{copy.dataSafety}</strong> {copy.dataSafetyDescription}</p></div>
      </section>

      <section className="rounded-2xl border border-red-200 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600"><Trash2 size={19} /></div><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold text-slate-900">{copy.danger}</h3><p className="mt-2 text-xs leading-6 text-slate-500">{copy.dangerDescription}</p><p className="mt-2 text-xs font-medium text-red-700">{copy.irreversible}</p><button type="button" disabled={backupBusy || saving} onClick={() => void handleResetAllData()} className={`${buttonClass} mt-4 border border-red-200 bg-white px-4 py-2.5 text-red-700 hover:bg-red-50`}><Trash2 size={15} />{backupBusy ? copy.busy : copy.reset}</button></div></div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6"><div className="flex items-start gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><Settings size={19} /></div><div><h3 className="text-sm font-semibold text-slate-900">{copy.localData}</h3><p className="mt-2 text-xs leading-6 text-slate-500">{copy.localDataDescription}</p></div></div></section>
    </div>
  )
}
