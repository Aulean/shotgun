import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { GoogleGenAI } from '@google/genai'
import { azure } from '@ai-sdk/azure'
import { generateObject } from 'ai'
import { z } from 'zod'
import { createClient } from '@supabase/supabase-js'
import { getOrCreateGeneration, saveImageToGeneration } from './generationService'

const app = new Hono()

// Supabase (server-side)
const SUPABASE_URL = process.env.SUPABASE_URL || ''
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || ''
const SIGNED_URL_TTL_SECONDS = Number(process.env.SIGNED_URL_TTL_SECONDS || '3600')

const supabaseAnon = (SUPABASE_URL && SUPABASE_ANON_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  : null

async function getAuthUser(req: Request) {
  try {
    if (!supabaseAnon) return null
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
    if (!token) return null
    const { data, error } = await supabaseAnon.auth.getUser(token)
    if (error || !data?.user) return null
    return data.user
  } catch {
    return null
  }
}

// Create authenticated Supabase client with user token
async function getAuthenticatedSupabase(req: Request) {
  if (!supabaseAnon) return null
  const authHeader = req.headers.get('authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) return null
  
  // Create a new client instance with the user's token
  const authenticatedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  })
  
  return authenticatedClient
}

// Middleware
app.use('*', logger())
app.use('*', cors({
  origin: 'http://localhost:5173', // Frontend dev server
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowHeaders: ['Content-Type', 'Authorization'],
}))

// Routes
app.get('/', (c) => {
  return c.json({ message: 'Hello from Shotgun API!' })
})

