const express = require('express');
const axios = require('axios');
const cors = require('cors');
const { GoogleGenerativeAI } = require("@google/generative-ai");
require('dotenv').config();

const app = express();
app.use(express.json());
app.use(cors());

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Funzione per ottenere l'access token di Spotify
async function getSpotifyToken() {
    const params = new URLSearchParams();
    params.append('grant_type', 'client_credentials');
    const auth = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
    
    const res = await axios.post('https://accounts.spotify.com/api/token', params, {
        headers: { 'Authorization': `Basic ${auth}` }
    });
    return res.data.access_token;
}

// Endpoint per generare la playlist tramite AI (es. Gemini)
app.post('/api/generate', async (req, res) => {
    const { prompt } = req.body;
    
    try {
        // 1. Chiedi a Gemini suggerimenti per le canzoni
        const model = genAI.getGenerativeModel({ model: "gemini-pro"});
        const aiPrompt = `Suggerisci 5 canzoni famose per questo mood: "${prompt}". 
        Rispondi ESCLUSIVAMENTE con un array JSON di oggetti con proprietà "title" e "artist". 
        Esempio: [{"title": "Song Name", "artist": "Artist Name"}]`;
        
        const result = await model.generateContent(aiPrompt);
        const response = await result.response;
        const cleanJson = response.text().replace(/```json|```/g, "");
        const suggestedTracks = JSON.parse(cleanJson);

        // 2. Cerca i dettagli su Spotify
        const token = await getSpotifyToken();
        const finalTracks = [];

        for (const track of suggestedTracks) {
            const searchRes = await axios.get(`https://api.spotify.com/v1/search`, {
                params: { q: `track:${track.title} artist:${track.artist}`, type: 'track', limit: 1 },
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const item = searchRes.data.tracks.items[0];
            if (item) {
                // Opzionale: Ottieni BPM (Audio Features)
                const featuresRes = await axios.get(`https://api.spotify.com/v1/audio-features/${item.id}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                const durationSec = Math.floor(item.duration_ms / 1000);
                const mins = Math.floor(durationSec / 60);
                const secs = String(durationSec % 60).padStart(2, '0');

                finalTracks.push({
                    n: item.name,
                    a: item.artists[0].name,
                    bpm: Math.round(featuresRes.data.tempo),
                    dur: `${mins}:${secs}`,
                    mood: prompt.split(' ')[0]
                });
            }
        }

        const playlist = {
            label: prompt.charAt(0).toUpperCase() + prompt.slice(1),
            color: "#2563EB",
            tracks: finalTracks
        };
        
        res.json(playlist);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Impossibile generare la playlist al momento." });
    }
});

// Endpoint per creare effettivamente la playlist
app.post('/api/create-playlist', async (req, res) => {
    const { name, tracks } = req.body;
    const userToken = req.headers.authorization; // Token inviato dal frontend

    try {
        // 1. Ottieni ID utente
        const userRes = await axios.get('https://api.spotify.com/v1/me', {
            headers: { 'Authorization': userToken }
        });
        const userId = userRes.data.id;

        // 2. Crea la playlist vuota
        const playlistRes = await axios.post(`https://api.spotify.com/v1/users/${userId}/playlists`, {
            name: name + " — VibePlaylist",
            description: "Creata con IA su vibeplaylist.app",
            public: true
        }, { headers: { 'Authorization': userToken } });

        const playlistId = playlistRes.data.id;

        // 3. Cerca gli URI dei brani e aggiungili
        const trackUris = [];
        for (const query of tracks) {
            const search = await axios.get(`https://api.spotify.com/v1/search`, {
                params: { q: query, type: 'track', limit: 1 },
                headers: { 'Authorization': userToken }
            });
            if (search.data.tracks.items.length > 0) {
                trackUris.push(search.data.tracks.items[0].uri);
            }
        }

        if (trackUris.length > 0) {
            await axios.post(`https://api.spotify.com/v1/playlists/${playlistId}/tracks`, {
                uris: trackUris
            }, { headers: { 'Authorization': userToken } });
        }

        res.json({ success: true, url: playlistRes.data.external_urls.spotify });
    } catch (error) {
        console.error(error.response?.data || error);
        res.status(500).json({ error: "Errore durante la creazione della playlist" });
    }
});

app.listen(3000, () => console.log('Server pronto su http://localhost:3000'));