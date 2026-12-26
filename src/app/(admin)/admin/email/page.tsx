'use client'
import { askConfirm, askText } from '@/components/ui/AskDialog'
import { Suspense, useState, useEffect, useRef, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import NextLink from 'next/link'
import {
  Send, Users, Mail, Clock, CheckCircle, XCircle, Loader2, RefreshCw,
  Bold, Italic, Underline, Link, List, ListOrdered, Quote, Minus,
  Undo, Redo, Paperclip, X, Upload, ChevronDown, FileText, Image,
  File, Save, Code, FlaskConical, BookOpen, Trash2, Play, Ban,
  ChevronLeft, ChevronRight, AlertCircle, Layers, Eye, RotateCcw, Pencil, Search,
} from 'lucide-react'
import { toast } from 'react-hot-toast'

// ─── Types ────────────────────────────────────────────────────────────────────

type Campaign = {
  id: string; subject: string; audience: string; status: string; provider: string
  totalCount: number; sentCount: number; createdAt: string; updatedAt: string
  /** Real results from the delivery log */
  delivered: number; failed: number
}
/** One campaign with its message, from /api/admin/email/[id]?full=1 */
type FullCampaign = Omit<Campaign, 'delivered' | 'failed'> & {
  htmlBody: string; textBody: string | null; dailyLimit: number
  manualRecipients: string; ccRecipients: string; bccRecipients: string; attachments: string
}
type Unsubscribed = { id: string; email: string; createdAt: string }
type Template = { id: string; name: string; subject: string; htmlBody: string; updatedAt: string }
type LogEntry = { id: string; campaignId: string; to: string; status: string; error: string | null; sentAt: string }
type AttachmentMeta = { filename: string; url: string; contentType: string; size: number }

// ─── Helpers ──────────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isValidEmail = (e: string) => EMAIL_RE.test(e.trim())
function formatBytes(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1048576).toFixed(1)} MB`
}

const parseList = <T,>(v: string | null | undefined): T[] => {
  try { const a = JSON.parse(v ?? '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
const shortDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** An email shown as recipients see it. The sandbox stops anything inside it from running in the admin panel. */
function EmailFrame({ html, className = '' }: { html: string; className?: string }) {
  return <iframe title="Email preview" sandbox="" srcDoc={html} className={`w-full rounded-xl border border-surface-200 bg-white ${className}`} />
}

const AUDIENCE_LABEL: Record<string, string> = { users: 'Registered users', subscribers: 'Subscribers', both: 'Everyone', none: 'Manual list', contacts: 'Contacts list', event: 'Event registrants' }
const audienceLabel = (a: string) => AUDIENCE_LABEL[a.split(':')[0]] ?? a

/** Pages of the Email section, shown as the menu across the top. `?tab=` keeps each one linkable. */
const TABS = [
  { id: 'compose', label: 'Compose' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'outbox', label: 'Outbox' },
  { id: 'history', label: 'History' },
  { id: 'log', label: 'Delivery log' },
  { id: 'templates', label: 'Templates' },
  { id: 'unsubscribed', label: 'Unsubscribed' },
] as const
type Tab = (typeof TABS)[number]['id']

// ─── StatusBadge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
    DRAFT:      { label: 'Draft',      color: 'bg-gray-100 text-gray-600',    icon: <Clock className="h-3 w-3" /> },
    SENDING:    { label: 'Sending…',   color: 'bg-brand-100 text-brand-700',    icon: <Loader2 className="h-3 w-3 animate-spin" /> },
    COMPLETED:  { label: 'Sent',  color: 'bg-green-100 text-green-700',  icon: <CheckCircle className="h-3 w-3" /> },
    FAILED:     { label: 'Failed',     color: 'bg-red-100 text-red-700',      icon: <XCircle className="h-3 w-3" /> },
    CANCELLED:  { label: 'Stopped',  color: 'bg-brand-100 text-brand-700',icon: <Ban className="h-3 w-3" /> },
  }
  const s = map[status] ?? map.DRAFT
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${s.color}`}>
      {s.icon}{s.label}
    </span>
  )
}

// ─── ChipInput ────────────────────────────────────────────────────────────────

function ChipInput({ chips, onChange, placeholder = 'Add email…' }: { chips: string[]; onChange: (c: string[]) => void; placeholder?: string }) {
  const [input, setInput] = useState('')
  const add = (raw: string) => {
    const emails = raw.split(/[\n,;]+/).map(e => e.trim().toLowerCase()).filter(isValidEmail)
    const next = Array.from(new Set([...chips, ...emails]))
    if (next.length > chips.length) onChange(next)
    setInput('')
  }
  return (
    <div className="flex flex-wrap gap-1.5 px-3 py-2 border border-gray-200 rounded-xl min-h-[44px] focus-within:ring-2 focus-within:ring-brand-500 bg-white">
      {chips.map(email => (
        <span key={email} className="inline-flex items-center gap-1 px-2.5 py-1 bg-brand-50 text-brand-700 rounded-lg text-xs font-medium max-w-[220px]">
          <span className="truncate">{email}</span>
          <button type="button" onClick={() => onChange(chips.filter(c => c !== email))} className="shrink-0 hover:text-red-500 transition-colors ml-0.5">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input value={input} onChange={e => setInput(e.target.value)}
        onKeyDown={e => { if (['Enter', ',', 'Tab'].includes(e.key)) { e.preventDefault(); if (input) add(input) } else if (e.key === 'Backspace' && !input && chips.length) onChange(chips.slice(0, -1)) }}
        onPaste={e => { e.preventDefault(); add(e.clipboardData.getData('text')) }}
        onBlur={() => { if (input) add(input) }}
        placeholder={chips.length === 0 ? placeholder : ''}
        className="flex-1 min-w-[180px] text-sm outline-none bg-transparent py-0.5 px-1"
      />
    </div>
  )
}

// ─── CsvImport ────────────────────────────────────────────────────────────────

function CsvImport({ onImport }: { onImport: (emails: string[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = e => {
      const emails = (e.target?.result as string).split(/[\n\r]+/).map(l => l.split(',')[0].trim().toLowerCase()).filter(isValidEmail)
      emails.length ? (onImport(emails), toast.success(`Imported ${emails.length} emails`)) : toast.error('No valid emails found')
    }
    reader.readAsText(file)
  }
  return (
    <>
      <input ref={inputRef} type="file" accept=".csv,.txt" className="hidden" onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]) }} />
      <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
        <Upload className="h-3.5 w-3.5" /> Import CSV
      </button>
    </>
  )
}

// ─── RichTextEditor ───────────────────────────────────────────────────────────

function RichTextEditor({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const initialized = useRef(false)
  const [sourceMode, setSourceMode] = useState(false)

  useEffect(() => { if (editorRef.current && !initialized.current) { editorRef.current.innerHTML = value; initialized.current = true } }, []) // eslint-disable-line
  useEffect(() => { if (editorRef.current && value === '' && initialized.current) editorRef.current.innerHTML = '' }, [value])

  const handleInput = useCallback(() => { if (editorRef.current) onChange(editorRef.current.innerHTML) }, [onChange])
  const exec = (cmd: string, val?: string) => { editorRef.current?.focus(); document.execCommand(cmd, false, val); handleInput() }
  const insertLink = async () => {
    // The dialog takes the focus, so remember the selected text and select it again before linking
    const sel = window.getSelection()
    const range = sel?.rangeCount && editorRef.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null
    const url = (await askText('Insert a link', { details: 'Web address the selected text should open.', initial: 'https://', yes: 'Insert' }))?.trim()
    if (!url || url === 'https://') return
    editorRef.current?.focus()
    if (range) { sel?.removeAllRanges(); sel?.addRange(range) }
    exec('createLink', url)
  }
  const toggleSource = () => {
    if (!sourceMode) { setSourceMode(true) } else {
      const ta = document.getElementById('html-source-ta') as HTMLTextAreaElement | null
      if (ta && editorRef.current) { editorRef.current.innerHTML = ta.value; onChange(ta.value) }
      setSourceMode(false)
    }
  }
  const TB = ({ onClick, icon, title, active }: { onClick: () => void; icon: React.ReactNode; title: string; active?: boolean }) => (
    <button type="button" onMouseDown={e => { e.preventDefault(); onClick() }} title={title}
      className={`p-1.5 rounded transition-colors ${active ? 'bg-brand-100 text-brand-700' : 'hover:bg-gray-100 text-gray-600 hover:text-gray-900'}`}>
      {icon}
    </button>
  )
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-brand-500">
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-gray-100 bg-gray-50 flex-wrap">
        {!sourceMode && <>
          <TB onClick={() => exec('bold')} icon={<Bold className="h-3.5 w-3.5" />} title="Bold" />
          <TB onClick={() => exec('italic')} icon={<Italic className="h-3.5 w-3.5" />} title="Italic" />
          <TB onClick={() => exec('underline')} icon={<Underline className="h-3.5 w-3.5" />} title="Underline" />
          <div className="w-px h-4 bg-gray-200 mx-1" />
          <TB onClick={insertLink} icon={<Link className="h-3.5 w-3.5" />} title="Insert link" />
          <div className="w-px h-4 bg-gray-200 mx-1" />
          <TB onClick={() => exec('insertUnorderedList')} icon={<List className="h-3.5 w-3.5" />} title="Bullet list" />
          <TB onClick={() => exec('insertOrderedList')} icon={<ListOrdered className="h-3.5 w-3.5" />} title="Numbered list" />
          <TB onClick={() => exec('formatBlock', 'blockquote')} icon={<Quote className="h-3.5 w-3.5" />} title="Blockquote" />
          <TB onClick={() => exec('insertHorizontalRule')} icon={<Minus className="h-3.5 w-3.5" />} title="Horizontal rule" />
          <div className="w-px h-4 bg-gray-200 mx-1" />
          <TB onClick={() => exec('undo')} icon={<Undo className="h-3.5 w-3.5" />} title="Undo" />
          <TB onClick={() => exec('redo')} icon={<Redo className="h-3.5 w-3.5" />} title="Redo" />
          <TB onClick={() => exec('removeFormat')} icon={<X className="h-3.5 w-3.5" />} title="Clear formatting" />
          <div className="w-px h-4 bg-gray-200 mx-1" />
        </>}
        <TB onClick={toggleSource} icon={<Code className="h-3.5 w-3.5" />} title={sourceMode ? 'Apply HTML' : 'Edit raw HTML'} active={sourceMode} />
        {sourceMode && <span className="text-xs text-brand-600 font-medium ml-1">HTML source  -  click <Code className="inline h-3 w-3" /> to apply</span>}
      </div>
      <div ref={editorRef} contentEditable={!sourceMode} suppressContentEditableWarning onInput={handleInput}
        className={`min-h-[280px] px-4 py-3 text-sm text-gray-800 outline-none [&_blockquote]:border-l-4 [&_blockquote]:border-gray-300 [&_blockquote]:pl-3 [&_blockquote]:text-gray-500 [&_a]:text-brand-600 [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 ${sourceMode ? 'hidden' : ''}`}
        style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }} />
      {sourceMode && <textarea id="html-source-ta" defaultValue={value} onChange={e => onChange(e.target.value)} className="w-full min-h-[280px] px-4 py-3 text-xs font-mono text-green-400 bg-gray-950 outline-none resize-y" spellCheck={false} />}
    </div>
  )
}