app.get('/api/health', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.get('/api/users', (c) => {
  const users = [
    { id: 1, name: 'John Doe', email: 'john@example.com' },
    { id: 2, name: 'Jane Smith', email: 'jane@example.com' }
  ]
  return c.json({ users })
})

app.post('/api/users', async (c) => {
  const body = await c.req.json()
  // In a real app, you would save to a database
  const newUser = {
    id: Math.floor(Math.random() * 1000),
    ...body,
    createdAt: new Date().toISOString()
  }
  return c.json({ user: newUser }, 201)
})

// Image Generation Endpoint
// Accepts multipart/form-data with fields:
// - prompt: string
// - count: number (1..10)
// - images: File[] (one or more reference images)
// Provider selection via env:
// - IMAGE_PROVIDER: 'placeholder' | 'google' (default: 'placeholder')
// - GOOGLE_API_KEY: required if IMAGE_PROVIDER=google
// - GOOGLE_IMAGE_MODEL: optional, defaults to 'gemini-2.5-flash-image-preview'
// Request-level overrides (multipart/form-data fields):
// - model: string (overrides GOOGLE_IMAGE_MODEL for this request)
// - outputMimeType: 'image/png' | 'image/jpeg'
// - aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9'
// - negativePrompt: string
// - autoimprove: boolean (maps to enhancePrompt in @google/genai and triggers realism analysis/retries)
// - autolabel: boolean (when true, include a label per image using enhancedPrompt or prompt)
// - useBasePrompt: boolean (default true) – prefixes a training-data base prompt before the user's text
// - autotag / atolabel: boolean (when true, run object tagging and return bounding boxes per image)
// - tagLabels: string (comma-separated list of class labels to tag, e.g. "drone, quadcopter")
// - tagMinConf: number (0..1, default 0.5) – discard boxes below this confidence
// - tagMinSize: number (0..1, default 0.05) – discard boxes smaller than this width or height
// - tagNmsIou: number (0..1, default 0.4) – NMS IoU threshold (higher = more merging)

const DEFAULT_BASE_PROMPT =
  'Training image(s) for a machine-learning dataset. Subject(s) described by the user'
function getBasePrompt() {
  return process.env.BASE_PROMPT && process.env.BASE_PROMPT.trim().length > 0
    ? process.env.BASE_PROMPT
    : DEFAULT_BASE_PROMPT
}

function withBasePrompt(userPrompt: string, useBase: boolean): string {
  if (!useBase) return userPrompt
  const base = getBasePrompt()
  return `${base}\n\nUser request: ${userPrompt}`
}

function taggingInstructionForGemini(labels?: string[]): string {
  const hasLabels = Array.isArray(labels) && labels.length > 0
  const classesList = hasLabels ? labels!.join(', ') : 'objects relevant to the user request'
  const constraint = hasLabels ? `Use only these exact labels: ${classesList}.` : 'Use concise, generic labels.'
  return (
    `After producing the image(s), return one final TEXT part containing ONLY a single minified JSON object with detected ${hasLabels ? 'instances of: ' + classesList : 'objects'} and normalized bounding boxes in [0,1] (x,y,width,height) relative to the image. ${constraint} The JSON must follow exactly: {"objects":[{"label":"<label>","confidence":0.92,"bbox":{"x":0.12,"y":0.08,"width":0.18,"height":0.12}}]} — no extra commentary, no code fences.`
  )
}



async function generateImagesPlaceholder(
  prompt: string,
  count: number
): Promise<{ id: string; mimeType: string; dataUrl: string }[]> {
  // Generate placeholder images with solid colors for testing
  const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9']
  const results = []
  
  for (let i = 0; i < count; i++) {
    const color = colors[i % colors.length]
    // Create a simple 400x400 placeholder image data URL
    const canvas = `<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
      <rect width="400" height="400" fill="${color}"/>
      <text x="200" y="200" text-anchor="middle" dy=".35em" fill="white" font-size="16" font-family="sans-serif">
        ${prompt.slice(0, 30)}${prompt.length > 30 ? '...' : ''}
      </text>
    </svg>`
    
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(canvas).toString('base64')}`
    
    results.push({
      id: crypto.randomUUID(),
      mimeType: 'image/svg+xml',
      dataUrl
    })
  }
  
  return results
}

async function generateImagesGoogleSDK(
  prompt: string,
  count: number,
  opts?: { model?: string; outputMimeType?: 'image/png' | 'image/jpeg'; aspectRatio?: string; negativePrompt?: string; autoimprove?: boolean; autolabel?: boolean }
) {
  const apiKey = process.env.GOOGLE_API_KEY || ''
  if (!apiKey) throw new Error('GOOGLE_API_KEY is not set')

  const ai = new GoogleGenAI({ apiKey })

  const model = opts?.model || process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image-preview'
  const outputMimeType = opts?.outputMimeType || 'image/png'
  const aspectRatio = opts?.aspectRatio
  const negativePrompt = opts?.negativePrompt
  const autoimprove = opts?.autoimprove
  const isImagen = /imagen|imagegeneration/i.test(model)

  const results: { id: string; mimeType: string; dataUrl: string; label?: string }[] = []
  let attempts = 0
  while (results.length < count && attempts < Math.ceil(count / 10) + 5) {
    attempts++
    const remaining = count - results.length
    const batch = Math.max(1, Math.min(10, remaining))

    // Build request in a way compatible with different SDK versions
    const req: any = {
      model,
      prompt,
      numberOfImages: batch,
      ...(outputMimeType ? { outputMimeType } : {}),
      ...(aspectRatio ? { aspectRatio } : {}),
      ...(negativePrompt ? { negativePrompt } : {}),
      ...(isImagen && autoimprove !== undefined ? { enhancePrompt: autoimprove } : {}),
    }
    req.config = {
      numberOfImages: batch,
      ...(outputMimeType ? { outputMimeType } : {}),
      ...(aspectRatio ? { aspectRatio } : {}),
      ...(negativePrompt ? { negativePrompt } : {}),
      ...(isImagen && autoimprove !== undefined ? { enhancePrompt: autoimprove } : {}),
    }

    const response: any = await (ai as any).models.generateImages(req)
    const images = (response.generatedImages || []) as any[]
    if (!images.length) break

    const mapped = images.map((img: any) => {
      const b64 = img?.image?.imageBytes || ''
      const label = opts?.autolabel ? (img?.enhancedPrompt || prompt) : undefined
      return {
        id: crypto.randomUUID(),
        mimeType: outputMimeType,
        dataUrl: `data:${outputMimeType};base64,${b64}`,
        ...(label ? { label } : {}),
      }
    })

    for (const m of mapped) {
      if (results.length < count) results.push(m)
      else break
    }
  }

  if (!results.length) {
    throw new Error('Google GenAI SDK returned no images')
  }

  return results
}

async function fileToInlineData(file: File) {
  const arrayBuffer = await file.arrayBuffer()
  const b64 = Buffer.from(arrayBuffer).toString('base64')
  const mimeType = (file.type && file.type.length > 0) ? file.type : 'application/octet-stream'
  return { inlineData: { mimeType, data: b64 } }
}

async function generateContentGoogleSDK(
  prompt: string,
  refs: File[],
  count: number,
  opts?: { model?: string; autolabel?: boolean; parseTagJson?: boolean; tagLabels?: string[] }
) {
  const apiKey = process.env.GOOGLE_API_KEY || ''
  if (!apiKey) throw new Error('GOOGLE_API_KEY is not set')

  const ai = new GoogleGenAI({ apiKey })

  const model = opts?.model || process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image-preview'

  const baseParts: any[] = [{ text: prompt }]
  for (const f of refs) {
    baseParts.push(await fileToInlineData(f))
  }

  const outImages: { id: string; mimeType: string; dataUrl: string; label?: string; tags?: { label: string; confidence?: number; bbox: { x:number; y:number; width:number; height:number } }[] }[] = []
  const texts: string[] = []
  let attempts = 0

  while (outImages.length < count && attempts < Math.ceil(count / 10) + 5) {
    attempts++
    const remaining = count - outImages.length
    const candidateCount = Math.max(1, Math.min(10, remaining))

    console.log(`[generateContent] Requesting ${candidateCount} candidates from model ${model}`)
    const response: any = await (ai as any).models.generateContent({
      model,
      contents: baseParts,
      generationConfig: { candidateCount, temperature: 0 },
    })

    console.log(`[generateContent] Response structure:`, {
      candidates: response?.candidates?.length || 0,
      candidateTypes: response?.candidates?.map((c: any) => {
        const parts = c?.content?.parts || []
        return parts.map((p: any) => {
          if (p?.inlineData?.data) return 'image'
          if (typeof p?.text === 'string') return 'text'
          return 'unknown'
        })
      })
    })

    const candidates = (response?.candidates || []) as any[]
    if (!candidates.length) {
      console.log(`[generateContent] No candidates returned`)
      break
    }

    for (const cand of candidates) {
      const cps = cand?.content?.parts || []
      let candImage: { mimeType: string; dataUrl: string } | null = null
      let candTags: { label: string; confidence?: number; bbox: { x:number; y:number; width:number; height:number } }[] | undefined
      for (const p of cps) {
        if (p?.inlineData?.data) {
          const mimeType = p?.inlineData?.mimeType || 'image/png'
          const dataUrl = `data:${mimeType};base64,${p.inlineData.data}`
          candImage = { mimeType, dataUrl }
        } else if (typeof p?.text === 'string') {
          texts.push(p.text)
          if (opts?.parseTagJson) {
            const json = extractJSON(p.text)
            if (json && Array.isArray(json.objects)) {
              candTags = json.objects
                .filter((o: any) => o && o.bbox)
                .map((o: any) => ({
                  label: typeof o.label === 'string' ? o.label : 'object',
                  confidence: typeof o.confidence === 'number' ? o.confidence : undefined,
                  bbox: {
                    x: Math.max(0, Math.min(1, Number(o.bbox.x) || 0)),
                    y: Math.max(0, Math.min(1, Number(o.bbox.y) || 0)),
                    width: Math.max(0, Math.min(1, Number(o.bbox.width) || 0)),
                    height: Math.max(0, Math.min(1, Number(o.bbox.height) || 0)),
                  },
                }))
            }
          }
        }
      }
      if (candImage && outImages.length < count) {
        const label = opts?.autolabel ? prompt : undefined
        outImages.push({ id: crypto.randomUUID(), mimeType: candImage.mimeType, dataUrl: candImage.dataUrl, ...(label ? { label } : {}), ...(candTags ? { tags: candTags } : {}) })
      }
      if (outImages.length >= count) break
    }
  }

return { images: outImages, texts }
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  if (!dataUrl.startsWith('data:')) return null
  const commaIdx = dataUrl.indexOf(',')
  if (commaIdx === -1) return null
  const meta = dataUrl.substring(5, commaIdx)
  const base64 = dataUrl.substring(commaIdx + 1)
  const mimeType = meta.split(';')[0] || 'application/octet-stream'
  return { mimeType, base64 }
}

function dataUrlToBuffer(dataUrl: string): { buf: Buffer; mimeType: string; ext: string } | null {
  const parsed = parseDataUrl(dataUrl)
  if (!parsed) return null
  const { mimeType, base64 } = parsed
  const buf = Buffer.from(base64, 'base64')
  const ext = (mimeType.split('/')[1] || 'bin').split(';')[0]
  return { buf, mimeType, ext }
}

// Tag post-processing: IoU, NMS, and filters
type BBox = { x: number; y: number; width: number; height: number }
function iou(a: BBox, b: BBox): number {
  const ax2 = a.x + a.width, ay2 = a.y + a.height
  const bx2 = b.x + b.width, by2 = b.y + b.height
  const ix = Math.max(0, Math.min(ax2, b.x + b.width) - Math.max(a.x, b.x))
  const iy = Math.max(0, Math.min(ay2, b.y + b.height) - Math.max(a.y, b.y))
  const inter = ix * iy
  const union = a.width * a.height + b.width * b.height - inter
  return union > 0 ? inter / union : 0
}

function nmsBoxes(tags: { label: string; confidence?: number; bbox: BBox }[], iouThresh: number): typeof tags {
  const byLabel: Record<string, typeof tags> = {}
  for (const t of tags) {
    const key = t.label || 'object'
    if (!byLabel[key]) byLabel[key] = []
    byLabel[key].push(t)
  }
  const out: typeof tags = []
  for (const key of Object.keys(byLabel)) {
    const arr = byLabel[key]?.slice().sort((a, b) => (b.confidence || 0) - (a.confidence || 0))
    if (!arr) continue
    const kept: typeof tags = []
    while (arr.length) {
      const cur = arr.shift()!
      kept.push(cur)
      const rest = arr.filter((t) => iou(cur.bbox, t.bbox) < iouThresh)
      arr.length = 0
      arr.push(...rest)
    }
    out.push(...kept)
  }
  return out
}

function postProcessTags(tags: { label: string; confidence?: number; bbox: BBox }[], minConf: number, minSize: number, iouThresh: number) {
  const filtered = tags.filter((t) =>
    (t.confidence === undefined || t.confidence >= minConf) &&
    t.bbox && t.bbox.width >= minSize && t.bbox.height >= minSize
  )
  return nmsBoxes(filtered, iouThresh)
}

function extractJSON(text: string): any | null {
  try {
    return JSON.parse(text)
  } catch (e) {}
  const m = text.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      return JSON.parse(m[0])
    } catch (e) {}
  }
  return null
}

async function analyzeRealismGoogleSDK(
  items: { mimeType: string; dataUrl: string }[],
  model?: string
): Promise<{ realism: 'realistic' | 'non-realistic' | 'unknown'; text?: string }[]> {
  const wantsGoogle = typeof model === 'string' && /gemini/i.test(model)

  // Google (Gemini) path
  if (wantsGoogle) {
    const apiKey = process.env.GOOGLE_API_KEY || ''
    if (!apiKey) {
      return items.map(() => ({ realism: 'unknown' }))
    }
    const ai = new GoogleGenAI({ apiKey })
    const analyzerModel = model || process.env.GOOGLE_ANALYZER_MODEL || 'gemini-2.5-pro'

    const results: { realism: 'realistic' | 'non-realistic' | 'unknown'; text?: string }[] = []
    for (const it of items) {
      const parsed = parseDataUrl(it.dataUrl)
      if (!parsed) { results.push({ realism: 'unknown' }); continue }
      const parts: any[] = [
        { text: 'You are an image realism classifier. Determine if the given image looks like a real photograph or not. Reply with exactly one word: realistic or non-realistic.' },
        { inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } },
      ]
      try {
        const resp: any = await (ai as any).models.generateContent({ model: analyzerModel, contents: parts })
        const cand = (resp?.candidates || [])[0]
        const textPart = cand?.content?.parts?.find((p: any) => typeof p?.text === 'string')
        const txt = (textPart?.text || '').trim().toLowerCase()
        let realism: 'realistic' | 'non-realistic' | 'unknown' = 'unknown'
        if (txt === 'realistic') realism = 'realistic'
        else if (txt === 'non-realistic' || txt === 'non realistic' || txt === 'nonrealistic') realism = 'non-realistic'
        results.push({ realism, text: textPart?.text })
      } catch {
        results.push({ realism: 'unknown' })
      }
    }
    return results
  }

  // Azure via AI SDK path (structured output)
  const deployment = model || process.env.AZURE_ANALYZER_DEPLOYMENT || process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-5-mini'
  const schema = z.object({ realism: z.enum(['realistic', 'non-realistic', 'unknown']) })
  const results: { realism: 'realistic' | 'non-realistic' | 'unknown'; text?: string }[] = []
  for (const it of items) {
    const parsed = parseDataUrl(it.dataUrl)
    if (!parsed) { results.push({ realism: 'unknown' }); continue }
    try {
      const { object } = await generateObject({
        model: azure(deployment),
        temperature: 0,
        schema,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'You are an image realism classifier. Analyze the image and output JSON with a single field "realism". Use only: realistic, non-realistic, or unknown.' },
              { type: 'image', image: it.dataUrl, providerOptions: { openai: { imageDetail: 'low' } } },
            ],
          },
        ],
      })
      results.push({ realism: object.realism })
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown analysis error'
      console.error(`[analyze:azure:error] ${message}`)
      results.push({ realism: 'unknown' })
    }
  }
  return results
}

async function analyzeTagsGoogleSDK(
  items: { mimeType: string; dataUrl: string }[],
  model?: string,
  labels?: string[]
): Promise<{ tags: { label: string; confidence?: number; bbox: { x: number; y: number; width: number; height: number } }[][] }> {
  const wantsGoogle = typeof model === 'string' && /gemini/i.test(model)

  // Google (Gemini) path
  if (wantsGoogle) {
    const apiKey = process.env.GOOGLE_API_KEY || ''
    if (!apiKey) {
      return { tags: items.map(() => []) }
    }
    const ai = new GoogleGenAI({ apiKey })
    const tagModel = model || process.env.TAG_ANALYZER_MODEL || process.env.GOOGLE_ANALYZER_MODEL || 'gemini-2.5-pro'

    const results: { label: string; confidence?: number; bbox: { x: number; y: number; width: number; height: number } }[][] = []
    const system = 'You are an expert vision annotator. Your task is INSTANCE DETECTION (one box per visible instance). Do not deduplicate, average, or merge boxes. Coordinates: x,y are the TOP-LEFT corner; width,height are fractional size. Ensure 0<=x<=1-width and 0<=y<=1-height. Avoid width==1 or height==1 unless the object truly spans the entire image.'
    const labelHint = Array.isArray(labels) && labels.length ? `Use only these exact labels: ${labels.join(', ')}.` : 'Use concise, generic labels.'
    const task = `Do your reasoning internally, then OUTPUT ONLY THE FINAL JSON. Follow these steps:
(1) For each target label (${Array.isArray(labels) && labels.length ? labels.join(', ') : 'requested objects'}), COUNT how many distinct visible instances there are in the image.
(2) For each counted instance, ESTIMATE an approximate center and size to localize it.
(3) Convert each instance to a TIGHT bounding box with normalized [0,1] coordinates {x,y,width,height}.
Rules: Create a SEPARATE entry for EACH instance (0..200). Multiple entries with the SAME label are expected. Do NOT cluster, sample, merge, or deduplicate by label. If none are present, return {"objects":[]}. ${labelHint}`
    const exampleLabel = Array.isArray(labels) && labels.length ? labels[0] : 'object'
    const fewShot = `Example (multi-instance): {"objects":[{"label":"${exampleLabel}","confidence":0.91,"bbox":{"x":0.11,"y":0.07,"width":0.16,"height":0.12}},{"label":"${exampleLabel}","confidence":0.88,"bbox":{"x":0.42,"y":0.33,"width":0.14,"height":0.10}},{"label":"${exampleLabel}","confidence":0.86,"bbox":{"x":0.65,"y":0.52,"width":0.12,"height":0.09}}]}`
    const format = 'Respond with a SINGLE minified JSON object that contains only the field "objects". The number of entries per label MUST match your internal counts. No code fences, no extra keys, no commentary.'

    for (const it of items) {
      const parsed = parseDataUrl(it.dataUrl)
      if (!parsed) { results.push([]); continue }
      // Per Gemini prompt guide: put the image first for single-image prompts
      const userParts: any[] = [
        { inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } },
        { text: task },
        { text: fewShot },
        { text: format },
      ]
      try {
        const resp: any = await (ai as any).models.generateContent({
          model: tagModel,
          contents: [{ role: 'user', parts: userParts }],
          systemInstruction: { role: 'system', parts: [{ text: system }] },
          generationConfig: {
            temperature: 0,
            topP: 0,
            topK: 1,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'object',
              properties: {
                objects: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      confidence: { type: 'number' },
                      bbox: {
                        type: 'object',
                        properties: {
                          x: { type: 'number' },
                          y: { type: 'number' },
                          width: { type: 'number' },
                          height: { type: 'number' },
                        },
                        required: ['x', 'y', 'width', 'height'],
                      },
                    },
                    required: ['label', 'bbox'],
                  },
                },
              },
              required: ['objects'],
            },
          },
        })
        const cand = (resp?.candidates || [])[0]
        const textPart = cand?.content?.parts?.find((p: any) => typeof p?.text === 'string')
        const json = textPart?.text ? extractJSON(textPart.text) : null
        const objs = Array.isArray(json?.objects) ? json.objects : []
        const norm = objs
          .filter((o: any) => o && o.bbox)
          .map((o: any) => {
            const rawX = Number(o.bbox.x)
            const rawY = Number(o.bbox.y)
            const rawW = Number(o.bbox.width)
            const rawH = Number(o.bbox.height)
            const x = Math.max(0, Math.min(1, Number.isFinite(rawX) ? rawX : 0))
            const y = Math.max(0, Math.min(1, Number.isFinite(rawY) ? rawY : 0))
            const width = Math.max(0, Math.min(1 - x, Number.isFinite(rawW) ? rawW : 0))
            const height = Math.max(0, Math.min(1 - y, Number.isFinite(rawH) ? rawH : 0))
            return ({
              label: typeof o.label === 'string' ? o.label : 'object',
              confidence: typeof o.confidence === 'number' ? o.confidence : undefined,
              bbox: { x, y, width, height },
            })
          })
        results.push(norm)
      } catch {
        results.push([])
      }
    }
    return { tags: results }
  }

  // Azure via AI SDK path (structured output)
  const deployment = model || process.env.AZURE_TAG_ANALYZER_DEPLOYMENT || process.env.AZURE_ANALYZER_DEPLOYMENT || process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-5-mini'

  const bboxSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().min(0).max(1), height: z.number().min(0).max(1) })
  const objectSchema = z.object({ label: z.string(), confidence: z.number().min(0).max(1).optional(), bbox: bboxSchema })
  const schema = z.object({ objects: z.array(objectSchema) })

  const results: { label: string; confidence?: number; bbox: { x: number; y: number; width: number; height: number } }[][] = []
  // Simplified, compliant prompt for Azure
  const system = [
    'You are an image analysis assistant. Follow these content safety rules:',
    '- Do not detect or infer personal identity, faces, or sensitive attributes (e.g., age, race, gender, health, religion, politics).',
    '- Do not describe explicit, medical, graphic violence, or otherwise sensitive content. If present, return an empty result.',
    '- Only identify neutral, non-sensitive items that are clearly visible (e.g., furniture, tools, vehicles, clothing items, animals, signage).',
    'Return only JSON as instructed by the user messages.'
  ].join('\n')
  const labelHint = Array.isArray(labels) && labels.length
    ? `Only include items from this allowed set: ${labels.join(', ')}. If any requested label could be sensitive (e.g., faces, people identification, protected attributes), skip it.`
    : 'Identify a small set of neutral, non-sensitive items.'
  const task = `Analyze the image for neutral items. ${labelHint} For each item found, provide a bounding box with normalized coordinates between 0 and 1, where x,y is the top-left corner and width,height are the relative dimensions. If the image appears sensitive or the requested labels are sensitive, return {\"objects\":[]}.`
  const exampleLabel = Array.isArray(labels) && labels.length ? labels[0] : 'item'
  const format = `Respond with JSON using this structure only: {\"objects\":[{\"label\":\"${exampleLabel}\",\"confidence\":0.92,\"bbox\":{\"x\":0.12,\"y\":0.08,\"width\":0.18,\"height\":0.12}}]}`

  for (const it of items) {
    const parsed = parseDataUrl(it.dataUrl)
    if (!parsed) { results.push([]); continue }
    try {
      const { object } = await generateObject({
        model: azure(deployment),
        temperature: 0,
        schema,
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: [
              { type: 'text', text: task },
              { type: 'text', text: format },
              { type: 'image', image: it.dataUrl, providerOptions: { openai: { imageDetail: 'low' } } },
            ],
          },
        ],
      })

      const objs = Array.isArray(object?.objects) ? object.objects : []
      const norm = objs
        .filter((o: any) => o && o.bbox)
        .map((o: any) => {
          const rawX = Number(o.bbox.x)
          const rawY = Number(o.bbox.y)
          const rawW = Number(o.bbox.width)
          const rawH = Number(o.bbox.height)
          const x = Math.max(0, Math.min(1, Number.isFinite(rawX) ? rawX : 0))
          const y = Math.max(0, Math.min(1, Number.isFinite(rawY) ? rawY : 0))
          const width = Math.max(0, Math.min(1 - x, Number.isFinite(rawW) ? rawW : 0))
          const height = Math.max(0, Math.min(1 - y, Number.isFinite(rawH) ? rawH : 0))
          return ({
            label: typeof o.label === 'string' ? o.label : 'object',
            confidence: typeof o.confidence === 'number' ? o.confidence : undefined,
            bbox: { x, y, width, height },
          })
        })
      results.push(norm)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown tagging error'
      console.error(`[tag:azure:error] ${message}`)
      results.push([])
    }
  }

  return { tags: results }
}

