const express = require('express')
const router = express.Router()
const { apiKey } = require('../services/gifs')

// GET /gifs/config — clé Giphy pour chercher des GIFs depuis l'appli (null : fonction désactivée, le bouton n'apparaît pas)
router.get('/config', (req, res) => res.json({ apiKey: apiKey() }))

module.exports = router
