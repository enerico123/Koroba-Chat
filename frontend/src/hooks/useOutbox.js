import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mediaLabel } from '../lib/preview'

const newClientId = () =>
  (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '')

const storageKey = (userId) => `koroba.outbox.${userId}`
const load = (userId) => {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey(userId)) || '[]')
    // Au démarrage tout repart : on réessaie dès que la connexion est là
    return Array.isArray(items) ? items.map(i => ({ ...i, status: 'sending', error: null, permanent: false })) : []
  } catch { return [] }
}

// File d'envoi des messages : un message part tout de suite à l'écran ("envoi…"), puis est confirmé par le serveur.
// Si la connexion est mauvaise ou coupée, il attend et repart tout seul à la reconnexion — sans doublon, car chaque
// message porte un clientId que le serveur reconnaît. Conservée dans le localStorage : survit à un rechargement.
//
// Un item : { clientId, conversationId, content, attachment: {id, width, height}|null, gif: {id, url, width, height}|null, voice: {id, duration, peaks}|null, replyTo: {id, username, content}|null, createdAt, status, error, permanent }
//   status : 'sending' (en cours ou en attente de connexion) | 'failed' (échec : bouton Réessayer)
export const useOutbox = (socket, connected, userId, onDelivered) => {
  const [items, setItems] = useState(() => load(userId))
  const itemsRef = useRef(items)
  const inflight = useRef(new Set())
  const flushing = useRef(false)
  const socketRef = useRef(socket)
  const deliveredRef = useRef(onDelivered)
  itemsRef.current = items
  socketRef.current = socket
  deliveredRef.current = onDelivered

  useEffect(() => {
    try { localStorage.setItem(storageKey(userId), JSON.stringify(items)) } catch { /* stockage plein : tant pis */ }
  }, [items, userId])

  const update = useCallback((clientId, changes) =>
    setItems(prev => prev.map(i => (i.clientId === clientId ? { ...i, ...changes } : i))), [])
  const remove = useCallback((clientId) => setItems(prev => prev.filter(i => i.clientId !== clientId)), [])

  // Tente l'envoi d'un message ; ne fait rien si la connexion est absente (il partira à la reconnexion)
  const attempt = useCallback((item) => new Promise((resolve) => {
    const s = socketRef.current
    if (!s?.connected || inflight.current.has(item.clientId)) return resolve()
    inflight.current.add(item.clientId)
    update(item.clientId, { status: 'sending', error: null })
    s.timeout(10000).emit('send_message', {
      conversationId: item.conversationId, content: item.content, replyTo: item.replyTo?.id, clientId: item.clientId,
      attachmentId: item.attachment?.id ?? item.voice?.id, gif: item.gif || undefined
    }, (err, reply) => {
      inflight.current.delete(item.clientId)
      if (err) {
        // Pas de réponse : le serveur a peut-être reçu le message. Réessayer est sans risque (même clientId).
        update(item.clientId, { status: 'failed', error: 'Connexion lente : non confirmé' })
      } else if (reply?.ok) {
        remove(item.clientId)
        if (reply.message) deliveredRef.current?.(reply.message)
      } else {
        update(item.clientId, { status: 'failed', error: reply?.error || "Le message n'a pas pu être envoyé", permanent: !/ralentis/i.test(reply?.error || '') })
      }
      resolve()
    })
  }), [update, remove])

  // Envoie tout ce qui attend, dans l'ordre, un par un
  const flush = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    const attempted = new Set()
    try {
      // On reprend la liste à chaque tour : un message ajouté pendant l'envoi du précédent part aussi
      for (;;) {
        const next = itemsRef.current
          .filter(i => !i.permanent && !attempted.has(i.clientId))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
        if (!next || !socketRef.current?.connected) break
        attempted.add(next.clientId)
        await attempt(next)
      }
    } finally {
      flushing.current = false
    }
  }, [attempt])

  // À la (re)connexion : on renvoie ce qui n'est pas parti
  useEffect(() => { if (connected) flush() }, [connected, flush])

  const enqueue = useCallback(({ conversationId, content, replyTo = null, attachment = null, gif = null, voice = null }) => {
    const item = {
      clientId: newClientId(), conversationId, content,
      attachment: attachment ? { id: attachment.id, width: attachment.width, height: attachment.height } : null, // photo déjà envoyée au serveur
      gif, voice, // vocal : déjà envoyé au serveur aussi
      replyTo: replyTo ? { id: replyTo.id, username: replyTo.username, content: replyTo.content || mediaLabel(replyTo) } : null,
      createdAt: new Date().toISOString(), status: 'sending', error: null, permanent: false
    }
    itemsRef.current = [...itemsRef.current, item]
    setItems(itemsRef.current)
    flush()
    return item.clientId
  }, [flush])

  const retry = useCallback((clientId) => {
    update(clientId, { status: 'sending', error: null, permanent: false })
    itemsRef.current = itemsRef.current.map(i => (i.clientId === clientId ? { ...i, status: 'sending', permanent: false } : i))
    flush()
  }, [update, flush])

  return useMemo(() => ({ outbox: items, enqueue, retry, discard: remove }), [items, enqueue, retry, remove])
}