app.post('/api/generate', async (c) => {
  const requestId = crypto.randomUUID()
  const startedAt = Date.now()
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) {
      return c.json({ error: 'Unauthorized' }, 401)
    }
    const body = await c.req.parseBody()
    const prompt = (body['prompt'] ?? '').toString().trim()
    const countRaw = (body['count'] ?? '1').toString()
    const count = Math.max(1, Math.min(10, parseInt(countRaw, 10) || 1))

    // Normalize images to an array of File (not yet used for Google text-to-image)
    const imagesField = body['images']
    const images: File[] = Array.isArray(imagesField)
      ? (imagesField as File[])
      : imagesField instanceof File
        ? [imagesField]
        : []

    if (!prompt) {
      return c.json({ error: 'Prompt is required' }, 400)
    }

    // Optional generation config from request
    const outputMimeType = (() => {
      const v = body['outputMimeType']
      const s = v ? v.toString() : ''
      if (s === 'image/png' || s === 'image/jpeg') return s as 'image/png' | 'image/jpeg'
      return undefined
    })()
    const aspectRatio = (() => {
      const v = body['aspectRatio']
      return v ? v.toString() : undefined
    })()
    const negativePrompt = (() => {
      const v = body['negativePrompt']
      return v ? v.toString() : undefined
    })()
    const model = (() => {
      const v = body['model']
      const s = v ? v.toString().trim() : ''
      return s || undefined
    })()
    const useBasePrompt = (() => {
      const v = body['useBasePrompt']
      if (v === undefined) return true
      const s = v.toString().trim().toLowerCase()
      if (['1','true','yes','on'].includes(s)) return true
      if (['0','false','no','off'].includes(s)) return false
      return true
    })()
    const autoimprove = (() => {
      const v = body['autoimprove']
      if (v === undefined) return undefined
      const s = v.toString().trim().toLowerCase()
      if (['1','true','yes','on'].includes(s)) return true
      if (['0','false','no','off'].includes(s)) return false
      return undefined
    })()
    const autolabel = (() => {
      const v = body['autolabel']
      if (v === undefined) return undefined
      const s = v.toString().trim().toLowerCase()
      if (['1','true','yes','on'].includes(s)) return true
      if (['0','false','no','off'].includes(s)) return false
      return undefined
    })()
    const autotag = (() => {
      const v = body['autotag'] ?? body['atolabel']
      if (v === undefined) return false
      const s = v.toString().trim().toLowerCase()
      if (['1','true','yes','on'].includes(s)) return true
      if (['0','false','no','off'].includes(s)) return false
      return false
    })()
    const tagLabels = (() => {
      const raw = (body['tagLabels'] ?? body['labels'])?.toString() || ''
      return raw.split(',').map(s => s.trim()).filter(Boolean)
    })()
    const tagMinConf = (() => {
      const v = Number((body['tagMinConf'] ?? '').toString())
      return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5
    })()
    const tagMinSize = (() => {
      const v = Number((body['tagMinSize'] ?? '').toString())
      return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.02
    })()
    const tagNmsIou = (() => {
      const v = Number((body['tagNmsIou'] ?? '').toString())
      return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.4
    })()
    const maxRetries = (() => {
      const envDefault = Number(process.env.REALISM_MAX_RETRIES || '2')
      const v = body['maxRetries']
      let n = envDefault
      if (v !== undefined) {
        const parsed = parseInt(v.toString(), 10)
        if (!Number.isNaN(parsed)) n = parsed
      }
      if (!Number.isFinite(n)) n = 2
      n = Math.max(0, Math.min(5, n))
      return n
    })()

    // Analyzer model selection (request overrides -> env -> defaults)
    const analyzerModelPref = (() => {
      const v = body['analyzerModel']
      const s = v ? v.toString().trim() : ''
      if (s) return s
      const providerPref = (process.env.ANALYZER_PROVIDER || '').toLowerCase()
      if (providerPref === 'google') return process.env.GOOGLE_ANALYZER_MODEL || 'gemini-2.5-pro'
      return process.env.AZURE_ANALYZER_DEPLOYMENT || process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-5-mini'
    })()
    const tagModelPref = (() => {
      const v = body['tagModel']
      const s = v ? v.toString().trim() : ''
      if (s) return s
      const providerPref = (process.env.TAG_ANALYZER_PROVIDER || process.env.ANALYZER_PROVIDER || '').toLowerCase()
      if (providerPref === 'google') return process.env.TAG_ANALYZER_MODEL || process.env.GOOGLE_ANALYZER_MODEL || 'gemini-2.5-pro'
      return process.env.AZURE_TAG_ANALYZER_DEPLOYMENT || process.env.AZURE_ANALYZER_DEPLOYMENT || process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-5-mini'
    })()

    const provider = (process.env.IMAGE_PROVIDER || 'placeholder').toLowerCase()
    let usedModel = 'unknown'

    // Log request summary without sensitive contents
const finalPrompt = withBasePrompt(prompt, useBasePrompt)
// Add dataset-friendly constraints (min size, separation, occlusion) to help detection
const constraintBits: string[] = []
constraintBits.push(`If the prompt asks for multiple subjects (e.g., "multiple", "many", numbers > 1), include multiple. Otherwise a single clear subject is acceptable.`)
constraintBits.push(`Do not ask clarifying questions. Do not respond with text. Produce image output only.`)
const finalPromptEnhanced = `${finalPrompt}\n\nConstraints: ${constraintBits.join(' ')}`
console.log(`[generate:start] id=${requestId} provider=${provider} model=${model || process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image-preview'} count=${count} promptLen=${finalPromptEnhanced.length} refs=${images.length} base=${useBasePrompt}`)
    console.log(`[generate:opts] id=${requestId} mime=${outputMimeType || 'image/png'} ar=${aspectRatio || '-'} negPrompt=${!!negativePrompt} autoimprove=${autoimprove === undefined ? 'def' : autoimprove} autolabel=${autolabel === undefined ? 'def' : autolabel}`)

let results: { id: string; mimeType: string; dataUrl: string; label?: string; tags?: { label: string; confidence?: number; bbox: { x: number; y: number; width: number; height: number } }[] }[] = []
    let texts: string[] | undefined
if (provider === 'google') {
      const effectiveModel = model || process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image-preview'
      const isGemini = /gemini/i.test(effectiveModel)
      const isImagen = /imagen|imagegeneration/i.test(effectiveModel)

      if (isImagen) {
        // Imagen models: use generateImages
        console.log(`[generate:provider] id=${requestId} provider=google mode=text2img model=${effectiveModel} begin`)
        usedModel = effectiveModel
        results = await generateImagesGoogleSDK(finalPromptEnhanced, count, { model: effectiveModel, outputMimeType, aspectRatio, negativePrompt, autoimprove, autolabel })
        console.log(`[generate:provider] id=${requestId} provider=google mode=text2img ok images=${results.length}`)
      } else if (isGemini) {
        // Gemini image-preview and other Gemini models that can emit inline image parts via generateContent
        // Do NOT include tagging instructions in the same call
        usedModel = effectiveModel
        console.log(`[generate:provider] id=${requestId} provider=google mode=content refs=${images.length} begin`)
        try {
          const out = await generateContentGoogleSDK(finalPromptEnhanced, images, count, { model: effectiveModel, autolabel })
          results = out.images
          texts = out.texts
          console.log(`[generate:provider] id=${requestId} provider=google mode=content ok images=${results.length} texts=${texts.length}`)
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Unknown generateContent error'
          console.error(`[generate:gemini:error] id=${requestId} ${message}`)
          results = []
        }
        if (!results || results.length === 0) {
          // Fallback to Images API if Gemini returned only text or threw an error
          const fbModel = process.env.GOOGLE_IMAGE_MODEL_FALLBACK || 'imagegeneration@005'
          console.log(`[generate:fallback] id=${requestId} switching to ${fbModel}`)
          usedModel = fbModel
          results = await generateImagesGoogleSDK(finalPromptEnhanced, count, { model: fbModel, outputMimeType, aspectRatio, negativePrompt, autoimprove, autolabel })
        }
      }
    } else {
      console.log(`[generate:provider] id=${requestId} provider=placeholder begin`)
      usedModel = 'placeholder'
      results = await generateImagesPlaceholder(prompt, count)
      // Optionally attach labels from prompt for placeholder images
      if (autolabel) {
        results = results.map((r) => ({ ...r, label: prompt }))
      }
      console.log(`[generate:provider] id=${requestId} provider=placeholder ok images=${results.length}`)
    }

    const refsCount = images.length

    // Group multiple API calls into a single batch generation (enforced)
    const headerBatch = c.req.raw.headers.get('X-Generation-Group') || c.req.raw.headers.get('x-generation-group')
    const formBatch = (() => {
      const v = (body['batchId'] ?? body['groupId']) as any
      const s = v ? v.toString().trim() : ''
      return s || undefined
    })()
    const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
    const proposed = headerBatch || formBatch
    if (!proposed || !isUuid(proposed)) {
      return c.json({ error: 'batchId is required and must be a UUID (use X-Generation-Group header or batchId/groupId form field).' }, 400)
    }
    const batchId = proposed

    // Optional realism analysis + retries when autoimprove=true
    let attemptsUsed = 1
    let failedCount = 0
    if (autoimprove === true) {
      const runAnalysis = async () => {
        try {
          const analysisStart = Date.now()
          const analyzerModel = analyzerModelPref
          console.log(`[#analyze:start] id=${requestId} model=${analyzerModel} images=${results.length}`)
          const analysis = await analyzeRealismGoogleSDK(
            results.map((r) => ({ mimeType: r.mimeType, dataUrl: r.dataUrl })),
            analyzerModel
          )
          // Attach per-image realism and compute failures (non-realistic treated as fail; unknown treated as fail)
          if (analysis.length === results.length) {
            failedCount = 0
            results = results.map((r, i) => {
const realism = analysis[i]?.realism
              if (realism !== 'realistic') failedCount++
              return { ...r, realism }
            })
          } else {
            // Mismatch — treat as all unknown
            failedCount = results.length
            results = results.map((r) => ({ ...r, realism: 'unknown' as const }))
          }
          console.log(`[#analyze:end] id=${requestId} ms=${Date.now() - analysisStart} analyzed=${results.length} failed=${failedCount}`)
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Unknown analysis error'
          console.error(`[analyze:error] id=${requestId} ${message}`)
          // On analysis error, do not block delivery; mark as unknown
          failedCount = results.length
          results = results.map((r) => ({ ...r, realism: 'unknown' as const }))
        }
      }

      await runAnalysis()

      while (failedCount > 0 && attemptsUsed <= maxRetries) {
        console.log(`[improve:retry] id=${requestId} attempt=${attemptsUsed + 1} failed=${failedCount}`)
        // Re-generate a full batch using the same provider/model/path
        const effectiveModel = model || process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash'
        const isGemini = /gemini/i.test(effectiveModel)
        if (provider === 'google') {
          usedModel = effectiveModel
          const isImagen = /imagen|imagegeneration/i.test(effectiveModel)
          if (isImagen) {
            results = await generateImagesGoogleSDK(finalPromptEnhanced, count, { model: effectiveModel, outputMimeType, aspectRatio, negativePrompt, autoimprove, autolabel })
          } else {
            // Gemini: use generateContent without tagging instructions
            const out = await generateContentGoogleSDK(finalPromptEnhanced, images, count, { model: effectiveModel, autolabel })
            results = out.images
            texts = out.texts
          }
        } else {
          // Placeholder path (deterministic). A retry may yield similar content, but keep behavior consistent.
          results = await generateImagesPlaceholder(prompt, count)
          if (autolabel) {
            results = results.map((r) => ({ ...r, label: prompt }))
          }
        }
        attemptsUsed++
        await runAnalysis()
      }
    }

    // Optional tagging pass (fallback for any images that still lack tags)
    if (autotag) {
      const missing = results.filter(r => !r.tags || r.tags.length === 0).length
      if (missing > 0) {
      try {
        const tagStart = Date.now()
        const tagModel = tagModelPref
        console.log(`[#tag:start] id=${requestId} model=${tagModel} images=${results.length}`)
        const tagging = await analyzeTagsGoogleSDK(
          results.map((r) => ({ mimeType: r.mimeType, dataUrl: r.dataUrl })),
          tagModel,
          tagLabels
        )
        const perImage = tagging.tags
        if (perImage.length === results.length) {
          results = results.map((r, i) => ({ ...r, tags: postProcessTags((r.tags && r.tags.length ? r.tags : perImage[i] || []), tagMinConf, tagMinSize, tagNmsIou) }))
        }
        console.log(`[#tag:end] id=${requestId} ms=${Date.now() - tagStart}`)
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Unknown tagging error'
        console.error(`[tag:error] id=${requestId} ${message}`)
      }
      }
    }

    // Post-process any tags we already have (NMS, thresholds)
    if (autotag) {
      results = results.map((r) => r.tags ? { ...r, tags: postProcessTags(r.tags, tagMinConf, tagMinSize, tagNmsIou) } : r)
    }

    // Persist to Supabase (optional - if fails, still return generated images)
    let generationIdPersist: string | null = null
    let apiImages: { id: string; storagePath?: string; mimeType: string; label?: string; signedUrl?: string; dataUrl?: string; realism?: string; tags?: any[] }[] = []
    const supabase = await getAuthenticatedSupabase(c.req.raw)

    // Try to persist to database, but don't fail the entire request if it doesn't work
    if (supabase && user) {
      try {
        generationIdPersist = batchId
        const optionsObj = {
          model: usedModel,
          outputMimeType: outputMimeType || 'image/png',
          aspectRatio,
          negativePrompt,
          autoimprove,
          autolabel,
          useBasePrompt,
          autotag,
          tagLabels,
          tagMinConf,
          tagMinSize,
          tagNmsIou,
          analyzerModel: analyzerModelPref,
          tagModel: tagModelPref,
        }

        // Reuse or create the generation via helper
        const ensure = await getOrCreateGeneration(supabase, user.id, generationIdPersist, {
          requestId,
          prompt,
          provider,
          model: usedModel,
          options: optionsObj,
          count,
          referencesCount: refsCount,
        })
        if (!ensure.ok) {
          return c.json({ error: 'Forbidden' }, 403)
        }

        for (let i = 0; i < results.length; i++) {
          const r = results[i]
          const converted = dataUrlToBuffer(r.dataUrl)
          if (!converted) continue

          const saved = await saveImageToGeneration(
            supabase,
            generationIdPersist,
            user.id,
            converted,
            { label: r.label, realism: (r as any).realism, tags: r.tags },
            SIGNED_URL_TTL_SECONDS
          )
          apiImages.push(saved)
        }
        console.log(`[supabase:save:success] id=${requestId} saved to database`)
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Supabase persistence error'
        console.error(`[supabase:save:error] ${message} - continuing with data URLs`)
        // Fall back to returning data URLs if database save fails
        apiImages = results.map((r, i) => ({
          id: crypto.randomUUID(),
          mimeType: r.mimeType,
          dataUrl: r.dataUrl,
          label: r.label,
          realism: (r as any).realism,
          tags: r.tags
        }))
      }
    } else {
      // Not authenticated - return data URLs only
      console.log(`[supabase:save:skip] id=${requestId} not authenticated - returning data URLs`)
      apiImages = results.map((r, i) => ({
        id: crypto.randomUUID(),
        mimeType: r.mimeType,
        dataUrl: r.dataUrl,
        label: r.label,
        realism: (r as any).realism,
        tags: r.tags
      }))
    }

    const duration = Date.now() - startedAt
    console.log(`[generate:end] id=${requestId} images=${apiImages.length} ms=${duration}`)

    return c.json({
      generationId: generationIdPersist,
      batchId,
      requestId,
      prompt,
      count,
      references: refsCount,
      provider,
      options: {
        model: usedModel,
        outputMimeType: outputMimeType || 'image/png',
        aspectRatio,
        negativePrompt,
        autoimprove,
        autolabel,
        useBasePrompt,
        autotag,
        tagLabels,
      },
      images: apiImages,
      ms: duration,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    // Log only the message (user rule)
    const duration = Date.now() - startedAt
    console.error(`[generate:error] id=${requestId} ms=${duration} ${message}`)
    return c.json({ error: 'Failed to generate images', message, requestId, ms: duration }, 500)
  }
})

