import { supabase } from './supabase'
import { REVIEW_BUCKET } from './storage'
import type { ReviewMaterial, Flashcard, PracticeItem } from '@/types'

/**
 * Offline review cache.
 *
 * Learners can "download" the reviewer materials they uploaded (the source
 * file plus the generated flashcards and practice items) into IndexedDB. The
 * offline review page then renders everything from this local cache, so it
 * works with no network connection.
 *
 * Two object stores keep the lightweight list cheap to read: `meta` holds the
 * list-view fields, while `data` holds the heavier blobs and generated content.
 */

const DB_NAME = 'pharmora-offline'
const DB_VERSION = 1
const META_STORE = 'meta'
const DATA_STORE = 'data'

export interface OfflineReviewerMeta {
  id: string
  title: string
  subject: string
  folderName: string | null
  sourceFilename: string | null
  mimeType: string | null
  fileSize: number | null
  hasFile: boolean
  flashcardCount: number
  practiceCount: number
  downloadedAt: string
}

export interface OfflineReviewer extends OfflineReviewerMeta {
  fileBlob: Blob | null
  extractedText: string | null
  flashcards: Flashcard[]
  practiceItems: PracticeItem[]
}

interface MetaRecord extends OfflineReviewerMeta {}
interface DataRecord {
  id: string
  fileBlob: Blob | null
  extractedText: string | null
  flashcards: Flashcard[]
  practiceItems: PracticeItem[]
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(DATA_STORE)) {
        db.createObjectStore(DATA_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function runStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    db =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeName, mode)
        const request = fn(transaction.objectStore(storeName))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      }),
  )
}

export async function listOfflineReviewers(): Promise<OfflineReviewerMeta[]> {
  const records = await runStore<MetaRecord[]>(META_STORE, 'readonly', store =>
    store.getAll(),
  )
  return (records || []).sort(
    (a, b) => new Date(b.downloadedAt).getTime() - new Date(a.downloadedAt).getTime(),
  )
}

export async function isMaterialOffline(materialId: string): Promise<boolean> {
  const record = await runStore<MetaRecord | undefined>(META_STORE, 'readonly', store =>
    store.get(materialId),
  )
  return Boolean(record)
}

export async function getOfflineReviewer(
  materialId: string,
): Promise<OfflineReviewer | null> {
  const [meta, data] = await Promise.all([
    runStore<MetaRecord | undefined>(META_STORE, 'readonly', store => store.get(materialId)),
    runStore<DataRecord | undefined>(DATA_STORE, 'readonly', store => store.get(materialId)),
  ])
  if (!meta) return null
  return {
    ...meta,
    fileBlob: data?.fileBlob ?? null,
    extractedText: data?.extractedText ?? null,
    flashcards: data?.flashcards ?? [],
    practiceItems: data?.practiceItems ?? [],
  }
}

export async function saveOfflineReviewer(
  meta: OfflineReviewerMeta,
  data: DataRecord,
): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([META_STORE, DATA_STORE], 'readwrite')
    transaction.objectStore(META_STORE).put(meta)
    transaction.objectStore(DATA_STORE).put(data)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function removeOfflineReviewer(materialId: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([META_STORE, DATA_STORE], 'readwrite')
    transaction.objectStore(META_STORE).delete(materialId)
    transaction.objectStore(DATA_STORE).delete(materialId)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
  })
}

function buildMeta(
  material: ReviewMaterial,
  folderName: string | null,
  flashcards: Flashcard[],
  practiceItems: PracticeItem[],
  hasFile: boolean,
): OfflineReviewerMeta {
  return {
    id: material.id,
    title: material.title,
    subject: material.subject,
    folderName,
    sourceFilename: material.source_filename,
    mimeType: material.mime_type,
    fileSize: material.file_size,
    hasFile,
    flashcardCount: flashcards.length,
    practiceCount: practiceItems.length,
    downloadedAt: new Date().toISOString(),
  }
}

/**
 * Download a single reviewer (file + generated study content) into the offline
 * cache so it can be reviewed without a connection.
 */
export async function downloadReviewerOffline(
  material: ReviewMaterial,
): Promise<OfflineReviewerMeta> {
  const [fileResult, flashcardsResult, practiceResult, folderResult] =
    await Promise.all([
      material.file_uri
        ? supabase.storage.from(REVIEW_BUCKET).download(material.file_uri)
        : Promise.resolve({ data: null as Blob | null, error: null }),
      supabase.from('flashcards').select('*').eq('material_id', material.id),
      supabase.from('practice_items').select('*').eq('material_id', material.id),
      material.subject_folder_id
        ? supabase.from('user_subjects').select('name').eq('id', material.subject_folder_id).maybeSingle()
        : Promise.resolve({ data: null as { name: string } | null, error: null }),
    ])

  if (fileResult.error) throw new Error(fileResult.error.message)
  if (flashcardsResult.error) throw new Error(flashcardsResult.error.message)
  if (practiceResult.error) throw new Error(practiceResult.error.message)
  if (folderResult.error) throw new Error(folderResult.error.message)

  const flashcards = (flashcardsResult.data || []) as Flashcard[]
  const practiceItems = (practiceResult.data || []) as PracticeItem[]
  const fileBlob = fileResult.data && fileResult.data.size > 0 ? fileResult.data : null
  const folderName =
    (folderResult.data?.name as string | null) || material.subject_folder_id || null

  const meta = buildMeta(material, folderName, flashcards, practiceItems, Boolean(fileBlob))
  await saveOfflineReviewer(
    meta,
    {
      id: material.id,
      fileBlob,
      extractedText: material.extracted_text ?? null,
      flashcards,
      practiceItems,
    },
  )
  return meta
}
