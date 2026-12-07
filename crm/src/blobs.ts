// Files kept for applications: CVs, documents and the CV saved in an applicant's account.
// With the R2 bucket bound (FILES) they go to R2 under a path key. Without it they are kept
// in the database in 1 MB parts, up to 5 MB a file, under a key "db:<id>". Every reader and
// deleter goes through here, so the rest of the portal doesn't care which one is in use.
import { type Env, randomHex } from './util'

const PART = 1_000_000
/** The largest file kept in the database (without R2). */
export const DB_FILE_MAX = 5 * 1024 * 1024

/** The largest file that can be kept, given a wanted limit in bytes. */
export const fileLimit = (env: Env, wanted: number) => (env.FILES ? wanted : Math.min(wanted, DB_FILE_MAX))

/** Keeps a file and returns its key. prefix: "cv", "docs" or "profile-cv". */
export async function putBlob(env: Env, prefix: string, data: Uint8Array | File, meta: { name: string; type: string; ext?: string }): Promise<string> {
  if (env.FILES) {
    const key = `${prefix}/${new Date().toISOString().slice(0, 7)}/${randomHex(16)}${meta.ext ? `.${meta.ext}` : ''}`
    await env.FILES.put(key, data instanceof Uint8Array ? data : data.stream(), { httpMetadata: { contentType: meta.type }, customMetadata: { name: meta.name } })
    return key
  }
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer())
  if (bytes.length > DB_FILE_MAX) throw new Error('File too large for database storage')
  const r = await env.DB.prepare('INSERT INTO blobs (name, type, size) VALUES (?, ?, ?)').bind(meta.name, meta.type, bytes.length).run()
  const id = Number(r.meta.last_row_id)
  const parts = []
  for (let i = 0, n = 0; i < bytes.length || n === 0; i += PART, n++) parts.push(env.DB.prepare('INSERT INTO blob_parts (blob_id, n, data) VALUES (?, ?, ?)').bind(id, n, bytes.slice(i, i + PART)))
  await env.DB.batch(parts)
  return `db:${id}`
}

const dbId = (key: string) => (/^db:\d+$/.test(key) ? Number(key.slice(3)) : null)

/** The file's bytes, or null when it is gone. */
export async function readBlob(env: Env, key: string): Promise<Uint8Array | null> {
  const id = dbId(key)
  if (id === null) {
    const obj = env.FILES ? await env.FILES.get(key) : null
    return obj ? new Uint8Array(await obj.arrayBuffer()) : null
  }
  const parts = await env.DB.prepare('SELECT data FROM blob_parts WHERE blob_id = ? ORDER BY n').bind(id).all<{ data: ArrayBuffer | number[] }>()
  if (!parts.results.length) return null
  const chunks = parts.results.map((p) => (p.data instanceof ArrayBuffer ? new Uint8Array(p.data) : Uint8Array.from(p.data as number[])))
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0))
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

/** A response body for the file (streamed from R2), or null when it is gone. */
export async function openBlob(env: Env, key: string): Promise<ReadableStream | Uint8Array | null> {
  if (dbId(key) === null) return env.FILES ? (await env.FILES.get(key))?.body ?? null : null
  return readBlob(env, key)
}

export async function deleteBlob(env: Env, key: string | null | undefined) {
  if (!key) return
  const id = dbId(key)
  if (id === null) { await env.FILES?.delete(key); return }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM blob_parts WHERE blob_id = ?').bind(id),
    env.DB.prepare('DELETE FROM blobs WHERE id = ?').bind(id),
  ])
}