const port = Number(process.env.PORT || 3000)

const server = Bun.serve({
  port,
  fetch: app.fetch,
})

console.log(`🚀 Shotgun Backend running on http://localhost:${server.port}`)

// Auto-finalize idle generations after inactivity TTL
function startAutoFinalizer() {
  try {
    const ttlMs = Number(process.env.BATCH_FINALIZE_TTL_MS || '10000')
    const intervalMs = Number(process.env.BATCH_FINALIZE_INTERVAL_MS || String(Math.max(5000, Math.min(60000, Math.floor(ttlMs / 2)))))
    if (!supabaseAnon) {
      console.error('[auto-finalize] Supabase client not configured')
      return
    }
    setInterval(async () => {
      try {
        const now = Date.now()
        // Fetch recent generations and finalize those idle past TTL
        const { data: gens, error } = await supabaseAnon
          .from('generations')
          .select('id, options, created_at')
          .order('created_at', { ascending: false })
          .limit(200)
        if (error) {
          console.error(`[auto-finalize] ${error.message}`)
          return
        }
        const candidates = (gens || []).filter((g: any) => !g?.options?.finalized)
        let finalizedCount = 0
        for (const g of candidates) {
          const last = g?.options?.lastActivityAt ? Date.parse(g.options.lastActivityAt) : Date.parse(g.created_at)
          if (!Number.isFinite(last)) continue
          if (now - last > ttlMs) {
            const next = { ...(g.options || {}), finalized: true, finalizedAt: new Date(now).toISOString() }
            const { error: updErr } = await supabaseAnon
              .from('generations')
              .update({ options: next })
              .eq('id', g.id)
            if (!updErr) finalizedCount++
          }
        }
        if (finalizedCount > 0) {
          console.log(`[auto-finalize] finalized ${finalizedCount} generations`)
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'auto-finalize error'
        console.error(`[auto-finalize] ${message}`)
      }
    }, intervalMs)
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to start auto-finalizer'
    console.error(message)
  }
}

startAutoFinalizer()

// Authenticated history endpoints
app.get('/api/generations', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    const url = new URL(c.req.url)
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)))
    const page = Math.max(1, Number(url.searchParams.get('page') || 1))
    const from = (page - 1) * limit
    const to = from + limit - 1

    const { data: gens, error: genErr, count } = await supabase
      .from('generations')
      .select('id, request_id, prompt, provider, model, options, count, references_count, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (genErr) throw new Error(genErr.message)

    const ids = (gens || []).map((g: any) => g.id)
    const imagesByGen = new Map<string, any[]>()

    if (ids.length) {
      const { data: imgs, error: imgErr } = await supabase
        .from('generation_images')
        .select('id, generation_id, storage_path, mime_type, label, realism, tags, created_at')
        .in('generation_id', ids)
      if (imgErr) throw new Error(imgErr.message)

      const bucket = supabase.storage.from('generations')
      for (const img of imgs || []) {
        const { data: signed, error: signErr } = await bucket.createSignedUrl(img.storage_path, SIGNED_URL_TTL_SECONDS)
        if (signErr) throw new Error(signErr.message)
        const arr = imagesByGen.get(img.generation_id) || []
        arr.push({ ...img, signedUrl: signed.signedUrl })
        imagesByGen.set(img.generation_id, arr)
      }
    }

    const results = (gens || []).map((g: any) => ({ ...g, images: imagesByGen.get(g.id) || [] }))
    return c.json({ total: count || 0, page, limit, results })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to fetch generations'
    console.error(message)
    return c.json({ error: 'Failed to fetch generations', message }, 500)
  }
})