// ─── AttachmentUploader ───────────────────────────────────────────────────────

function AttachmentUploader({ attachments, onAdd, onRemove }: { attachments: AttachmentMeta[]; onAdd: (a: AttachmentMeta) => void; onRemove: (url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const FI = ({ ct }: { ct: string }) => ct.startsWith('image/') ? <Image className="h-3.5 w-3.5" /> : ct.includes('pdf') ? <FileText className="h-3.5 w-3.5" /> : <File className="h-3.5 w-3.5" />

  const uploadFile = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) { toast.error(`${file.name} exceeds 10 MB`); return }
    const fd = new FormData(); fd.append('file', file)
    const res = await fetch('/api/admin/email/attachments', { method: 'POST', body: fd })
    if (!res.ok) { toast.error(`Failed to upload ${file.name}`); return }
    onAdd(await res.json())
  }
  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setUploading(true); await Promise.all(Array.from(files).map(uploadFile)); setUploading(false)
  }
  return (
    <div>
      <div onDragOver={e => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files) }}
        onClick={() => inputRef.current?.click()}
        className={`flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed rounded-xl cursor-pointer transition-colors text-sm ${dragOver ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-500'}`}>
        {uploading ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading…</> : <><Paperclip className="h-4 w-4" /> Drag & drop or click to attach (max 10 MB)</>}
      </div>
      <input ref={inputRef} type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*" className="hidden" onChange={e => handleFiles(e.target.files)} />
      {attachments.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {attachments.map(a => (
            <div key={a.url} className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg text-xs text-gray-700">
              <span className="text-gray-400"><FI ct={a.contentType} /></span>
              <span className="flex-1 truncate font-medium">{a.filename}</span>
              <span className="text-gray-400 shrink-0">{formatBytes(a.size)}</span>
              <button type="button" onClick={() => onRemove(a.url)} className="text-gray-400 hover:text-red-500 transition-colors"><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── CampaignCard ─────────────────────────────────────────────────────────────

const btn = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-50 transition-colors'
const btnMain = `${btn} bg-brand-600 text-white hover:bg-brand-700`
const btnLight = `${btn} border border-brand-300 text-brand-700 hover:bg-brand-50`
const btnDanger = `${btn} text-red-700 hover:bg-red-50`

/** At the Microsoft mailbox's pace of about 28 a minute */
function timeLeft(people: number) {
  const minutes = Math.max(1, Math.ceil(people / 28))
  return minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${(minutes / 60).toFixed(1).replace('.0', '')} hours`
}

function CampaignCard({ campaign: c, onAction, onOpen, onDeleted }: {
  campaign: Campaign; onAction: () => void
  /** Drafts open in Compose; everything else opens the preview. */
  onOpen: () => Promise<void>
  onDeleted?: () => void
}) {
  const [acting, setActing] = useState(false)
  const pct = c.totalCount > 0 ? Math.round((c.sentCount / c.totalCount) * 100) : 0
  const draft = c.status === 'DRAFT'

  const doAction = async (action: 'cancel' | 'delete' | 'retry' | 'resume') => {
    if (action === 'cancel' && !(await askConfirm('Stop this email?', { details: 'People still waiting will not receive it.', yes: 'Stop sending', no: 'Keep sending', danger: true }))) return
    if (action === 'delete' && !(await askConfirm(draft ? 'Delete this draft?' : 'Delete this email and its delivery log?', { yes: 'Delete', danger: true }))) return
    if (action === 'retry' && !(await askConfirm('Send this email again?', { details: 'People who already received it are skipped.', yes: 'Send again' }))) return
    if (action === 'resume' && !(await askConfirm('Send to the remaining people now?', { yes: 'Continue sending' }))) return
    setActing(true)
    try {
      const res = await fetch(`/api/admin/email/${c.id}`, action === 'delete'
        ? { method: 'DELETE' }
        : { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
      const d = await res.json()
      if (!res.ok) { toast.error(d.error ?? 'That did not work. Please try again.'); return }
      if (d.paused) { toast.error(`Paused: ${d.paused}`, { duration: 9000 }); return }
      toast.success(d.background ? 'Sending. This page shows the progress.' : action === 'delete' ? 'Deleted' : action === 'cancel' ? 'Stopped' : `Sent to ${d.sent} more${d.status === 'COMPLETED' ? '. All done.' : ''}`)
      if (action === 'delete') onDeleted?.()
    } catch { toast.error('Could not connect. Please try again.') }
    finally { setActing(false); onAction() }
  }
  const open = async () => { setActing(true); try { await onOpen() } finally { setActing(false) } }

  return (
    <li className="rounded-2xl border border-surface-200 bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[17px] font-bold leading-snug text-ink-900 break-words">{c.subject}</p>
          <p className="mt-0.5 text-sm text-ink-500">
            {audienceLabel(c.audience)}, {c.totalCount.toLocaleString('en')} {c.totalCount === 1 ? 'person' : 'people'}. {draft ? 'Saved' : 'Created'} {shortDate(draft ? c.updatedAt : c.createdAt)}
          </p>
        </div>
        <StatusBadge status={c.status} />
      </div>

      {c.status === 'SENDING' && (
        <div className="mt-4">
          <div className="h-2 rounded-full bg-surface-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Sent so far"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1.5 text-sm text-ink-500">{c.sentCount.toLocaleString('en')} of {c.totalCount.toLocaleString('en')} done. {c.provider === 'microsoft' ? `About ${timeLeft(c.totalCount - c.sentCount)} left. You can close this page.` : 'The rest continue every morning, or send them now.'}</p>
        </div>
      )}
      {!draft && (c.delivered > 0 || c.failed > 0) && (
        <p className="mt-3 text-sm text-ink-500">
          <span className="font-bold text-emerald-700">{c.delivered.toLocaleString('en')} sent</span>
          {c.failed > 0 && <>, <span className="font-bold text-red-700">{c.failed.toLocaleString('en')} failed</span></>}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {draft && <button onClick={open} disabled={acting} className={btnMain}><Pencil className="h-4 w-4" /> Open draft</button>}
        {c.status === 'SENDING' && <>
          <button onClick={() => doAction('resume')} disabled={acting} className={btnMain}>{acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Send the rest now</button>
          <button onClick={() => doAction('cancel')} disabled={acting} className={btnDanger}><Ban className="h-4 w-4" /> Stop</button>
        </>}
        {!draft && <button onClick={open} disabled={acting} className={btnLight}><Eye className="h-4 w-4" /> View</button>}
        {c.status === 'FAILED' && <button onClick={() => doAction('retry')} disabled={acting} className={btnLight}>{acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Send again</button>}
        {c.status !== 'SENDING' && <button onClick={() => doAction('delete')} disabled={acting} className={`${btnDanger} ml-auto`}><Trash2 className="h-4 w-4" /> Delete</button>}
      </div>
    </li>
  )
}

const Spinner = () => <div className="flex justify-center py-16" role="status"><Loader2 className="h-6 w-6 animate-spin text-brand-300" /><span className="sr-only">Loading</span></div>

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-surface-200 px-5 py-14 text-center">
      <Mail className="mx-auto mb-3 h-9 w-9 text-brand-200" aria-hidden />
      <p className="font-bold text-ink-900">{title}</p>
      <p className="mt-1 text-[15px] text-ink-500">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex min-w-0 w-full sm:w-72 items-center gap-2 rounded-xl border border-surface-300 bg-white px-3.5 focus-within:border-brand-600">
      <Search className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={label} className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] placeholder:text-ink-400 focus:outline-none" />
    </label>
  )
}

function Chips<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={`rounded-full border px-4 py-2 text-sm font-medium ${value === o.id ? 'border-brand-600 bg-brand-50 font-bold text-brand-800' : 'border-surface-300 text-ink-600 hover:bg-surface-50'}`}>{o.label}</button>
      ))}
    </div>
  )
}

/** Search + pages for the two address lists (delivery log and unsubscribed). */
function usePagedList<T>(view: 'log' | 'unsubscribed', key: string, active: boolean, extra = '') {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<{ rows: T[]; total: number; pages: number } | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => { setPage(1) }, [q, extra])
  useEffect(() => {
    if (!active) return
    const ctl = new AbortController()
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/email?view=${view}&page=${page}&q=${encodeURIComponent(q)}${extra}`, { signal: ctl.signal })
        if (!res.ok) throw new Error()
        const d = await res.json()
        setData({ rows: d[key], total: d.total, pages: d.pages }); setError(false)
      } catch { if (!ctl.signal.aborted) setError(true) }
    }, q ? 300 : 0)
    return () => { clearTimeout(t); ctl.abort() }
  }, [view, key, active, q, page, extra])
  return { q, setQ, page, setPage, data, error }
}

function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (p: number) => void }) {
  if (pages <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-between gap-3">
      <p className="text-sm text-ink-500">Page {page} of {pages}</p>
      <div className="flex gap-2">
        <button onClick={() => setPage(page - 1)} disabled={page <= 1} className={btnLight}><ChevronLeft className="h-4 w-4" /> Back</button>
        <button onClick={() => setPage(page + 1)} disabled={page >= pages} className={btnLight}>Next <ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  )
}

// ─── Base Templates ───────────────────────────────────────────────────────────

