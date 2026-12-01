import type { ReviewMaterial } from '@/types'

type SearchableDeck = {
  material: Pick<ReviewMaterial, 'title' | 'source_filename' | 'subject' | 'subject_folder_id'>
  folderName: string
}

/** Search the whole visible library, not just unfiled decks. Keep its ordering. */
export function searchStudyDecks<T extends SearchableDeck>(
  entries: T[],
  query: string,
  hiddenFolderIds: ReadonlySet<string> = new Set(),
): T[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(({ material, folderName }) => {
    if (material.subject_folder_id && hiddenFolderIds.has(material.subject_folder_id)) return false
    const text = [material.title, material.source_filename, material.subject, folderName]
      .filter(Boolean).join(' ').toLocaleLowerCase()
    return terms.every(term => text.includes(term))
  })
}