app.get('/api/generations/:id', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    const id = c.req.param('id')

    const { data: gen, error: genErr } = await supabase
      .from('generations')
      .select('id, request_id, prompt, provider, model, options, count, references_count, created_at')
      .eq('id', id)
      .single()

    if (genErr) throw new Error(genErr.message)
    if (!gen) return c.json({ error: 'Not found' }, 404)

    const { data: imgs, error: imgErr } = await supabase
      .from('generation_images')
      .select('id, generation_id, storage_path, mime_type, label, realism, tags, created_at')
      .eq('generation_id', id)
    if (imgErr) throw new Error(imgErr.message)

    const bucket = supabase.storage.from('generations')
    const images: any[] = []
    for (const img of imgs || []) {
      const { data: signed, error: signErr } = await bucket.createSignedUrl(img.storage_path, SIGNED_URL_TTL_SECONDS)
      if (signErr) throw new Error(signErr.message)
      images.push({ ...img, signedUrl: signed.signedUrl })
    }

    return c.json({ ...gen, images })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to fetch generation'
    console.error(message)
    return c.json({ error: 'Failed to fetch generation', message }, 500)
  }
})

// Update tags for a specific image
app.put('/api/images/:id/tags', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    const imageId = c.req.param('id')
    const body = await c.req.json()
    const { tags } = body

    if (!Array.isArray(tags)) {
      return c.json({ error: 'Tags must be an array' }, 400)
    }

    // Update the tags for the image
    const { data, error } = await supabase
      .from('generation_images')
      .update({ tags, updated_at: new Date().toISOString() })
      .eq('id', imageId)
      .select()
      .single()

    if (error) throw new Error(error.message)
    if (!data) return c.json({ error: 'Image not found' }, 404)

    return c.json({ success: true, image: data })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to update tags'
    console.error(message)
    return c.json({ error: 'Failed to update tags', message }, 500)
  }
})