const BASE_TEMPLATES = [
  {
    name: 'General Announcement',
    desc: 'Branded header, body text, and a call-to-action button.',
    preview: 'announcement',
    subject: '[Your Subject Here]',
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;">
  <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:40px 32px;text-align:center;">
    <h1 style="color:#ffffff;font-size:26px;margin:0;">[Your Headline Here]</h1>
  </div>
  <div style="padding:40px 32px;color:#1f2937;">
    <p style="font-size:16px;line-height:1.7;">[Opening paragraph  -  introduce the announcement and why it matters to your audience.]</p>
    <p style="font-size:16px;line-height:1.7;">[Supporting paragraph  -  add more context, details, or key information here.]</p>
    <div style="text-align:center;margin:36px 0;">
      <a href="https://thexcel360.com" style="display:inline-block;background:#005fc9;color:#ffffff;padding:14px 32px;border-radius:8px;font-weight:bold;text-decoration:none;font-size:16px;">[Call to Action]</a>
    </div>
    <p style="font-size:16px;line-height:1.7;">Warm regards,<br/><strong>The Xcel360 Team</strong></p>
  </div>
  <div style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="font-size:13px;color:#9ca3af;margin:0;">© 2026 Xcel360. Empowering scholars across Africa.</p>
  </div>
</div>`,
  },
  {
    name: 'Opportunity Alert',
    desc: 'Scholarship spotlight with deadline badges and a direct apply button.',
    preview: 'opportunity',
    subject: 'New Scholarship Opportunity: [Scholarship Name]',
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;">
  <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:40px 32px;text-align:center;">
    <span style="display:inline-block;background:rgba(255,255,255,0.2);color:#ffffff;padding:6px 16px;border-radius:20px;font-size:13px;font-weight:600;margin-bottom:16px;">New Opportunity</span>
    <h1 style="color:#ffffff;font-size:24px;margin:0;">[Scholarship Name]</h1>
    <p style="color:#b9d4fd;margin:8px 0 0;font-size:15px;">Offered by [Organisation Name]</p>
  </div>
  <div style="padding:40px 32px;color:#1f2937;">
    <div style="display:flex;gap:16px;margin-bottom:24px;flex-wrap:wrap;">
      <div style="flex:1;min-width:120px;background:#eef5ff;border-radius:10px;padding:16px;text-align:center;">
        <p style="font-size:12px;color:#6b7280;margin:0 0 4px;">Deadline</p>
        <p style="font-size:15px;font-weight:700;color:#002b5c;margin:0;">[Date]</p>
      </div>
      <div style="flex:1;min-width:120px;background:#eef5ff;border-radius:10px;padding:16px;text-align:center;">
        <p style="font-size:12px;color:#6b7280;margin:0 0 4px;">Value</p>
        <p style="font-size:15px;font-weight:700;color:#002b5c;margin:0;">[Amount]</p>
      </div>
      <div style="flex:1;min-width:120px;background:#eef5ff;border-radius:10px;padding:16px;text-align:center;">
        <p style="font-size:12px;color:#6b7280;margin:0 0 4px;">Open to</p>
        <p style="font-size:15px;font-weight:700;color:#002b5c;margin:0;">[Eligibility]</p>
      </div>
    </div>
    <p style="font-size:16px;line-height:1.7;">[Describe the scholarship  -  what it covers, who it is for, and why this is a great opportunity.]</p>
    <div style="text-align:center;margin:36px 0;">
      <a href="https://thexcel360.com/opportunities" style="display:inline-block;background:#005fc9;color:#ffffff;padding:14px 32px;border-radius:8px;font-weight:bold;text-decoration:none;font-size:16px;">View &amp; Apply Now</a>
    </div>
    <p style="font-size:14px;color:#6b7280;line-height:1.7;">Don't wait  -  deadlines fill up fast. Share this with someone who might benefit.</p>
    <p style="font-size:16px;line-height:1.7;margin-top:24px;">Best of luck,<br/><strong>The Xcel360 Team</strong></p>
  </div>
  <div style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="font-size:13px;color:#9ca3af;margin:0;">© 2026 Xcel360. Empowering scholars across Africa.</p>
  </div>
</div>`,
  },
  {
    name: 'Programme Update',
    desc: 'Cohort announcement with numbered highlights and what to expect.',
    preview: 'programme',
    subject: 'Xcel360 Programme Update  -  [Cohort Name]',
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;">
  <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:40px 32px;text-align:center;">
    <h1 style="color:#ffffff;font-size:26px;margin:0;">Programme Update</h1>
    <p style="color:#b9d4fd;margin:8px 0 0;font-size:15px;">[Cohort Name] · [Year]</p>
  </div>
  <div style="padding:40px 32px;color:#1f2937;">
    <p style="font-size:16px;line-height:1.7;">[Opening  -  share the programme news and set the context for readers.]</p>
    <div style="background:#eef5ff;border-radius:12px;padding:24px;margin:24px 0;">
      <p style="font-size:14px;font-weight:700;color:#002b5c;margin:0 0 16px;text-transform:uppercase;letter-spacing:0.05em;">What to Expect</p>
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:12px;">
        <span style="background:#005fc9;color:#fff;border-radius:50%;width:24px;height:24px;min-width:24px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:bold;">1</span>
        <p style="margin:4px 0 0;font-size:15px;color:#374151;">[Step or highlight one  -  describe a key benefit or milestone]</p>
      </div>
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:12px;">
        <span style="background:#005fc9;color:#fff;border-radius:50%;width:24px;height:24px;min-width:24px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:bold;">2</span>
        <p style="margin:4px 0 0;font-size:15px;color:#374151;">[Step or highlight two]</p>
      </div>
      <div style="display:flex;align-items:flex-start;gap:12px;">
        <span style="background:#005fc9;color:#fff;border-radius:50%;width:24px;height:24px;min-width:24px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:bold;">3</span>
        <p style="margin:4px 0 0;font-size:15px;color:#374151;">[Step or highlight three]</p>
      </div>
    </div>
    <p style="font-size:16px;line-height:1.7;">[Closing  -  next steps, how to get involved, or a call to action.]</p>
    <div style="text-align:center;margin:36px 0;">
      <a href="https://thexcel360.com/programs" style="display:inline-block;background:#005fc9;color:#ffffff;padding:14px 32px;border-radius:8px;font-weight:bold;text-decoration:none;font-size:16px;">Learn More</a>
    </div>
    <p style="font-size:16px;line-height:1.7;">With excitement,<br/><strong>The Xcel360 Team</strong></p>
  </div>
  <div style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="font-size:13px;color:#9ca3af;margin:0;">© 2026 Xcel360. Empowering scholars across Africa.</p>
  </div>
</div>`,
  },
  {
    name: 'Appreciation',
    desc: 'Warm thank-you with a highlighted callout and forward-looking close.',
    preview: 'appreciation',
    subject: 'Thank You for Being Part of Xcel360',
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;">
  <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:40px 32px;text-align:center;">
    <h1 style="color:#ffffff;font-size:28px;margin:0;">Thank You for Being Part of Xcel360</h1>
  </div>
  <div style="padding:40px 32px;color:#1f2937;">
    <p style="font-size:16px;line-height:1.7;">Dear Scholar,</p>
    <p style="font-size:16px;line-height:1.7;">[Opening  -  express genuine gratitude and what it means to the team.]</p>
    <p style="font-size:16px;line-height:1.7;">[Supporting paragraph  -  acknowledge their journey and your commitment to helping them.]</p>
    <div style="background:#eef5ff;border-left:4px solid #005fc9;padding:20px 24px;margin:32px 0;border-radius:0 8px 8px 0;">
      <p style="font-size:16px;line-height:1.7;margin:0;color:#002b5c;font-weight:600;">[Key message  -  one powerful forward-looking sentence]</p>
      <p style="font-size:15px;line-height:1.7;margin:8px 0 0;color:#374151;">[Supporting detail  -  what's coming next, what you're working on for them.]</p>
    </div>
    <p style="font-size:16px;line-height:1.7;">[Closing  -  encouraging and warm. Remind them you're with them every step.]</p>
    <p style="font-size:16px;line-height:1.7;margin-top:32px;">With gratitude,<br/><strong>The Xcel360 Team</strong></p>
  </div>
  <div style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="font-size:13px;color:#9ca3af;margin:0;">© 2026 Xcel360. Empowering scholars across Africa.</p>
  </div>
</div>`,
  },
  {
    name: 'Event Reconnect',
    desc: 'Re-engage past event attendees  -  introduces the platform, teases the next event, and links to WhatsApp.',
    preview: 'reconnect',
    subject: "A lot has happened since our last event  -  meet Xcel360",
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;">
  <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:40px 32px;text-align:center;">
    <p style="color:#b9d4fd;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;margin:0 0 14px;">From the Xcel360 Team</p>
    <h1 style="color:#ffffff;font-size:26px;margin:0 0 10px;line-height:1.3;">We've Been Building Something for You</h1>
    <p style="color:#dceafe;font-size:15px;margin:0;">Introducing the Xcel360 Scholarship Platform</p>
  </div>
  <div style="padding:40px 32px;color:#1f2937;">
    <p style="font-size:16px;line-height:1.7;">Hi Scholar,</p>
    <p style="font-size:16px;line-height:1.7;">It's been a minute since we connected at our last event  -  and it's been a busy one. We've been working tirelessly behind the scenes, and we're excited to finally share what we've built.</p>
    <p style="font-size:16px;line-height:1.7;">Meet <strong>Xcel360</strong>  -  a scholarship discovery platform built to help you navigate your scholarship journey, search smarter, and find the right programme for you.</p>
    <div style="background:#eef5ff;border-radius:12px;padding:24px;margin:28px 0;">
      <p style="font-size:13px;font-weight:700;color:#002b5c;margin:0 0 16px;text-transform:uppercase;letter-spacing:0.06em;">What Xcel360 gives you</p>
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px;">
        <span style="color:#005fc9;font-size:16px;line-height:1;margin-top:3px;flex-shrink:0;">✦</span>
        <p style="margin:0;font-size:15px;color:#374151;line-height:1.6;"><strong>A rich scholarship database</strong>  -  curated opportunities updated regularly to support your journey</p>
      </div>
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px;">
        <span style="color:#005fc9;font-size:16px;line-height:1;margin-top:3px;flex-shrink:0;">✦</span>
        <p style="margin:0;font-size:15px;color:#374151;line-height:1.6;"><strong>Deadline reminders</strong>  -  save opportunities and get notified before they close</p>
      </div>
      <div style="display:flex;align-items:flex-start;gap:12px;">
        <span style="color:#005fc9;font-size:16px;line-height:1;margin-top:3px;flex-shrink:0;">✦</span>
        <p style="margin:0;font-size:15px;color:#374151;line-height:1.6;"><strong>More features on the way</strong>  -  we're constantly improving the platform to better support your search and applications</p>
      </div>
    </div>
    <p style="font-size:16px;line-height:1.7;">We're doing well, and we're genuinely proud of what we've put together for you. Check it out, explore, and let us know what you think.</p>
    <div style="text-align:center;margin:36px 0;">
      <a href="https://thexcel360.com" style="display:inline-block;background:#005fc9;color:#ffffff;padding:14px 36px;border-radius:8px;font-weight:bold;text-decoration:none;font-size:16px;">Explore the Platform</a>
    </div>
    <div style="background:#eef5ff;border-left:4px solid #005fc9;border-radius:0 8px 8px 0;padding:20px 24px;margin:28px 0;">
      <p style="font-size:15px;font-weight:700;color:#002b5c;margin:0 0 6px;">Something big is coming.</p>
      <p style="font-size:15px;color:#374151;line-height:1.7;margin:0;">Last year we had a Narrative. This year? Stay tuned  -  our next event is shaping up to be something you really don't want to miss.</p>
    </div>
    <p style="font-size:16px;line-height:1.7;">In the meantime, join our WhatsApp channel for real-time updates, resources, and opportunities dropped straight to your feed.</p>
    <div style="text-align:center;margin:32px 0;">
      <a href="https://www.whatsapp.com/channel/0029Vb6QBzT2v1IyBT8SYn30" style="display:inline-block;background:#25D366;color:#ffffff;padding:14px 36px;border-radius:8px;font-weight:bold;text-decoration:none;font-size:15px;">Join the WhatsApp Channel</a>
    </div>
    <p style="font-size:15px;color:#6b7280;line-height:1.7;text-align:center;">This is for you  -  let's make the most of this opportunity together.</p>
    <p style="font-size:16px;line-height:1.7;margin-top:32px;">With excitement,<br/><strong>The Xcel360 Team</strong></p>
  </div>
  <div style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="font-size:13px;color:#9ca3af;margin:0;">© 2026 Xcel360. Empowering scholars across Africa.</p>
  </div>
</div>`,
  },
  {
    name: 'Platform Invitation',
    desc: 'Invite external contacts to join Xcel360  -  highlights key benefits and links to sign up.',
    preview: 'invitation',
    subject: "You're Invited  -  Join Xcel360 and Discover Scholarships",
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;">
  <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:40px 32px;text-align:center;">
    <p style="color:#b9d4fd;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;margin:0 0 14px;">You're Invited</p>
    <h1 style="color:#ffffff;font-size:26px;margin:0 0 10px;line-height:1.3;">Discover Scholarships Built for You</h1>
    <p style="color:#dceafe;font-size:15px;margin:0;">Join Xcel360  -  Africa's scholarship discovery platform</p>
  </div>
  <div style="padding:40px 32px;color:#1f2937;">
    <p style="font-size:16px;line-height:1.7;">Hi [First Name],</p>
    <p style="font-size:16px;line-height:1.7;">We'd love to invite you to join <strong>Xcel360</strong>  -  a platform built to help students and young professionals across Africa find, track, and apply for scholarships, internships, and funding opportunities.</p>
    <div style="background:#eef5ff;border-radius:12px;padding:24px;margin:28px 0;">
      <p style="font-size:13px;font-weight:700;color:#002b5c;margin:0 0 16px;text-transform:uppercase;letter-spacing:0.06em;">What you get on Xcel360</p>
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px;">
        <span style="color:#005fc9;font-size:16px;line-height:1;margin-top:3px;flex-shrink:0;">✦</span>
        <p style="margin:0;font-size:15px;color:#374151;line-height:1.6;"><strong>Curated opportunities</strong>  -  scholarships, fellowships, and internships updated regularly</p>
      </div>
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px;">
        <span style="color:#005fc9;font-size:16px;line-height:1;margin-top:3px;flex-shrink:0;">✦</span>
        <p style="margin:0;font-size:15px;color:#374151;line-height:1.6;"><strong>Deadline tracking</strong>  -  save opportunities and get reminded before they close</p>
      </div>
      <div style="display:flex;align-items:flex-start;gap:12px;">
        <span style="color:#005fc9;font-size:16px;line-height:1;margin-top:3px;flex-shrink:0;">✦</span>
        <p style="margin:0;font-size:15px;color:#374151;line-height:1.6;"><strong>Personalised matches</strong>  -  opportunities matched to your field, level, and goals</p>
      </div>
    </div>
    <p style="font-size:16px;line-height:1.7;">It's completely free to join. Create your account in under a minute and start exploring opportunities that could change your future.</p>
    <div style="text-align:center;margin:36px 0;">
      <a href="https://thexcel360.com/signup" style="display:inline-block;background:#005fc9;color:#ffffff;padding:14px 36px;border-radius:8px;font-weight:bold;text-decoration:none;font-size:16px;">Create Your Free Account</a>
    </div>
    <p style="font-size:14px;color:#6b7280;line-height:1.7;text-align:center;">Already curious? Browse opportunities without signing in at <a href="https://thexcel360.com" style="color:#005fc9;text-decoration:none;">thexcel360.com</a></p>
    <p style="font-size:16px;line-height:1.7;margin-top:32px;">Looking forward to seeing you on the platform,<br/><strong>The Xcel360 Team</strong></p>
  </div>
  <div style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="font-size:13px;color:#9ca3af;margin:0;">© 2026 Xcel360. Empowering scholars across Africa.</p>
  </div>
</div>`,
  },
]

