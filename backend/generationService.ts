// Minimal helpers to manage Generations and attach Images
// Keep types permissive to avoid tight coupling; caller validates inputs.

export async function getOrCreateGeneration(
  supabase: any,
  userId: string,
  generationId: string,
  payload: {
    requestId: string
    prompt: string
    provider: string
    model: string
    options: any
    count: number
    referencesCount: number
  }
): Promise<{ ok: true } | { ok: false; forbidden: true }> {
  const now = new Date().toISOString()
  const { data: existingRows, error: existingErr } = await supabase
    .from('generations')
    .select('id, user_id, options')
    .eq('id', generationId)

  if (existingErr) throw new Error(existingErr.message)

  const existing = Array.isArray(existingRows) ? (existingRows[0] as any) : null
  if (existing) {
    if (existing.user_id !== userId) {
      return { ok: false, forbidden: true }
    }
    // Touch lastActivityAt to indicate activity on this batch
    const nextOptions = { ...(existing.options || {}), lastActivityAt: now }
    const { error: updErr } = await supabase
      .from('generations')
      .update({ options: nextOptions })
      .eq('id', generationId)
    if (updErr) throw new Error(updErr.message)
    return { ok: true }
  }

  const { error: genErr } = await supabase
    .from('generations')
    .insert({
      id: generationId,
      user_id: userId,
      request_id: payload.requestId,
      prompt: payload.prompt,
      provider: payload.provider,
      model: payload.model,
      options: { ...(payload.options || {}), lastActivityAt: now },
      count: payload.count,
      references_count: payload.referencesCount,
    })
  if (genErr) throw new Error(genErr.message)

  return { ok: true }
}

export async function saveImageToGeneration(
  supabase: any,
  generationId: string,
  userId: string,
  converted: { buf: any; mimeType: string; ext: string },
  meta: { label?: string; realism?: any; tags?: any[] },
  signedUrlTtlSeconds: number
): Promise<{ id: string; storagePath: string; mimeType: string; label?: string; realism?: any; tags?: any[]; signedUrl: string }> {
  const bucket = supabase.storage.from('generations')

  const uuidv4 = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
  const imageId = (globalThis as any).crypto?.randomUUID?.() || uuidv4()
  const storagePath = `${userId}/${generationId}/${imageId}.${converted.ext}`

  const { error: upErr } = await bucket.upload(storagePath, converted.buf, { contentType: converted.mimeType, upsert: false })
  if (upErr) throw new Error(upErr.message)

  const { error: imgErr } = await supabase
    .from('generation_images')
    .insert({
      id: imageId,
      generation_id: generationId,
      storage_path: storagePath,
      mime_type: converted.mimeType,
      label: meta.label || null,
      realism: meta.realism || null,
      tags: meta.tags || [],
    })
  if (imgErr) throw new Error(imgErr.message)

  const { data: signed, error: signErr } = await bucket.createSignedUrl(storagePath, signedUrlTtlSeconds)
  if (signErr) throw new Error(signErr.message)

  return {
    id: imageId,
    storagePath,
    mimeType: converted.mimeType,
    label: meta.label,
    realism: meta.realism,
    tags: meta.tags,
    signedUrl: signed.signedUrl,
  }
}