// Get all unique tags from user's images
// Finalize a batch generation (mark as completed in options)
app.post('/api/generate/finalize', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    // Accept batchId from header or JSON/form body
    const headerBatch = c.req.raw.headers.get('X-Generation-Group') || c.req.raw.headers.get('x-generation-group')

    let bodyBatch: string | undefined
    try {
      const ct = c.req.header('content-type') || ''
      if (/application\/json/i.test(ct)) {
        const json = await c.req.json().catch(() => ({} as any))
        const v = (json['batchId'] ?? json['groupId'] ?? json['generationId']) as any
        const s = v ? v.toString().trim() : ''
        bodyBatch = s || undefined
      } else {
        const form = await c.req.parseBody()
        const v = (form['batchId'] ?? form['groupId'] ?? form['generationId']) as any
        const s = v ? v.toString().trim() : ''
        bodyBatch = s || undefined
      }
    } catch {}

    const proposed = headerBatch || bodyBatch
    const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
    if (!proposed || !isUuid(proposed)) {
      return c.json({ error: 'batchId (generationId) is required and must be a UUID.' }, 400)
    }
    const generationId = proposed

    // Verify ownership
    const { data: gen, error: genErr } = await supabase
      .from('generations')
      .select('id, user_id, options')
      .eq('id', generationId)
      .single()
    if (genErr) return c.json({ error: genErr.message }, 404)
    if (!gen) return c.json({ error: 'Not found' }, 404)
    if (gen.user_id !== user.id) return c.json({ error: 'Forbidden' }, 403)

    // Update options.finalized and options.finalizedAt
    const nextOptions = { ...(gen.options || {}), finalized: true, finalizedAt: new Date().toISOString() }
    const { error: updErr } = await supabase
      .from('generations')
      .update({ options: nextOptions })
      .eq('id', generationId)
    if (updErr) return c.json({ error: updErr.message }, 500)

    // Count images
    const { count: imagesCount, error: imgErr } = await supabase
      .from('generation_images')
      .select('id', { count: 'exact', head: true })
      .eq('generation_id', generationId)
    if (imgErr) return c.json({ error: imgErr.message }, 500)

    return c.json({ success: true, generationId, finalized: true, imagesCount: imagesCount || 0 })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to finalize generation'
    console.error(message)
    return c.json({ error: 'Failed to finalize generation', message }, 500)
  }
})