// ─── TemplateThumbnail ────────────────────────────────────────────────────────

function TemplateThumbnail({ type }: { type: string }) {
  const bar = 'rounded-sm bg-gray-200 h-2'
  return (
    <div className="w-full h-32 bg-white rounded-lg overflow-hidden border border-gray-100 flex flex-col gap-1.5 p-2 select-none pointer-events-none">
      <div className="w-full h-8 rounded-md bg-gradient-to-r from-brand-900 to-brand-500 flex items-center justify-center shrink-0">
        <div className="w-20 h-2 bg-white/50 rounded-full" />
      </div>
      {type === 'opportunity' && <>
        <div className="flex gap-1">
          {[0,1,2].map(i => <div key={i} className="flex-1 h-5 bg-accent-50 rounded" />)}
        </div>
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-4/5`} />
        <div className="flex justify-center mt-0.5"><div className="w-14 h-3 bg-brand-500 rounded" /></div>
      </>}
      {type === 'programme' && <>
        <div className="bg-accent-50 rounded p-1.5 space-y-1.5">
          {[0,1,2].map(i => (
            <div key={i} className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-full bg-brand-500 shrink-0" />
              <div className={`${bar} flex-1`} />
            </div>
          ))}
        </div>
        <div className="flex justify-center"><div className="w-14 h-3 bg-brand-500 rounded" /></div>
      </>}
      {type === 'appreciation' && <>
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-4/5`} />
        <div className="border-l-2 border-brand-400 pl-1.5 bg-accent-50 rounded-r py-1 space-y-1">
          <div className={`${bar} w-full`} />
          <div className={`${bar} w-3/5`} />
        </div>
        <div className={`${bar} w-2/3`} />
      </>}
      {type === 'announcement' && <>
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-4/5`} />
        <div className={`${bar} w-full`} />
        <div className="flex justify-center mt-0.5"><div className="w-14 h-3 bg-brand-500 rounded" /></div>
      </>}
      {type === 'invitation' && <>
        <div className="bg-accent-50 rounded p-1.5 space-y-1.5">
          {[0,1,2].map(i => (
            <div key={i} className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-brand-400 shrink-0" />
              <div className={`${bar} flex-1`} />
            </div>
          ))}
        </div>
        <div className={`${bar} w-full`} />
        <div className="flex justify-center"><div className="w-20 h-3 bg-brand-500 rounded" /></div>
      </>}
      {type === 'reconnect' && <>
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-4/5`} />
        <div className="border-l-2 border-brand-400 pl-1.5 bg-brand-50 rounded-r py-1 space-y-1">
          <div className={`${bar} w-full`} />
          <div className={`${bar} w-3/5`} />
        </div>
        <div className="flex justify-center gap-1.5 mt-0.5">
          <div className="w-10 h-3 bg-brand-500 rounded" />
          <div className="w-10 h-3 bg-green-500 rounded" />
        </div>
      </>}
      <div className="mt-auto h-3 bg-gray-50 rounded flex items-center justify-center shrink-0">
        <div className="w-16 h-1 bg-gray-200 rounded-full" />
      </div>
    </div>
  )
}

// ─── TemplateEditModal ───────────────────────────────────────────────────────

