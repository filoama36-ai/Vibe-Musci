import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

// Spotify Config
const SPOTIFY_CLIENT_ID = "d1361298dd0d4271b128d1bba87d06fb"; 
const REDIRECT_URI = window.location.origin;
const SCOPES = "playlist-modify-public playlist-modify-private playlist-read-private";

let currentPlaylistData = null;
let spotifyAccessToken = localStorage.getItem('spotify_token');

// --- Gestione UI Stato ---
function updateUIStatus(name) {
    const loginBtn = document.getElementById('login-btn');
    const profile = document.getElementById('user-profile');
    const userName = document.getElementById('user-name');
    
    if (!loginBtn || !profile || !userName) return;

    if (name) {
        loginBtn.style.display = 'none';
        profile.style.display = 'flex';
        userName.textContent = name;
    } else {
        loginBtn.style.display = 'inline-block';
        profile.style.display = 'none';
    }
}

async function fetchSpotifyUser() {
    try {
        const res = await fetch('https://api.spotify.com/v1/me', {
            headers: { 'Authorization': `Bearer ${spotifyAccessToken}` }
        });
        if (res.ok) {
            const data = await res.json();
            updateUIStatus(data.display_name);
        } else {
            window.spotifyLogout();
        }
    } catch (e) {
        console.error("Spotify User Fetch Error:", e);
    }
}

function checkSpotifyStatus() {
    if (spotifyAccessToken) {
        const betaContent = document.getElementById('beta-content');
        if(betaContent) betaContent.style.display = 'none';
        const organizerUi = document.getElementById('organizer-ui');
        if(organizerUi) organizerUi.style.display = 'block';
    }
}

// --- Funzioni Globali caricate subito per l'HTML ---

window.connectSpotify = () => {
    const url = `https://accounts.spotify.com/authorize?client_id=${SPOTIFY_CLIENT_ID}&response_type=token&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=${encodeURIComponent(SCOPES)}`;
    window.location.href = url;
};

window.spotifyLogout = () => {
    localStorage.removeItem('spotify_token');
    spotifyAccessToken = null;
    updateUIStatus(null);
    const betaContent = document.getElementById('beta-content');
    if(betaContent) betaContent.style.display = 'block';
    const organizerUi = document.getElementById('organizer-ui');
    if(organizerUi) organizerUi.style.display = 'none';
};

window.pickMood = (el, key) => {
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('vibeInput').value = el.textContent.trim();
    window.generate();
};

window.generate = async () => {
    const prompt = document.getElementById('vibeInput').value.trim();
    if (!prompt) return;
    if (!spotifyAccessToken) return alert("Collega il tuo account Spotify per generare la tua playlist!");

    const btn = document.getElementById('genBtn');
    btn.classList.add('loading');
    btn.innerHTML = '<div class="spinner"></div> Generando...';

    try {
        const response = await fetch('/api/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt })
        });
        const data = await response.json();
        currentPlaylistData = data;
        document.getElementById('results').classList.add('visible');
        document.getElementById('exportSection').style.display = 'block';
        document.getElementById('results').scrollIntoView({ behavior: 'smooth' });
        renderPlaylist(data);
    } catch (e) {
        alert("Errore di connessione al server.");
    } finally {
        btn.classList.remove('loading');
        btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 15 15" fill="none"><path d="M2 7.5H13M8.5 3L13 7.5L8.5 12" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg> Crea playlist`;
    }
};

