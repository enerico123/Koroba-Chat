import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, CornerUpLeft, Pencil, Image, ImagePlay, Mic, Plus, Smile, X } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { photoToUpload } from '../lib/image'
import { mediaLabel } from '../lib/preview'
import { voicePlayer } from '../lib/voicePlayer'
import { canRecordVoice, recordVoice } from '../lib/voiceRecorder'
import EmojiPicker from './EmojiPicker'
import GifPicker from './GifPicker'
import MessageMenu from './MessageMenu'
import Popover from './Popover'
import VoiceBar from './VoiceBar'
import { useIsTouch } from '../hooks/useMediaQuery'
import './Composer.css'

const MAX_LENGTH = 2000

// Zone de saisie : Entrée envoie, Maj+Entrée fait un retour à la ligne.
// Peut aussi répondre à un message (replyTo) ou en modifier un (editing).
export default function Composer({ conversationId, onSend, onTyping, replyTo, editing, onCancelContext, onSaveEdit, onEditLast }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const [showEmoji, setShowEmoji] = useState(false)
  const { api, gifKey } = useApp()
  const [showAdd, setShowAdd] = useState(false) // menu du « + » : photo ou GIF
  const [showGifs, setShowGifs] = useState(false)
  const addBtn = useRef(null)
  const [recording, setRecording] = useState(null) // enregistrement vocal en cours (voir lib/voiceRecorder)
  // Photo en préparation : { status: 'preparing' | 'uploading' | 'ready' | 'error', blob, width, height, previewUrl, id, error }
  const [photo, setPhoto] = useState(null)
  const photoInput = useRef(null)
  const field = useRef(null)
  const photoReady = photo?.status === 'ready'
  const touch = useIsTouch()
  const ref = useRef(null)
  const lastTypingSent = useRef(0)

  // Signale "j'écris" au plus toutes les 2,5 s ; "j'ai arrêté" dès que le champ se vide, à l'envoi ou en quittant
  const signalTyping = (isTyping) => {
    if (!onTyping) return
    const now = Date.now()
    if (isTyping && now - lastTypingSent.current < 2500) return
    lastTypingSent.current = isTyping ? now : 0
    onTyping(isTyping)
  }
  useEffect(() => () => { if (lastTypingSent.current) onTyping?.(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const resize = () => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }

  // Passer en mode modification : le champ reprend le texte du message ; répondre : on place le curseur
  useEffect(() => {
    if (editing) setText(editing.content || '')
    if (editing || replyTo) {
      setError(null)
      requestAnimationFrame(() => { resize(); ref.current?.focus() })
    }
  }, [editing?.id, replyTo?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // La photo part sur le serveur dès qu'elle est choisie : « Envoyer » n'a plus qu'à rattacher le message
  const upload = async (item) => {
    setPhoto({ ...item, status: 'uploading', error: null })
    try {
      const att = await api.post(`/attachments?conversationId=${conversationId}&w=${item.width}&h=${item.height}`, item.blob, { raw: 'image/jpeg' })
      setPhoto((p) => (p?.blob === item.blob ? { ...p, status: 'ready', id: att.id } : p))
    } catch (err) {
      setPhoto((p) => (p?.blob === item.blob ? { ...p, status: 'error', error: err.message } : p))
    }
  }

  const clearPhoto = () => {
    setPhoto((p) => { if (p?.previewUrl) URL.revokeObjectURL(p.previewUrl); return null })
  }
  useEffect(() => () => { if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const choosePhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    clearPhoto()
    setPhoto({ status: 'preparing' })
    try {
      const { blob, width, height } = await photoToUpload(file)
      upload({ blob, width, height, previewUrl: URL.createObjectURL(blob) })
    } catch (err) {
      setPhoto(null)
      setError(err.message)
    }
  }

  const send = async () => {
    const content = text.trim()
    if (photo && !photoReady && !editing) return // photo en cours de préparation ou d'envoi
    if (!content && !(photoReady && !editing)) return
    setError(null)

    if (editing) {
      if (content === editing.content) return onCancelContext()
      const result = await onSaveEdit(content)
      if (!result.ok) return setError(result.error)
      setText('')
      requestAnimationFrame(resize)
      return
    }

    const attachment = photoReady ? { id: photo.id, width: photo.width, height: photo.height } : null
    setText('')
    if (attachment) clearPhoto()
    signalTyping(false)
    requestAnimationFrame(resize)
    const result = await onSend(content, { attachment })
    if (!result.ok) {
      setError(result.error)
      setText(content) // on rend le texte pour ne rien perdre
    }
  }

  // Un GIF part tout seul, dès qu'on le touche ; le texte en cours d'écriture reste dans le champ
  const sendGif = async (gif) => {
    setShowGifs(false)
    setError(null)
    const result = await onSend('', { gif })
    if (!result.ok) setError(result.error)
  }

  // Vocal : recordVoice() doit être appelé directement dans le clic
  const startVoice = () => {
    setError(null)
    setShowEmoji(false)
    voicePlayer.pause()
    setRecording(recordVoice())
  }
  const endVoice = (message) => {
    setRecording(null)
    if (message) setError(message)
    requestAnimationFrame(resize)
  }

  // Insère l'emoji à la position du curseur
  const insertEmoji = (emoji) => {
    const el = ref.current
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, MAX_LENGTH)
    setText(next)
    setShowEmoji(false)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + emoji.length, start + emoji.length)
      resize()
    })
  }

  const cancelContext = () => {
    if (editing) setText('')
    onCancelContext()
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) { // sur téléphone, Entrée = retour à la ligne (le bouton envoie)
      e.preventDefault()
      send()
    } else if (e.key === 'Escape' && (editing || replyTo)) {
      cancelContext()
    } else if (e.key === 'ArrowUp' && !text && !editing) {
      e.preventDefault()
      onEditLast?.() // ↑ dans un champ vide : modifier mon dernier message
    }
  }

  const canSend = editing ? !!text.trim() : (!!text.trim() || photoReady) && (!photo || photoReady)

  return (
    <div className="composer-wrap">
      {(editing || replyTo) && (
        <div className="composer-context glass">
          {editing ? <Pencil size={16} /> : <CornerUpLeft size={16} />}
          <div className="composer-context-text">
            <strong>{editing ? 'Modifier le message' : `Réponse à ${replyTo.username}`}</strong>
            <span>{editing ? editing.content : replyTo.content || mediaLabel(replyTo)}</span>
          </div>
          <button className="icon-btn" onClick={cancelContext} aria-label="Annuler"><X size={17} /></button>
        </div>
      )}
      {error && <p className="error-text composer-error glass" role="alert">{error}</p>}
      {photo && (
        <div className="composer-photo glass">
          <div className="composer-photo-thumb">
            {photo.previewUrl ? <img src={photo.previewUrl} alt="Photo à envoyer" /> : null}
            {(photo.status === 'preparing' || photo.status === 'uploading') && <span className="composer-photo-spin" aria-hidden="true" />}
          </div>
          <span className={`composer-photo-status ${photo.status === 'error' ? 'error-text' : 'muted'}`}>
            {photo.status === 'preparing' && 'Préparation…'}
            {photo.status === 'uploading' && 'Envoi de la photo…'}
            {photo.status === 'ready' && 'Photo prête — ajoute un texte si tu veux'}
            {photo.status === 'error' && (photo.error || "La photo n'est pas partie")}
          </span>
          {photo.status === 'error' && <button className="btn btn-ghost" onClick={() => upload(photo)}>Réessayer</button>}
          <button className="icon-btn" onClick={clearPhoto} aria-label="Retirer la photo"><X size={17} /></button>
        </div>
      )}
      {recording && (
        <VoiceBar session={recording} conversationId={conversationId} onDone={endVoice} onSend={(voice) => onSend('', { voice })} />
      )}
      {/* Seulement masqué pendant un vocal : le brouillon reste en place */}
      <div className="composer" hidden={!!recording}>
        <input ref={photoInput} type="file" accept="image/*" hidden onChange={choosePhoto} />
        <button className={`icon-btn composer-add glass ${showAdd ? 'open' : ''}`} ref={addBtn} type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => (gifKey ? setShowAdd(o => !o) : photoInput.current.click())}
                aria-label={gifKey ? 'Ajouter une photo ou un GIF' : 'Envoyer une photo'} title={gifKey ? 'Photo ou GIF' : 'Envoyer une photo'}
                aria-haspopup={gifKey ? 'menu' : undefined} aria-expanded={gifKey ? showAdd : undefined}
                disabled={!!editing || photo?.status === 'preparing' || photo?.status === 'uploading'}>
          <Plus size={24} />
        </button>
        {showAdd && (
          <MessageMenu anchor={addBtn} side="top" onClose={() => setShowAdd(false)} items={[
            { label: 'Photo', icon: <Image size={19} />, onClick: () => photoInput.current.click() },
            { label: 'GIF', icon: <ImagePlay size={19} />, onClick: () => setShowGifs(true) }
          ]} />
        )}
        {showGifs && <GifPicker apiKey={gifKey} onPick={sendGif} onClose={() => setShowGifs(false)} />}
        <div className="composer-field glass" ref={field}>
        <textarea ref={ref} rows={1} value={text} maxLength={MAX_LENGTH}
                  placeholder={editing ? 'Modifier le message…' : 'Écrire un message…'}
                  onChange={(e) => { setText(e.target.value); resize(); if (!editing) signalTyping(e.target.value.trim().length > 0) }}
                  onBlur={() => signalTyping(false)} onKeyDown={onKeyDown} />
          <button className="icon-btn composer-emoji" onMouseDown={(e) => e.preventDefault()} onClick={() => setShowEmoji(o => !o)} aria-label="Emojis" title="Emojis" type="button">
            <Smile size={22} />
          </button>
          {showEmoji && (
            <Popover anchor={field} side="top" align="right" className="emoji-pop" label="Emojis" onClose={() => setShowEmoji(false)}>
              <EmojiPicker onPick={insertEmoji} />
            </Popover>
          )}
          {canRecordVoice() && !editing && (
            <button className="icon-btn composer-mic" type="button" onClick={startVoice} disabled={!!photo} aria-label="Enregistrer un message vocal" title="Message vocal">
              <Mic size={21} />
            </button>
          )}
          {/* preventDefault : le champ garde le focus, le clavier du téléphone reste ouvert */}
          <button className={`send-btn ${canSend ? 'on' : ''}`} type="button" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                  onClick={send} disabled={!canSend} aria-label={editing ? 'Enregistrer' : 'Envoyer'}>
            {editing ? <Check size={19} strokeWidth={2.6} /> : <ArrowUp size={20} strokeWidth={2.6} />}
          </button>
        </div>
      </div>
    </div>
  )
}
