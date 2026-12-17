import { useState, useEffect } from 'react';
import { LogOut, User } from 'lucide-react'
import './Sidebar.css'

const Sidebar = ({fetchAvecAuth, socket, onSelectConversation, username, onDeconnexion}) => {

    const [conversations, setConversations] = useState([])
    const [newNameConv,setNewNameConv] = useState('')
    const [erreur, setErreur] = useState(null)

    const chargerConversations = async () => {
        const response = await fetchAvecAuth('/api/conversations')
        if (!response) return
        const data = await response.json()
        if (Array.isArray(data)) {
            setConversations(data)
        }
    }

    useEffect(() => {
        chargerConversations()
    }, [])

    // Temps réel : on a été ajouté à une conversation
    useEffect(() => {
        if (!socket) return

        socket.on('added_to_conversation', chargerConversations)
        // Après une coupure réseau, on a pu rater des événements : on recharge
        socket.on('connect', chargerConversations)

        return () => {
            socket.off('added_to_conversation', chargerConversations)
            socket.off('connect', chargerConversations)
        }
    }, [socket])

    const creerGroupe = async () => {
        if (!newNameConv.trim()) return
        setErreur(null)

        const response = await fetchAvecAuth('/api/conversations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
            name: newNameConv,
            is_group: true,
            members: []
            })
        })
        if (!response) return

        const data = await response.json()
        if (!response.ok) {
            setErreur(data.error || 'Impossible de créer le groupe')
            return
        }

        setConversations(prev => [...prev, data])  // ajoute à la liste
        setNewNameConv('')
    }

    return (
        <>  
            <div className='info-compte'>
                <span className="sidebar-username"><User size={16} /> {username}</span> {/* image user par la suite */} 
                 <button onClick={onDeconnexion}><LogOut size={16} /></button> {/* image deconnecter par la suite  */}
            </div>
            <div className='creation-groups'>
                <input 
                placeholder='Nom du groupe'
                value={newNameConv}
                onChange={(e) => setNewNameConv(e.target.value)}
                type="text"/>

                <button onClick={creerGroupe}>Créer</button>
            </div>
            {erreur && <p className='sidebar-erreur'>{erreur}</p>}
            <div className='liste-groups'>
            {conversations.map((conv) => (
                <div className='message' key={conv.id} onClick={() => onSelectConversation(conv)}>
                    {conv.name}
                </div>
            ))}
            </div>
            
        </>
    );
}

export default Sidebar