window.saveToSpotify = async () => {
    if (!spotifyAccessToken) return window.connectSpotify();
    if (!currentPlaylistData) return;

    const btn = document.querySelector('#exportSection button');
    btn.textContent = "Esportazione...";
    btn.disabled = true;

    try {
        const response = await fetch('/api/create-playlist', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${spotifyAccessToken}`
            },
            body: JSON.stringify({ 
                name: currentPlaylistData.label,
                tracks: currentPlaylistData.tracks.map(t => `${t.n} ${t.a}`)
            })
        });
        
        if (response.ok) {
            alert("Playlist creata con successo nel tuo profilo Spotify!");
        } else {
            throw new Error("Token scaduto");
        }
    } catch (e) {
        alert("La sessione Spotify è scaduta. Ricollega l'account.");
        window.connectSpotify();
    } finally {
        btn.textContent = "Esporta su Spotify";
        btn.disabled = false;
    }
};

window.runOrganizer = () => {
    alert("Funzionalità Beta: Analisi delle tue playlist in corso... Riceverai una notifica quando l'IA avrà finito di spostare i brani.");
};

// CONFIGURAZIONE FIREBASE (Sostituisci con i tuoi dati dalla console Firebase)
const firebaseConfig = {
    apiKey: "AIzaSy...", // IMPORTANTE: Inserisci qui la tua API Key reale da Firebase Settings
    authDomain: "engaged-arcanum-483318.firebaseapp.com",
    projectId: "engaged-arcanum-483318",
    storageBucket: "engaged-arcanum-483318.appspot.com",
    messagingSenderId: "IL_TUO_SENDER_ID", 
    appId: "IL_TUO_APP_ID",
    databaseURL: "https://engaged-arcanum-483318-n7-default-rtdb.europe-west1.firebasedatabase.app/"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
// Firebase Auth (silenzioso)
onAuthStateChanged(auth, (user) => {});

// --- Logica UI ---
function parseMins(d) { 
    if(!d.includes(':')) return 3;
    const [m, s] = d.split(':').map(Number); 
    return m + s / 60; 
}

function renderPlaylist(data) {
    const total = data.tracks.reduce((a, t) => a + parseMins(t.dur), 0);
    document.getElementById('resultTitle').textContent = data.label;
    document.getElementById('resultMeta').textContent = `${data.tracks.length} brani · ${Math.floor(total)} min`;

    const wv = document.getElementById('waveVis');
    wv.innerHTML = '';
    const heights = [6, 10, 18, 14, 24, 9, 20, 16, 28, 8, 22, 16, 30, 12, 20, 17, 26, 11, 21, 15, 27, 9, 17, 23, 13];
    heights.forEach(h => {
        const b = document.createElement('div');
        b.className = 'wave-bar';
        b.style.cssText = `height:${h}px;background:${data.color}`;
        wv.appendChild(b);
    });

    const list = document.getElementById('trackList');
    list.innerHTML = '';
    data.tracks.forEach((t, i) => {
        const card = document.createElement('div');
        card.className = 'track';
        card.style.animationDelay = `${i * 0.05}s`;
        const pillBg = data.color + '18';
        card.innerHTML = `
            <div class="track-num">${i + 1}</div>
            <div class="track-play"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 2L10 6L3 10V2Z" fill="${data.color}"/></svg></div>
            <div class="eq-thumb" style="background:${data.color}">
                <div class="eq-b" style="height:10px"></div><div class="eq-b" style="height:15px"></div><div class="eq-b" style="height:8px"></div>
            </div>
            <div class="track-info">
                <div class="track-name">${t.n}</div>
                <div class="track-artist">${t.a}</div>
            </div>
            <div class="track-right">
                <span class="bpm">${t.bpm} bpm</span>
                <span class="mood-tag" style="background:${pillBg};color:${data.color}">${t.mood}</span>
                <span class="track-dur">${t.dur}</span>
            </div>`;
        list.appendChild(card);
    });
}

// Cattura il token dopo il redirect
window.addEventListener('load', () => {
    const hash = window.location.hash.substring(1).split('&').reduce((initial, item) => {
        if (item) {
            const parts = item.split('=');
            initial[parts[0]] = decodeURIComponent(parts[1]);
        }
        return initial;
    }, {});

    if (hash.access_token) {
        spotifyAccessToken = hash.access_token;
        localStorage.setItem('spotify_token', hash.access_token);
        window.location.hash = "";
    }
    
    if (spotifyAccessToken) {
        fetchSpotifyUser();
        checkSpotifyStatus();
    }
});