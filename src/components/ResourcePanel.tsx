import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Circle, Plus, Trash2 } from 'lucide-react'
import {
  assignResourceToSubject,
  createResource,
  deleteResource,
  getResources,
  getResourcesForSubject,
  removeResourceFromSubject,
  setResourceCompletion,
} from '../db/database'
import { useAsyncData } from '../hooks/useAsyncData'
import { useI18n } from '../localization/i18n'
import { useConfirm } from './ConfirmDialog'
import type { CourseResource } from '../types/resource'

interface ResourcePanelProps {
  subjectId: string
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'

/**
 * Manages the resources assigned to a single subject: assign an existing
 * central resource, create a new one, remove the subject↔resource relation,
 * and toggle the per-subject completion state. Central resource deletion is
 * offered as a separate, guarded action.
 */
export default function ResourcePanel({ subjectId }: ResourcePanelProps) {
  const { t } = useI18n()
  const confirm = useConfirm()
  const { data, loading, reload } = useAsyncData(async () => {
    const [assigned, all] = await Promise.all([
      getResourcesForSubject(subjectId),
      getResources(),
    ])
    return { assigned, all }
  }, `resources:${subjectId}`, t('resources.loadError'))

  const [selectedResourceId, setSelectedResourceId] = useState('')
  const [newName, setNewName] = useState('')
  const [newPublisher, setNewPublisher] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const assigned = data?.assigned ?? []
  const all = data?.all ?? []
  const assignedIds = new Set(assigned.map((entry) => entry.resource.id))
  const available = all.filter((resource) => !assignedIds.has(resource.id))

  async function run(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(successMessage)
      reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('resources.saveError'))
    } finally {
      setBusy(false)
    }
  }

  function handleAssignExisting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedResourceId) return
    void run(async () => {
      await assignResourceToSubject(selectedResourceId, subjectId)
      setSelectedResourceId('')
    }, t('resources.added'))
  }

  function handleCreateAndAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newName.trim()
    if (!name) return
    void run(async () => {
      const resource = await createResource({ name, publisher: newPublisher })
      await assignResourceToSubject(resource.id, subjectId)
      setNewName('')
      setNewPublisher('')
    }, t('resources.created'))
  }

  async function handleRemove(entry: { resource: { name: string }; relation: CourseResource }) {
    const confirmed = await confirm({
      title: t('confirm.removeTitle'),
      description: `${t('resources.removeConfirmPrefix')}${entry.resource.name}${t('resources.removeConfirmSuffix')}`,
      confirmLabel: t('confirm.remove'),
      cancelLabel: t('confirm.cancel'),
    })
    if (!confirmed) return
    void run(
      () => removeResourceFromSubject(entry.relation.id),
      t('resources.removed'),
    )
  }

  function handleToggle(relation: CourseResource) {
    void run(
      async () => {
        await setResourceCompletion(relation.id, !relation.completed)
      },
      relation.completed ? t('resources.markedIncomplete') : t('resources.markedComplete'),
    )
  }

  async function handleDeleteResource(resource: { id: string; name: string }) {
    const confirmed = await confirm({
      title: t('confirm.deleteTitle'),
      description: `${t('resources.deleteConfirmPrefix')}${resource.name}${t('resources.deleteConfirmSuffix')}`,
      confirmLabel: t('confirm.delete'),
      cancelLabel: t('confirm.cancel'),
      danger: true,
    })
    if (!confirmed) return
    void run(() => deleteResource(resource.id), t('resources.deleted'))
  }

  return (
    <div className="mt-5 space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-xs text-[#315b3d]">
          {notice}
        </div>
      )}

      <form onSubmit={handleAssignExisting} className="rounded-xl border border-slate-200 p-4">
        <p className="text-[11px] font-semibold text-slate-700">{t('resources.addExisting')}</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <select
            value={selectedResourceId}
            onChange={(event) => setSelectedResourceId(event.target.value)}
            disabled={busy || available.length === 0}
            aria-label={t('resources.selectResource')}
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none transition focus:border-[#789f82] disabled:opacity-60"
          >
            <option value="">
              {available.length === 0 ? t('resources.allAssigned') : t('resources.selectResource')}
            </option>
            {available.map((resource) => (
              <option key={resource.id} value={resource.id}>
                {resource.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !selectedResourceId}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={14} />
            {t('resources.add')}
          </button>
        </div>
      </form>

      <form onSubmit={handleCreateAndAdd} className="rounded-xl border border-slate-200 p-4">
        <p className="text-[11px] font-semibold text-slate-700">{t('resources.createTitle')}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder={t('resources.namePlaceholder')}
            aria-label={t('resources.name')}
            maxLength={120}
            className={inputClass}
          />
          <input
            value={newPublisher}
            onChange={(event) => setNewPublisher(event.target.value)}
            placeholder={t('resources.publisherPlaceholder')}
            aria-label={t('resources.publisher')}
            maxLength={80}
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={busy || !newName.trim()}
          className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#244b38] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={14} />
          {t('resources.createAndAdd')}
        </button>
      </form>

      {loading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          {t('resources.loading')}
        </p>
      ) : assigned.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500">
          {t('resources.empty')}
        </p>
      ) : (
        <div className="space-y-2">
          {assigned.map(({ resource, relation }) => (
            <article
              key={relation.id}
              className={`flex items-center gap-3 rounded-xl border px-3 py-3 ${
                relation.completed
                  ? 'border-[#d5e5d8] bg-[#eef5ef]'
                  : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50/70'
              }`}
            >
              <button
                type="button"
                onClick={() => handleToggle(relation)}
                disabled={busy}
                aria-pressed={relation.completed}
                aria-label={relation.completed ? t('resources.markIncomplete') : t('resources.markComplete')}
                className={`flex size-7 shrink-0 items-center justify-center rounded-full border transition ${
                  relation.completed
                    ? 'border-[#8eb49a] bg-[#dcefe0] text-[#315b3d]'
                    : 'border-slate-300 bg-white text-transparent hover:border-[#789b81] hover:bg-[#f3f7f3]'
                } disabled:opacity-60`}
              >
                {relation.completed ? <Check size={15} strokeWidth={2.5} /> : <Circle size={16} />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={`break-words text-xs font-semibold ${relation.completed ? 'text-[#315b3d] line-through' : 'text-slate-800'}`}>
                  {resource.name}
                </p>
                <p className="mt-1 text-[10px] text-slate-500">
                  {resource.publisher ? resource.publisher : t('resources.noPublisher')}
                  {relation.completed ? ` · ${t('resources.done')}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleRemove({ resource, relation })}
                  disabled={busy}
                  aria-label={`${t('resources.remove')} ${resource.name}`}
                  className="rounded-lg px-2.5 py-2 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
                >
                  {t('resources.remove')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteResource(resource)}
                  disabled={busy}
                  title={t('resources.deleteCentral')}
                  aria-label={`${t('resources.deleteCentral')} ${resource.name}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
