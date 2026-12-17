import { useEffect, useState, useRef } from "react"
import Message from "./Message"
import './Chat.css'

const Chat = ({fetchAvecAuth, socket, userId, conversationId, nomConversation}) => {

  const [messages, setMessages] = useState([])
  const [contenu, setContenu] = useState('')
  const [showModal, setShowModal] = useState(false)
  const messagesEndRef = useRef(null)
  const [searchUsername, setSearchUsername] = useState('')
  const [userTrouve, setUserTrouve] = useState(null)
  const [rechercheFaite, setRechercheFaite] = useState(false)
  const [erreurModal, setErreurModal] = useState(null)
  const [erreurEnvoi, setErreurEnvoi] = useState(null)

  // charge les messages quand convId change
  useEffect(() => {
    setMessages([])
    setErreurEnvoi(null)
    if (!conversationId) return

    let annule = false  // évite d'afficher les messages d'une ancienne conversation si on a changé entre-temps
    const chargerMessages = async () => {
      const response = await fetchAvecAuth(`/api/messages/${conversationId}`)
      if (!response || !response.ok || annule) return
      const data = await response.json()
      if (Array.isArray(data) && !annule) setMessages(data)
    }
    chargerMessages()

    return () => { annule = true }
  }, [conversationId])

  // écoute les messages en temps réel (le serveur nous fait rejoindre nos conversations tout seul)
  useEffect(() => {
    if (!socket) return

    const surNouveauMessage = (message) => {
      // on ignore les messages des autres conversations
      if (Number(message.conversationId) !== Number(conversationId)) return
      setMessages(prev => prev.some(m => m.id === message.id) ? prev : [...prev, message])
    }

    socket.on('new_message', surNouveauMessage)
    return () => socket.off('new_message', surNouveauMessage)
  }, [socket, conversationId])

  // fonction pour chercher un user grace a route/user.js
  const chercherUser = async () => {
    if (!searchUsername.trim()) return
    setErreurModal(null)

    const response = await fetchAvecAuth(`/api/users?search=${encodeURIComponent(searchUsername.trim())}`)
    if (!response) return
    const data = await response.json()
    setUserTrouve(response.ok && data && data.id ? data : null)
    setRechercheFaite(true)
  }

  const fermerModal = () => {
    setShowModal(false)
    setSearchUsername('')
    setUserTrouve(null)
    setRechercheFaite(false)
    setErreurModal(null)
  }

  //fct pour ajouter un user au groupe
  const ajouterMembre = async () => {
    if (!userTrouve) return

    const response = await fetchAvecAuth(`/api/conversations/${conversationId}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: userTrouve.id })
    })
    if (!response) return

    if (!response.ok) {
      const data = await response.json()
      setErreurModal(data.error || "Impossible d'ajouter ce membre")  // ex : "Déjà membre du groupe"
      return
    }
    fermerModal()
  }

  // fonction pour ENVOYER son message
  const envoyerMessage = () => {
    if (!contenu.trim() || !socket) return

    socket.emit('send_message', { conversationId, content: contenu }, (reponse) => {
      if (!reponse?.ok) setErreurEnvoi(reponse?.error || "Le message n'a pas pu être envoyé")
    })

    setErreurEnvoi(null)
    setContenu('')  // vider l'input après envoi
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

    if(!conversationId){
      return (
        <>
          <div className="sleep">Sleep...</div>
        </>
      )
    }


    return (
      <>
         {/* TOPBAR : avec nom du groupe + bouton ajouter user au groupe   */}
        <div className="chat-header">
          <h2>{nomConversation}</h2>
          <button onClick={() => setShowModal(true)}>+ Ajouter</button>
        </div>


        {/* FENETRE POUR AJOUTER USER  */}
        {showModal && (
          <div className="modal-overlay" onClick={fermerModal}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h3>Ajouter un membre</h3>

              <input 
                type="text" 
                placeholder="Nom d'utilisateur exact..."
                value={searchUsername}
                onChange={(e) => { setSearchUsername(e.target.value); setRechercheFaite(false); setUserTrouve(null); setErreurModal(null) }}
                onKeyDown={(e) => { if (e.key === "Enter") chercherUser() }}
              />
              
              <button onClick={chercherUser}>Rechercher</button>
              
              <hr></hr>

              {userTrouve && (
                <div>
                  <span>{userTrouve.username}</span>
                  <button className='ajouter-btn' onClick={ajouterMembre}>Ajouter</button>
                </div>
              )}
              {rechercheFaite && !userTrouve && (
                <p>Utilisateur introuvable</p>
              )}
              {erreurModal && <p className='chat-erreur'>{erreurModal}</p>}
              
              <button onClick={fermerModal}>Annuler</button>
            </div>
          </div>

          )}

        {/* liste des messages  */}

        <div className="liste-messages">
        {messages.map((mess) => (
          <Message key={mess.id} message={mess} userId={userId} />
        ))}
        <div ref={messagesEndRef} /> 
        </div>

        {/* input pour ecrire un message  */}
        {erreurEnvoi && <p className='chat-erreur chat-erreur-envoi'>{erreurEnvoi}</p>}
        <div className="input-message">
        <input 
          type="text" 
          value={contenu}
          maxLength={2000}
          onChange={(e) => setContenu(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") envoyerMessage()
          }}
          placeholder="Écrire un message..."/>
        <button onClick={envoyerMessage}>Envoyer</button>
        </div>
        </>
    )
  }

export default Chat