app.get('/api/tags', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    // Get all images with their tags for the authenticated user
    const { data: images, error } = await supabase
      .from('generation_images')
      .select('tags')
      .not('tags', 'is', null)

    if (error) throw new Error(error.message)

    // Extract and deduplicate all tag labels
    const allTags = new Set<string>()
    images?.forEach(img => {
      if (Array.isArray(img.tags)) {
        img.tags.forEach((tag: any) => {
          if (tag && tag.label) {
            allTags.add(tag.label)
          }
        })
      }
    })

    return c.json({ tags: Array.from(allTags).sort() })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to fetch tags'
    console.error(message)
    return c.json({ error: 'Failed to fetch tags', message }, 500)
  }
})

// Update label for a specific image
app.put('/api/images/:id/label', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    const imageId = c.req.param('id')
    const body = await c.req.json()
    const { label } = body

    if (typeof label !== 'string') {
      return c.json({ error: 'Label must be a string' }, 400)
    }

    // Update the label for the image
    const { data, error } = await supabase
      .from('generation_images')
      .update({ label, updated_at: new Date().toISOString() })
      .eq('id', imageId)
      .select()
      .single()

    if (error) throw new Error(error.message)
    if (!data) return c.json({ error: 'Image not found' }, 404)

    return c.json({ success: true, image: data })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to update label'
    console.error(message)
    return c.json({ error: 'Failed to update label', message }, 500)
  }
})