function TemplateEditModal({
  template,
  saving,
  onSave,
  onClose,
}: {
  template: Template
  saving: boolean
  onSave: (t: Template) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Template>(template)
  const [showPreview, setShowPreview] = useState(true)

  return (
    <div className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-[2px] animate-fade-in flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-3xl shadow-2xl ring-1 ring-ink-900/5 animate-pop-in w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">Edit Template</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">Template name</label>
              <input
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">Default subject</label>
              <input
                value={draft.subject}
                onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-gray-600">Email HTML</label>
              <button
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:text-brand-800"
              >
                <Eye className="h-3.5 w-3.5" /> {showPreview ? 'Hide preview' : 'Show preview'}
              </button>
            </div>
            <textarea
              value={draft.htmlBody}
              onChange={(e) => setDraft((d) => ({ ...d, htmlBody: e.target.value }))}
              rows={12}
              spellCheck={false}
              className="w-full text-xs font-mono border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-y"
            />
          </div>

          {showPreview && (
            <div>
              <p className="text-xs font-medium text-gray-600 mb-1.5">Live preview</p>
              <div className="border border-gray-200 rounded-xl overflow-hidden bg-gray-50">
                <iframe
                  title="Template preview"
                  sandbox=""
                  srcDoc={draft.htmlBody}
                  className="w-full h-72 bg-white"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(draft)}
            disabled={saving}
            className="inline-flex items-center gap-2 bg-brand-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-brand-700 disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── TemplateGallery ──────────────────────────────────────────────────────────

function TemplateGallery({ onSelect, onClose }: { onSelect: (subject: string, html: string) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/40 backdrop-blur-[2px] animate-fade-in"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="bg-white rounded-3xl shadow-2xl ring-1 ring-ink-900/5 animate-pop-in w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Choose a Template</h2>
            <p className="text-sm text-gray-400 mt-0.5">Pick a design  -  all placeholder text is editable</p>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-6">
          <div className="grid sm:grid-cols-2 gap-4">
            {BASE_TEMPLATES.map(t => (
              <div key={t.name}
                onClick={() => { onSelect(t.subject, t.html); onClose() }}
                className="border border-gray-100 rounded-2xl overflow-hidden hover:border-brand-400 hover:shadow-md transition-all cursor-pointer group">
                <div className="p-3 bg-gray-50 group-hover:bg-brand-50 transition-colors">
                  <TemplateThumbnail type={t.preview} />
                </div>
                <div className="p-4">
                  <p className="font-semibold text-gray-900 text-sm">{t.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{t.desc}</p>
                  <div className="mt-3 w-full py-2 bg-brand-600 group-hover:bg-brand-700 text-white rounded-lg text-xs font-semibold text-center transition-colors">
                    Use this template
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── CampaignPreviewModal ─────────────────────────────────────────────────────

function CampaignPreviewModal({
  campaign, onClose, onEditResend,
}: {
  campaign: FullCampaign
  onClose: () => void
  onEditResend: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/40 backdrop-blur-[2px] animate-fade-in"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="bg-white rounded-3xl shadow-2xl ring-1 ring-ink-900/5 animate-pop-in w-full max-w-2xl max-h-[88vh] flex flex-col">
        <div className="flex items-start justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="min-w-0 flex-1 mr-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide font-medium mb-1">Subject</p>
            <p className="font-semibold text-gray-900 leading-snug">{campaign.subject}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => { onEditResend(); onClose() }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-600 text-white rounded-lg text-xs font-semibold hover:bg-brand-700 transition-colors">
              <Send className="h-3.5 w-3.5" /> Use again
            </button>
            <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto flex-1 p-4">
          <EmailFrame html={campaign.htmlBody} className="h-[62vh]" />
        </div>
      </div>
    </div>
  )
}

// ─── Audience options ──────────────────────────────────────────────────────────

const AUDIENCE_OPTIONS = [
  { value: 'none',        label: 'Manual only',            desc: 'Send only to addresses entered in To field' },
  { value: 'event',       label: 'Event registrants',      desc: 'Everyone registered for a specific event' },
  { value: 'contacts',    label: 'Master contacts list',   desc: 'Everyone imported via Contacts page' },
  { value: 'users',       label: 'Registered users',       desc: 'All accounts in the platform' },
  { value: 'subscribers', label: 'Newsletter subscribers', desc: 'Homepage email signups' },
  { value: 'both',        label: 'Everyone',               desc: 'Users + subscribers (deduplicated)' },
]

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function AdminEmailPage() {
  return <Suspense fallback={<Spinner />}><EmailSection /></Suspense>
}

function EmailSection() {
  const requested = useSearchParams().get('tab')
  const tab: Tab = TABS.find((t) => t.id === requested)?.id ?? 'compose'
  // pushState keeps the back button working without reloading the page data
  const setTab = useCallback((t: Tab) => {
    if (t !== (new URLSearchParams(window.location.search).get('tab') ?? 'compose')) window.history.pushState(null, '', t === 'compose' ? '/admin/email' : `/admin/email?tab=${t}`)
    window.scrollTo(0, 0)
  }, [])
  const [draftId, setDraftId] = useState<string | null>(null)
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loadingCampaigns, setLoadingCampaigns] = useState(true)
  const [listError, setListError] = useState(false)
  const [resendConfigured, setResendConfigured] = useState<boolean | null>(null)
  const [sendchampConfigured, setSendchampConfigured] = useState<boolean | null>(null)
  const [provider, setProvider] = useState<'resend' | 'sendchamp' | 'microsoft'>('resend')
  /** Address of the Microsoft mailbox; null until it is set up */
  const [mailbox, setMailbox] = useState<string | null>(null)

  const [showGallery, setShowGallery] = useState(false)
  const [editorKey, setEditorKey] = useState(0)
  const [viewingCampaign, setViewingCampaign] = useState<FullCampaign | null>(null)

  // Compose fields
  const [subject, setSubject] = useState('')
  const [htmlBody, setHtmlBody] = useState('')
  const [textBody, setTextBody] = useState('')
  const [toChips, setToChips] = useState<string[]>([])
  const [ccChips, setCcChips] = useState<string[]>([])
  const [bccChips, setBccChips] = useState<string[]>([])
  const [showCcBcc, setShowCcBcc] = useState(false)
  const [audience, setAudience] = useState('subscribers')
  const [events, setEvents] = useState<{ id: string; title: string; date: string; count: number }[]>([])
  const [eventId, setEventId] = useState('')
  const [dailyLimit, setDailyLimit] = useState(100)
  /** Most Resend can send a day on the current plan */
  const [planLimit, setPlanLimit] = useState(100)
  const [sendAll, setSendAll] = useState(false)
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([])
  const [sending, setSending] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  const [preview, setPreview] = useState(false)

  // Test send
  const [testEmail, setTestEmail] = useState('')
  const [testSending, setTestSending] = useState(false)

  // Templates
  const [templates, setTemplates] = useState<Template[]>([])
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [newTemplateName, setNewTemplateName] = useState('')
  const [showSaveTemplate, setShowSaveTemplate] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null)

  // Lists
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'COMPLETED' | 'FAILED' | 'CANCELLED'>('ALL')
  const [historySearch, setHistorySearch] = useState('')
  const [logStatus, setLogStatus] = useState<'ALL' | 'SENT' | 'FAILED'>('ALL')
  const log = usePagedList<LogEntry>('log', 'logs', tab === 'log', logStatus === 'ALL' ? '' : `&status=${logStatus}`)
  const unsubscribed = usePagedList<Unsubscribed>('unsubscribed', 'people', tab === 'unsubscribed')

  const loadCampaigns = useCallback(async () => {
    setLoadingCampaigns(true)
    try {
      const res = await fetch('/api/admin/email')
      if (!res.ok) throw new Error()
      setCampaigns(await res.json()); setListError(false)
    } catch { setListError(true) }
    finally { setLoadingCampaigns(false) }
  }, [])

  const loadTemplates = useCallback(async () => {
    const res = await fetch('/api/admin/email/templates')
    if (res.ok) setTemplates(await res.json())
  }, [])

  useEffect(() => {
    loadCampaigns(); loadTemplates()
    fetch('/api/admin/email/status').then(r => r.json()).then(d => {
      setResendConfigured(d.resendConfigured ?? false)
      setSendchampConfigured(d.sendchampConfigured ?? false)
      setMailbox(d.microsoftSender ?? null)
      if (d.resendDailyLimit > 0) { setPlanLimit(d.resendDailyLimit); setDailyLimit(d.resendDailyLimit) }
    }).catch(() => { setResendConfigured(false); setSendchampConfigured(false) })
    fetch('/api/admin/events').then(r => r.json()).then(d => {
      if (Array.isArray(d)) setEvents(d.map((e: any) => ({ id: e.id, title: e.title, date: e.date, count: e._count?.registrations ?? 0 })))
    }).catch(() => {})
  }, [loadCampaigns, loadTemplates])

  const resetForm = () => {
    setSubject(''); setHtmlBody(''); setTextBody(''); setToChips([]); setCcChips([])
    setBccChips([]); setAttachments([]); setPreview(false); setShowCcBcc(false)
    setEventId(''); setDraftId(null); setAudience('subscribers')
    setEditorKey(k => k + 1)
  }

  /** Before a template or another email replaces what is being written. */
  const okToReplace = async () => !(subject.trim() || htmlBody.trim() || textBody.trim())
    || askConfirm('Replace what you are writing?', { details: 'Save it as a draft first if you want to keep it.', yes: 'Replace', no: 'Keep writing' })

  const applyTemplate = async (subj: string, html: string) => {
    if (!(await okToReplace())) return
    setSubject(subj); setHtmlBody(html); setProvider(p => (p === 'sendchamp' ? 'resend' : p)); setPreview(false); setEditorKey(k => k + 1); setTab('compose')
    toast.success('Template added. Replace the text in [brackets].')
  }

  const fetchFull = async (id: string): Promise<FullCampaign | null> => {
    try {
      const res = await fetch(`/api/admin/email/${id}?full=1`)
      if (res.ok) return await res.json()
    } catch { /* same message below */ }
    toast.error('Could not open it. Please try again.')
    return null
  }

  /** Put a saved email back into Compose: a draft carries on, a sent one becomes a new email. */
  const fillCompose = async (c: FullCampaign) => {
    if (!(await okToReplace())) return
    const [group, event = ''] = c.audience.split(':')
    const isDraft = c.status === 'DRAFT'
    setDraftId(isDraft ? c.id : null)
    setSubject(c.subject); setHtmlBody(c.htmlBody); setTextBody(c.textBody ?? '')
    setProvider(c.provider === 'sendchamp' || c.provider === 'microsoft' ? c.provider : 'resend')
    setAudience(group in AUDIENCE_LABEL ? group : 'none'); setEventId(event)
    setDailyLimit(c.provider === 'resend' ? Math.min(planLimit, c.dailyLimit) : planLimit); setSendAll(false)
    setToChips(isDraft ? parseList<string>(c.manualRecipients) : [])
    const cc = isDraft ? parseList<string>(c.ccRecipients) : [], bcc = isDraft ? parseList<string>(c.bccRecipients) : []
    setCcChips(cc); setBccChips(bcc); setShowCcBcc(cc.length + bcc.length > 0)
    setAttachments(parseList<AttachmentMeta>(c.attachments)); setPreview(false); setEditorKey(k => k + 1)
    setTab('compose')
  }

  const openCampaign = async (c: Campaign) => {
    const full = await fetchFull(c.id)
    if (!full) return
    if (full.status === 'DRAFT') await fillCompose(full)
    else setViewingCampaign(full)
  }

  const buildPayload = (isDraft: boolean) => ({
    subject, htmlBody, textBody, audience, eventId, provider, draftId,
    dailyLimit: provider === 'sendchamp' ? 5000 : sendAll ? planLimit : dailyLimit,
    manualRecipients: toChips, ccRecipients: ccChips,
    bccRecipients: bccChips, attachments, isDraft,
  })

  const validate = () => {
    if (!subject.trim()) { toast.error('Subject is required'); return false }
    if (provider === 'sendchamp' && !textBody.trim()) { toast.error('Write your plain text message for SendChamp'); return false }
    if (provider !== 'sendchamp' && !htmlBody.trim()) { toast.error('Email body is required'); return false }
    if (audience === 'none' && toChips.length === 0) { toast.error('Add at least one recipient or choose an audience group'); return false }
    if (audience === 'event' && !eventId) { toast.error('Select an event'); return false }
    return true
  }

  const handleSaveDraft = async () => {
    if (!subject.trim()) { toast.error('Add a subject so you can find this draft later'); return }
    setSavingDraft(true)
    try {
      const res = await fetch('/api/admin/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildPayload(true)) })
      const data = await res.json()
      if (!res.ok) { toast.error(data.error ?? 'Save failed'); return }
      toast.success('Draft saved'); setDraftId(data.campaignId); loadCampaigns()
    } catch { toast.error('Something went wrong') }
    finally { setSavingDraft(false) }
  }

  const handleSend = async () => {
    if (!validate()) return
    const audienceLabel = AUDIENCE_OPTIONS.find(a => a.value === audience)?.label ?? audience
    const evt = events.find(e => e.id === eventId)
    const audienceText = audience === 'event' && evt ? `${evt.count} registrants of "${evt.title}"` : audienceLabel
    const summary = audience === 'none' ? `${toChips.length} manual recipient${toChips.length > 1 ? 's' : ''}` : audienceText + (toChips.length ? ` + ${toChips.length} manual` : '')
    if (!(await askConfirm(`Send to ${summary}?`, { details: 'This cannot be undone.', yes: 'Send' }))) return
    setSending(true)
    try {
      const res = await fetch('/api/admin/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildPayload(false)) })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? 'Send failed')
        // It was created before it stopped, so carry on from Outbox rather than sending it all again
        if (data.campaignId) { resetForm(); setTab('outbox'); loadCampaigns() }
        return
      }
      if (data.background) {
        toast.success(`Sending to ${data.total.toLocaleString('en')} people. Follow it in Outbox.`)
        resetForm(); setTab('outbox'); loadCampaigns()
        return
      }
      if (data.paused) toast.error(`Paused: ${data.paused}`, { duration: 9000 })
      if (data.failed > 0) toast.error(`${data.failed} could not be sent. See Delivery log for the reason.`)
      const skipped = data.total - data.sent - data.failed
      if (data.status === 'COMPLETED' && skipped > 0) toast(`${skipped} skipped because they unsubscribed`)
      if (data.status === 'COMPLETED' && data.sent > 0) toast.success(`Sent to ${data.sent} ${data.sent === 1 ? 'person' : 'people'}`)
      else if (data.status === 'SENDING' && data.sent > 0) toast.success(`Sent to the first ${data.sent}. ${data.remaining} more will go out from tomorrow morning.`)
      resetForm(); setTab(data.status === 'COMPLETED' ? 'history' : 'outbox'); loadCampaigns()
    } catch { toast.error('Something went wrong') }
    finally { setSending(false) }
  }

  const handleTestSend = async () => {
    if (!testEmail.trim() || !isValidEmail(testEmail)) { toast.error('Enter a valid email'); return }
    if (!validate()) return
    setTestSending(true)
    try {
      const res = await fetch('/api/admin/email/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: testEmail, subject, htmlBody, textBody, provider }) })
      const d = await res.json()
      res.ok ? toast.success(`Test sent via ${d.provider ?? provider} to ${testEmail}`) : toast.error(d.error ?? 'Test send failed')
    } catch { toast.error('Something went wrong') }
    finally { setTestSending(false) }
  }

  const handleSaveTemplate = async () => {
    if (!newTemplateName.trim()) { toast.error('Template name required'); return }
    if (!htmlBody.trim()) { toast.error('Write an email body first'); return }
    setSavingTemplate(true)
    try {
      const res = await fetch('/api/admin/email/templates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newTemplateName, subject, htmlBody }) })
      const d = await res.json()
      if (res.ok) { toast.success('Template saved'); setTemplates(p => [d, ...p]); setNewTemplateName(''); setShowSaveTemplate(false) }
      else toast.error(d.error ?? 'Save failed')
    } catch { toast.error('Something went wrong') }
    finally { setSavingTemplate(false) }
  }

  const handleDeleteTemplate = async (id: string) => {
    if (!(await askConfirm('Delete this template?', { yes: 'Delete', danger: true }))) return
    const res = await fetch('/api/admin/email/templates', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    if (res.ok) { setTemplates(p => p.filter(t => t.id !== id)); toast.success('Deleted') }
  }

  const handleUpdateTemplate = async (updated: Template) => {
    if (!updated.name.trim()) { toast.error('Template name required'); return }
    if (!updated.htmlBody.trim()) { toast.error('Body required'); return }
    setSavingTemplate(true)
    try {
      const res = await fetch('/api/admin/email/templates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: updated.id, name: updated.name, subject: updated.subject, htmlBody: updated.htmlBody }),
      })
      const d = await res.json()
      if (res.ok) {
        setTemplates(p => p.map(t => (t.id === d.id ? d : t)))
        setEditingTemplate(null)
        toast.success('Template updated')
      } else toast.error(d.error ?? 'Update failed')
    } catch { toast.error('Something went wrong') }
    finally { setSavingTemplate(false) }
  }

  const mailboxSending = campaigns.some(c => c.status === 'SENDING' && c.provider === 'microsoft')
  useEffect(() => {
    if (tab !== 'outbox' || !mailboxSending) return
    const t = setInterval(() => { if (!document.hidden) loadCampaigns() }, 30_000)
    return () => clearInterval(t)
  }, [tab, mailboxSending, loadCampaigns])

  const drafts = campaigns.filter(c => c.status === 'DRAFT')
  const outbox = campaigns.filter(c => c.status === 'SENDING')
  const history = campaigns.filter(c => !['DRAFT', 'SENDING'].includes(c.status))
  const shownHistory = history.filter(c => (historyFilter === 'ALL' || c.status === historyFilter) && c.subject.toLowerCase().includes(historySearch.trim().toLowerCase()))
  const counts: Partial<Record<Tab, number>> = { drafts: drafts.length, outbox: outbox.length }
  const ready = subject.trim() && (provider === 'sendchamp' ? textBody.trim() : htmlBody.trim())

  const cards = (list: Campaign[], empty: React.ReactNode) =>
    listError ? <Empty title="Could not load your emails" text="Check your connection and try again." action={<button onClick={loadCampaigns} className={btnMain}>Try again</button>} />
    : loadingCampaigns && campaigns.length === 0 ? <Spinner />
    : list.length === 0 ? empty
    : <ul className="space-y-3">{list.map(c => <CampaignCard key={c.id} campaign={c} onAction={loadCampaigns} onOpen={() => openCampaign(c)} onDeleted={() => { if (c.id === draftId) setDraftId(null) }} />)}</ul>

  return (
    <div>
      <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-ink-900">Email</h1>
      <nav aria-label="Email" className="-mx-4 mt-4 mb-7 flex gap-1 overflow-x-auto border-b border-surface-200 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map(t => (
          <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined}
            ref={(el) => { if (el && tab === t.id && el.parentElement) { const nav = el.parentElement; if (el.offsetLeft + el.offsetWidth > nav.scrollLeft + nav.clientWidth || el.offsetLeft < nav.scrollLeft) nav.scrollLeft = el.offsetLeft - 24 } }}
            onClick={() => { setTab(t.id); if (['drafts', 'outbox', 'history'].includes(t.id)) loadCampaigns() }}
            className={`relative shrink-0 whitespace-nowrap px-3.5 py-3 text-[15px] ${tab === t.id ? 'font-bold text-brand-700 after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t after:bg-brand-600' : 'font-medium text-ink-600 hover:text-ink-900'}`}>
            {t.label}
            {!!counts[t.id] && <span className="ml-1.5 rounded-full bg-brand-100 px-2 py-0.5 text-xs font-bold text-brand-800">{counts[t.id]}</span>}
          </button>
        ))}
        <NextLink href="/admin/contacts" className="ml-auto shrink-0 whitespace-nowrap px-3.5 py-3 text-[15px] font-medium text-ink-600 hover:text-ink-900">Contacts</NextLink>
      </nav>

      {/* Provider not configured warning */}
      {((provider === 'resend' && resendConfigured === false) || (provider === 'sendchamp' && sendchampConfigured === false)) && (
        <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-5 py-4 mb-6">
          <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-red-700">{provider === 'resend' ? 'Resend' : 'SendChamp'} is not configured</p>
            <p className="text-red-600 mt-0.5">
              {provider === 'resend'
                ? <><code className="bg-red-100 px-1 rounded">RESEND_API_KEY</code> is missing. Get a free key at <strong>resend.com</strong> and add it to your Azure app settings.</>
                : <><code className="bg-red-100 px-1 rounded">SENDCHAMP_API_KEY</code> is missing. Get your key from <strong>sendchamp.com</strong> and add it to your Azure app settings.</>
              }
            </p>
          </div>
        </div>
      )}

      {/* ── Compose ── */}
      {tab === 'compose' && (
        <>
        {draftId && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3 text-[15px] text-brand-900">
            <span>You are editing a saved draft.</span>
            <button onClick={async () => { if (await okToReplace()) resetForm() }} className="font-bold text-brand-700 hover:underline">Start a new email</button>
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 min-w-0 space-y-4">
            {/* Email header */}
            <div className="bg-white rounded-2xl border border-surface-200 divide-y divide-gray-100">
              <div className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="w-8 text-right text-xs font-semibold text-gray-400 shrink-0">From</span>
                <span className="text-gray-500 text-xs">
                  {provider === 'microsoft' ? <span className="font-semibold text-brand-600">{mailbox}</span>
                    : <>Xcel360 via <span className="font-semibold text-brand-600">{provider === 'sendchamp' ? 'SendChamp' : 'Resend'}</span></>}
                </span>
              </div>
              <div className="flex items-start gap-3 px-5 py-3">
                <span className="w-8 text-right text-xs font-semibold text-gray-400 shrink-0 mt-2.5">To</span>
                <div className="flex-1 min-w-0">
                  <ChipInput chips={toChips} onChange={setToChips} placeholder="Type email + Enter, or paste multiple…" />
                  <div className="flex items-center gap-2 mt-2">
                    <CsvImport onImport={emails => setToChips(prev => Array.from(new Set([...prev, ...emails])))} />
                    {toChips.length > 0 && <span className="text-xs text-gray-400">{toChips.length} address{toChips.length > 1 ? 'es' : ''}</span>}
                    <button type="button" onClick={() => setShowCcBcc(v => !v)} className="ml-auto py-1.5 text-sm font-medium text-brand-700 hover:underline flex items-center gap-1">
                      CC / BCC <ChevronDown className={`h-3 w-3 transition-transform ${showCcBcc ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                </div>
              </div>
              {showCcBcc && <>
                <div className="flex items-start gap-3 px-5 py-3">
                  <span className="w-8 text-right text-xs font-semibold text-gray-400 shrink-0 mt-2.5">CC</span>
                  <div className="flex-1"><ChipInput chips={ccChips} onChange={setCcChips} placeholder="CC recipients…" /></div>
                </div>
                <div className="flex items-start gap-3 px-5 py-3">
                  <span className="w-8 text-right text-xs font-semibold text-gray-400 shrink-0 mt-2.5">BCC</span>
                  <div className="flex-1"><ChipInput chips={bccChips} onChange={setBccChips} placeholder="BCC recipients…" /></div>
                </div>
              </>}
              <div className="flex items-center gap-3 px-5 py-3">
                <span className="w-8 text-right text-xs font-semibold text-gray-400 shrink-0">Subj</span>
                <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Email subject line…"
                  className="flex-1 text-sm outline-none text-gray-900 placeholder-gray-400 bg-transparent" />
              </div>
            </div>

            {/* Editor */}
            <div className="bg-white rounded-2xl border border-surface-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-gray-700">Message</span>
                {provider !== 'sendchamp' && (
                  <div className="flex items-center gap-2">
                    <button onClick={() => setShowGallery(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 border border-brand-200 rounded-lg hover:bg-brand-50 transition-colors">
                      <Layers className="h-3.5 w-3.5" /> Templates
                    </button>
                    <button onClick={() => setPreview(v => !v)} className="px-2 py-1.5 text-sm text-brand-700 font-bold hover:underline">
                      {preview ? 'Edit' : 'Preview'}
                    </button>
                  </div>
                )}
              </div>

              {provider === 'sendchamp' ? (
                <div>
                  <p className="text-xs text-gray-400 mb-2">
                    Plain text only  -  write your email naturally. Links will be shown as full URLs.
                    Use <code className="bg-gray-100 px-1 rounded">[First Name]</code> to personalise.
                  </p>
                  <textarea
                    value={textBody}
                    onChange={e => setTextBody(e.target.value)}
                    placeholder={`XCEL360 · June 27, 2026\n\nHi [First Name],\n\nWrite your email here...\n\nSee you there!\nThe Xcel360 Team`}
                    className="w-full min-h-[340px] px-4 py-3 border border-gray-200 rounded-xl text-sm text-gray-800 outline-none focus:ring-2 focus:ring-brand-500 resize-y leading-relaxed"
                    spellCheck
                  />
                  <p className="text-xs text-gray-300 mt-1.5">
                    An unsubscribe link is automatically appended to each email.
                  </p>
                </div>
              ) : (
                preview
                  ? <EmailFrame html={htmlBody} className="h-[480px]" />
                  : <RichTextEditor key={editorKey} value={htmlBody} onChange={setHtmlBody} />
              )}
            </div>

            {/* Attachments */}
            <div className="bg-white rounded-2xl border border-surface-200 p-4">
              <p className="text-sm font-semibold text-gray-700 mb-3">Attachments</p>
              <AttachmentUploader attachments={attachments} onAdd={a => setAttachments(p => [...p, a])} onRemove={url => setAttachments(p => p.filter(a => a.url !== url))} />
            </div>

            {/* Test send */}
            <div className="bg-white rounded-2xl border border-surface-200 p-4">
              <p className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2"><FlaskConical className="h-4 w-4 text-brand-500" /> Test Send</p>
              <div className="flex gap-2">
                <input value={testEmail} onChange={e => setTestEmail(e.target.value)} placeholder="your@email.com"
                  className="min-w-0 flex-1 px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                <button onClick={handleTestSend} disabled={testSending || !testEmail.trim()}
                  className="flex items-center gap-2 px-4 py-2.5 bg-brand-500 text-white rounded-xl text-sm font-semibold hover:bg-brand-600 disabled:opacity-50 transition-colors whitespace-nowrap">
                  {testSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FlaskConical className="h-4 w-4" />}
                  Send Test
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">Sends to you only with a [TEST] prefix  -  not logged as a campaign.</p>
            </div>

            {/* Actions */}
            <div className="grid gap-2 sm:grid-cols-[1.6fr_1fr]">
              <button onClick={handleSend} disabled={sending || savingDraft || !ready}
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? 'Sending…' : 'Send email'}
              </button>
              <button onClick={handleSaveDraft} disabled={sending || savingDraft || !subject.trim()}
                className="w-full flex items-center justify-center gap-2 py-3 border border-gray-200 text-gray-600 rounded-xl font-medium hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm">
                {savingDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {savingDraft ? 'Saving…' : draftId ? 'Save draft' : 'Save as draft'}
              </button>
            </div>
          </div>

          {/* Right sidebar */}
          <div className="space-y-4">
            {/* Templates quick load */}
            {templates.length > 0 && (
              <div className="bg-white rounded-2xl border border-surface-200 p-4">
                <p className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-brand-600" /> Load Template</p>
                <div className="space-y-1.5">
                  {templates.slice(0, 5).map(t => (
                    <button key={t.id} onClick={() => applyTemplate(t.subject, t.htmlBody)}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-brand-50 rounded-lg transition-colors text-sm text-gray-700 hover:text-brand-700">
                      <BookOpen className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <span className="truncate flex-1">{t.name}</span>
                    </button>
                  ))}
                  {templates.length > 5 && <button onClick={() => setTab('templates')} className="text-xs text-brand-700 font-medium pl-3">View all {templates.length} →</button>}
                </div>
              </div>
            )}

            {/* Sending provider */}
            <div className="bg-white rounded-2xl border border-surface-200 p-5">
              <label className="block text-sm font-semibold text-gray-700 mb-3">Send with</label>
              <div className="space-y-2">
                <label className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors ${provider === 'resend' ? 'border-brand-500 bg-brand-50' : 'border-gray-100 hover:border-gray-200'}`}>
                  <input type="radio" name="provider" value="resend" checked={provider === 'resend'} onChange={() => setProvider('resend')} className="mt-0.5 text-brand-600" />
                  <div>
                    <p className="text-sm font-medium text-gray-900 flex items-center gap-2">
                      Resend
                      {resendConfigured === true && <span className="text-xs text-green-600 font-normal">✓ configured</span>}
                      {resendConfigured === false && <span className="text-xs text-red-500 font-normal">not set up</span>}
                    </p>
                    <p className="text-xs text-gray-500">Up to {planLimit.toLocaleString('en')} a day, with your design</p>
                  </div>
                </label>
                <label className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors ${provider === 'sendchamp' ? 'border-brand-500 bg-brand-50' : 'border-gray-100 hover:border-gray-200'}`}>
                  <input type="radio" name="provider" value="sendchamp" checked={provider === 'sendchamp'} onChange={() => setProvider('sendchamp')} className="mt-0.5 text-brand-600" />
                  <div>
                    <p className="text-sm font-medium text-gray-900 flex items-center gap-2">
                      SendChamp
                      {sendchampConfigured === true && <span className="text-xs text-green-600 font-normal">✓ configured</span>}
                      {sendchampConfigured === false && <span className="text-xs text-red-500 font-normal">not set up</span>}
                    </p>
                    <p className="text-xs text-gray-500">Paid · bulk-friendly · Nigerian routing</p>
                  </div>
                </label>
                <label className={`flex items-start gap-3 p-3 rounded-xl border-2 transition-colors ${!mailbox ? 'border-gray-100' : provider === 'microsoft' ? 'cursor-pointer border-brand-500 bg-brand-50' : 'cursor-pointer border-gray-100 hover:border-gray-200'}`}>
                  <input type="radio" name="provider" value="microsoft" checked={provider === 'microsoft'} disabled={!mailbox} onChange={() => { setProvider('microsoft'); setAudience('none') }} className="mt-0.5 text-brand-600" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">
                      My Microsoft mailbox {!mailbox && <span className="text-xs text-ink-500 font-normal">not set up yet</span>}
                    </p>
                    <p className="text-xs text-gray-500 break-words">{mailbox ?? 'Your own address'}. Up to 9,500 a day</p>
                  </div>
                </label>
              </div>
            </div>

            {/* Audience */}
            <div className="bg-white rounded-2xl border border-surface-200 p-5">
              <label className="block text-sm font-semibold text-gray-700 mb-3">Audience group</label>
              <div className="space-y-2">
                {AUDIENCE_OPTIONS.map(opt => (
                  <label key={opt.value} className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors ${audience === opt.value ? 'border-brand-500 bg-brand-50' : 'border-gray-100 hover:border-gray-200'}`}>
                    <input type="radio" name="audience" value={opt.value} checked={audience === opt.value} onChange={() => setAudience(opt.value)} className="mt-0.5 text-brand-600" />
                    <div>
                      <p className="text-sm font-medium text-gray-900">{opt.label}</p>
                      <p className="text-xs text-gray-500">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>

              {audience === 'event' && (
                <div className="mt-3 pt-3 border-t border-gray-100">
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Choose event</label>
                  <select
                    value={eventId}
                    onChange={e => setEventId(e.target.value)}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <option value=""> -  Select an event  - </option>
                    {events.map(e => (
                      <option key={e.id} value={e.id}>
                        {e.title} · {new Date(e.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} ({e.count} registered)
                      </option>
                    ))}
                  </select>
                  {eventId && (
                    <p className="text-xs text-brand-700 font-medium mt-1.5">
                      {events.find(e => e.id === eventId)?.count ?? 0} recipients from this event
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Send settings */}
            <div className="bg-white rounded-2xl border border-surface-200 p-5">
              <label className="block text-sm font-semibold text-gray-700 mb-3">Send settings</label>
              {provider === 'microsoft' ? (
                <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-900">Sends about 28 emails a minute, so 1,000 people take around 35 minutes. You can close this page. Groups get an unsubscribe link; up to 20 typed-in people do not. Too many bounces or spam reports can make Microsoft block your mailbox.</p>
              ) : provider === 'sendchamp' ? (
                <div className="flex items-start gap-2 p-3 bg-brand-50 rounded-xl border border-brand-100">
                  <CheckCircle className="h-4 w-4 text-brand-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-brand-700 font-medium">SendChamp sends all emails at once  -  no daily limit applies.</p>
                </div>
              ) : (
                <>
                  <label className="flex items-center gap-2 mb-4 cursor-pointer">
                    <input type="checkbox" checked={sendAll} onChange={e => setSendAll(e.target.checked)} className="w-4 h-4 rounded text-brand-600" />
                    <span className="text-sm text-gray-700">Send all at once</span>
                  </label>
                  {!sendAll && (
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1.5">Daily limit <span className="text-gray-400">(up to {planLimit.toLocaleString('en')})</span></label>
                      <input type="number" min={1} max={planLimit} value={dailyLimit} onChange={e => setDailyLimit(Math.min(planLimit, Math.max(1, Number(e.target.value))))}
                        className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      <p className="text-xs text-gray-400 mt-1.5">The rest continue every morning.</p>
                    </div>
                  )}
                  {sendAll && <p className="text-xs text-brand-600 bg-brand-50 rounded-lg p-3">Your plan sends up to {planLimit.toLocaleString('en')} a day. Anyone left over gets it the next morning.</p>}
                </>
              )}
            </div>

            {/* Save template */}
            <div className="bg-white rounded-2xl border border-surface-200 p-4">
              {!showSaveTemplate
                ? <button onClick={() => setShowSaveTemplate(true)} className="w-full flex items-center justify-center gap-2 py-2.5 border border-dashed border-gray-200 text-gray-500 rounded-xl text-sm hover:border-brand-300 hover:text-brand-700 transition-colors">
                    <Save className="h-4 w-4" /> Save as Template
                  </button>
                : <div className="space-y-2">
                    <input value={newTemplateName} onChange={e => setNewTemplateName(e.target.value)} placeholder="Template name…"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                    <div className="flex gap-2">
                      <button onClick={handleSaveTemplate} disabled={savingTemplate}
                        className="flex-1 py-2 bg-brand-600 text-white rounded-lg text-xs font-semibold hover:bg-brand-700 disabled:opacity-50">
                        {savingTemplate ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => { setShowSaveTemplate(false); setNewTemplateName('') }} className="px-3 py-2 border border-gray-200 text-gray-600 rounded-lg text-xs hover:bg-gray-50">
                        Cancel
                      </button>
                    </div>
                  </div>
              }
            </div>

          </div>
        </div>
        </>
      )}

      {tab === 'drafts' && cards(drafts, <Empty title="No drafts" text="Emails you save before sending are kept here." action={<button onClick={() => setTab('compose')} className={btnMain}>Write an email</button>} />)}

      {tab === 'outbox' && (
        <>
          {outbox.length > 0 && <p className="mb-4 text-[15px] text-ink-600">These emails are still going out.</p>}
          {cards(outbox, <Empty title="Nothing is waiting to send" text="Large emails that go out over several days show here." action={<button onClick={() => setTab('history')} className={btnLight}>See sent emails</button>} />)}
        </>
      )}

      {tab === 'history' && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Chips value={historyFilter} onChange={setHistoryFilter} options={[{ id: 'ALL', label: 'All' }, { id: 'COMPLETED', label: 'Sent' }, { id: 'FAILED', label: 'Failed' }, { id: 'CANCELLED', label: 'Stopped' }]} />
            <SearchBox value={historySearch} onChange={setHistorySearch} label="Search by subject" />
          </div>
          {cards(shownHistory, history.length > 0
            ? <Empty title="No emails match" text="Try another word or choose All." />
            : <Empty title="No emails sent yet" text="Everything you send is kept here." action={<button onClick={() => setTab('compose')} className={btnMain}>Write an email</button>} />)}
        </>
      )}

      {/* ── Templates ── */}
      {tab === 'templates' && (
        <div className="space-y-8">
          {/* Built-in starter templates */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Starter Templates</h2>
                <p className="text-xs text-gray-400 mt-0.5">Pre-designed layouts  -  click to load into Compose</p>
              </div>
              <button onClick={() => setTab('compose')} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 transition-colors">
                <Mail className="h-4 w-4" /> New Email
              </button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {BASE_TEMPLATES.map(t => (
                <div key={t.name}
                  onClick={() => applyTemplate(t.subject, t.html)}
                  className="border border-gray-100 rounded-2xl overflow-hidden hover:border-brand-400 hover:shadow-md transition-all cursor-pointer group">
                  <div className="p-3 bg-gray-50 group-hover:bg-brand-50 transition-colors">
                    <TemplateThumbnail type={t.preview} />
                  </div>
                  <div className="p-4">
                    <p className="font-semibold text-gray-900 text-sm">{t.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{t.desc}</p>
                    <div className="mt-3 w-full py-2 bg-brand-600 group-hover:bg-brand-700 text-white rounded-lg text-xs font-semibold text-center transition-colors">
                      Use this template
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Saved templates */}
          <div>
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-4">
              Saved Templates <span className="text-gray-400 font-normal normal-case ml-1">({templates.length})</span>
            </h2>
            {templates.length === 0
              ? <div className="text-center py-12 bg-white rounded-2xl border border-gray-100">
                  <BookOpen className="h-8 w-8 mx-auto text-gray-200 mb-3" />
                  <p className="text-gray-500 font-medium text-sm">No saved templates yet</p>
                  <p className="text-xs text-gray-400 mt-1">Compose an email and click "Save as Template".</p>
                </div>
              : <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {templates.map(t => (
                    <div key={t.id} className="bg-white rounded-2xl border border-surface-200 p-5 flex flex-col gap-3">
                      <div>
                        <p className="font-semibold text-gray-900 truncate">{t.name}</p>
                        <p className="text-xs text-gray-400 mt-0.5 truncate">{t.subject || 'No subject'}</p>
                        <p className="text-xs text-gray-300 mt-1">{new Date(t.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                      </div>
                      <div className="flex gap-2 mt-auto">
                        <button onClick={() => applyTemplate(t.subject, t.htmlBody)}
                          className="flex-1 py-2 bg-brand-600 text-white rounded-lg text-xs font-semibold hover:bg-brand-700 transition-colors">
                          Use Template
                        </button>
                        <button onClick={() => setEditingTemplate(t)} title="Edit template"
                          className="p-2 text-gray-400 hover:text-brand-700 hover:bg-brand-50 rounded-lg transition-colors">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => handleDeleteTemplate(t.id)} title="Delete template"
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
            }
          </div>
        </div>
      )}

      {tab === 'log' && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Chips value={logStatus} onChange={setLogStatus} options={[{ id: 'ALL', label: 'All' }, { id: 'SENT', label: 'Sent' }, { id: 'FAILED', label: 'Failed' }]} />
            <SearchBox value={log.q} onChange={log.setQ} label="Search by email address" />
          </div>
          {log.error ? <Empty title="Could not load the delivery log" text="Refresh the page to try again." />
            : !log.data ? <Spinner />
            : log.data.rows.length === 0 ? <Empty title="Nothing here" text="Each address you send to is listed here with its result." />
            : <>
                <p className="mb-2 text-sm text-ink-500">{log.data.total.toLocaleString('en')} results</p>
                <ul className="divide-y divide-surface-100 rounded-2xl border border-surface-200">
                  {log.data.rows.map(l => (
                    <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 sm:px-5">
                      <span className="min-w-0">
                        <span className="block break-all font-medium text-ink-900">{l.to}</span>
                        <span className="block text-sm text-ink-500">{campaigns.find(c => c.id === l.campaignId)?.subject ?? 'Deleted email'}</span>
                        {l.error && <span className="block text-sm text-red-700">{l.error === '[object Object]' ? 'The reason was not recorded' : l.error}</span>}
                      </span>
                      <span className="text-sm text-ink-500">
                        <span className={`font-bold ${l.status === 'SENT' ? 'text-emerald-700' : 'text-red-700'}`}>{l.status === 'SENT' ? 'Sent' : 'Failed'}</span>, {new Date(l.sentAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
                <Pager page={log.page} pages={log.data.pages} setPage={log.setPage} />
              </>}
        </>
      )}

      {tab === 'unsubscribed' && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] text-ink-600">These people asked for no more emails. They are skipped every time.</p>
            <SearchBox value={unsubscribed.q} onChange={unsubscribed.setQ} label="Search by email address" />
          </div>
          {unsubscribed.error ? <Empty title="Could not load the list" text="Refresh the page to try again." />
            : !unsubscribed.data ? <Spinner />
            : unsubscribed.data.rows.length === 0 ? <Empty title={unsubscribed.q ? 'No one matches' : 'No one has unsubscribed'} text="Anyone who uses the unsubscribe link is listed here." />
            : <>
                <ul className="divide-y divide-surface-100 rounded-2xl border border-surface-200">
                  {unsubscribed.data.rows.map(u => (
                    <li key={u.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 sm:px-5">
                      <span className="break-all font-medium text-ink-900">{u.email}</span>
                      <span className="text-sm text-ink-500">{shortDate(u.createdAt)}</span>
                    </li>
                  ))}
                </ul>
                <Pager page={unsubscribed.page} pages={unsubscribed.data.pages} setPage={unsubscribed.setPage} />
              </>}
        </>
      )}

      {showGallery && (
        <TemplateGallery
          onSelect={applyTemplate}
          onClose={() => setShowGallery(false)}
        />
      )}

      {editingTemplate && (
        <TemplateEditModal
          template={editingTemplate}
          saving={savingTemplate}
          onSave={handleUpdateTemplate}
          onClose={() => setEditingTemplate(null)}
        />
      )}

      {viewingCampaign && (
        <CampaignPreviewModal
          campaign={viewingCampaign}
          onClose={() => setViewingCampaign(null)}
          onEditResend={() => fillCompose(viewingCampaign)}
        />
      )}
    </div>
  )
}