// User-friendly history endpoint
app.get('/api/history', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    const url = new URL(c.req.url)
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)))
    const page = Math.max(1, Number(url.searchParams.get('page') || 1))
    const from = (page - 1) * limit
    const to = from + limit - 1

    // Get generations with a preview of their images
    const { data: gens, error: genErr, count } = await supabase
      .from('generations')
      .select(`
        id,
        prompt,
        provider,
        model,
        count,
        created_at,
        options,
        generation_images!inner (
          id,
          storage_path,
          mime_type,
          label,
          realism,
          tags
        )
      `, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (genErr) throw new Error(genErr.message)

    // Process results to create signed URLs and format for history view
    const bucket = supabase.storage.from('generations')
    const historyItems = await Promise.all(
      (gens || []).map(async (gen: any) => {
        const imagesWithUrls = await Promise.all(
          (gen.generation_images || []).map(async (img: any) => {
            const { data: signed, error: signErr } = await bucket.createSignedUrl(img.storage_path, SIGNED_URL_TTL_SECONDS)
            if (signErr) throw new Error(signErr.message)
            return {
              id: img.id,
              signedUrl: signed.signedUrl,
              mimeType: img.mime_type,
              label: img.label,
              realism: img.realism,
              tags: img.tags || []
            }
          })
        )

        return {
          id: gen.id,
          prompt: gen.prompt,
          provider: gen.provider,
          model: gen.model,
          imageCount: gen.count,
          createdAt: gen.created_at,
          finalized: !!(gen.options && (gen.options as any).finalized === true),
          // Show first image as preview thumbnail
          preview: imagesWithUrls[0] || null,
          totalImages: imagesWithUrls.length
        }
      })
    )

    return c.json({
      total: count || 0,
      page,
      limit,
      history: historyItems
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to fetch history'
    console.error(message)
    return c.json({ error: 'Failed to fetch history', message }, 500)
  }
})

// Get detailed history item with all images
app.get('/api/history/:id', async (c) => {
  try {
    const user = await getAuthUser(c.req.raw)
    if (!user) return c.json({ error: 'Unauthorized' }, 401)

    const supabase = await getAuthenticatedSupabase(c.req.raw)
    if (!supabase) return c.json({ error: 'Authentication required' }, 401)

    const id = c.req.param('id')

    // Get the generation with all its details
    const { data: gen, error: genErr } = await supabase
      .from('generations')
      .select(`
        id,
        request_id,
        prompt,
        provider,
        model,
        options,
        count,
        references_count,
        created_at
      `)
      .eq('id', id)
      .single()

    if (genErr) throw new Error(genErr.message)
    if (!gen) return c.json({ error: 'History item not found' }, 404)

    // Get all images for this generation
    const { data: imgs, error: imgErr } = await supabase
      .from('generation_images')
      .select('id, storage_path, mime_type, label, realism, tags, created_at')
      .eq('generation_id', id)
      .order('created_at', { ascending: true })

    if (imgErr) throw new Error(imgErr.message)

    // Create signed URLs for all images
    const bucket = supabase.storage.from('generations')
    const images = await Promise.all(
      (imgs || []).map(async (img) => {
        const { data: signed, error: signErr } = await bucket.createSignedUrl(img.storage_path, SIGNED_URL_TTL_SECONDS)
        if (signErr) throw new Error(signErr.message)
        return {
          id: img.id,
          signedUrl: signed.signedUrl,
          storagePath: img.storage_path,
          mimeType: img.mime_type,
          label: img.label,
          realism: img.realism,
          tags: img.tags || [],
          createdAt: img.created_at
        }
      })
    )

    const finalized = !!(gen.options && (gen.options as any).finalized === true)
    const completedAt = (gen.options as any)?.finalizedAt || null
    const lastActivityAt = (gen.options as any)?.lastActivityAt || null
    const itemsCompleted = images.length
    const itemsExpected = gen.count
    const status = finalized ? 'completed' : 'running'

    return c.json({
      id: gen.id,
      batchId: gen.id,
      requestId: gen.request_id,
      prompt: gen.prompt,
      provider: gen.provider,
      model: gen.model,
      options: gen.options,
      requestedCount: gen.count,
      referencesCount: gen.references_count,
      createdAt: gen.created_at,
      lastActivityAt,
      completedAt,
      finalized,
      status,
      itemsExpected,
      itemsCompleted,
      images
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to fetch history item'
    console.error(message)
    return c.json({ error: 'Failed to fetch history item', message }, 500)
  }
})
