const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// Exact coordinates for Building 30 (Geonhak Memorial Hall / 건학기념관)
const BUILDING_30_COORDS = {
    id: 30,
    lat: 35.1397716,
    lng: 129.0984966,
    name: 'Building 30 · Geonhak Memorial Hall (건학기념관)'
};

const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0284c7"/><circle cx="32" cy="24" r="11" fill="#fff"/><path d="M10 60c2-13 12-19 22-19s20 6 22 19z" fill="#fff"/></svg>'
);

let user = null;
let campusMap = null;
let buildingsList = [];
let buildingMarkers = {};
let selectedPlace = { ...BUILDING_30_COORDS };
let userLocationMarker = null;
let gpsWatchId = null;
let plan = [];

const CATALOG = [
    { id: 'db', n: 'Database Management Systems', tag: 'IT', cr: 3, day: 'Tue', time: '09:00–12:00', room: 'Bldg 7, Room 302' },
    { id: 'se', n: 'Software Engineering', tag: 'IT', cr: 3, day: 'Tue', time: '13:00–16:00', room: 'Bldg 7, Room 304' },
    { id: 'ai', n: 'Artificial Intelligence & ML', tag: 'IT', cr: 3, day: 'Fri', time: '09:00–12:00', room: 'Bldg 7, AI Center' },
    { id: 'web', n: 'Web & Mobile Development', tag: 'IT', cr: 3, day: 'Fri', time: '13:00–16:00', room: 'Bldg 12, Media Lab 1' },
    { id: 'sec', n: 'Computer Security', tag: 'IT', cr: 3, day: 'Fri', time: '16:15–19:00', room: 'Bldg 7, Room 405' },
    { id: 'kor', n: 'Practical Korean Communication', tag: 'Korean', cr: 3, day: 'Wed', time: '13:00–16:00', room: 'Bldg 2, Room 108' }
];

const MAJORS = [
    { name: 'Global IT Engineering', ko: '글로벌IT공학전공', desc: 'Software engineering, databases, AI, cloud systems, and cybersecurity (100% English track).' },
    { name: 'Global Mechanical Design Engineering', ko: '글로벌기계설계공학전공', desc: '3D CAD/CAE, thermodynamics, robotics, and smart manufacturing.' },
    { name: 'Global Business Administration', ko: '글로벌경영학과', desc: 'International marketing, corporate finance, and global trade.' },
    { name: 'Global Hospitality Management', ko: '글로벌호텔관광경영학과', desc: 'Hotel operations, tourism strategy, and MICE events.' },
    { name: 'Global Korean Studies', ko: '글로벌한국학전공', desc: 'Korean language, culture, media, and society.' }
];

function escapeHtml(v) {
    return String(v || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg) {
    let box = $('#toasts');
    if (!box) {
        box = Object.assign(document.createElement('div'), { id: 'toasts' });
        document.body.append(box);
    }
    const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg });
    box.append(el);
    setTimeout(() => el.remove(), 3200);
}

async function api(url, opts = {}) {
    const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        credentials: 'same-origin',
        ...opts
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
}

window.addEventListener('DOMContentLoaded', async () => {
    if (localStorage.getItem('cf-dark') === '1') applyDark(true);
    renderMajors();
    renderHello();
    await loadBuildingsFromSql();
    await restoreSqlSession();
});

/* ============ SQL EMAIL/PASSWORD AUTHENTICATION ============ */
async function restoreSqlSession() {
    try {
        const data = await api('/api/auth/me');
        user = data.user;
        onUserAuthenticated();
    } catch (_) {
        user = null;
        renderAccount();
    }
}

function onUserAuthenticated() {
    renderAccount();
    renderHello();
    const rolePill = $('#dashboard-role');
    if (rolePill) rolePill.textContent = user ? (user.role === 'professor' ? '👩‍🏫 Professor workspace' : '🎓 Student workspace') : 'Guest access · Sign in for coursework';
    const professorTools = $('#professor-assignment-tools');
    if (professorTools) professorTools.classList.toggle('hidden', !user || user.role !== 'professor');
    if (user) {
        loadAssignments();
        loadTimetableFromSql();
        loadLostFound();
        loadCampusNotifications();
    } else {
        plan = [];
        renderTT();
    }
}

function switchAuthPanel(mode) {
    $('#signin-form').classList.toggle('hidden', mode !== 'signin');
    $('#signup-form').classList.toggle('hidden', mode !== 'signup');
}
function openAuth(mode = 'signin') {
    switchAuthPanel(mode);
    $('#auth-modal').classList.remove('hidden');
}
function closeAuth() { $('#auth-modal').classList.add('hidden'); }
function toggleMenu(e) { e.stopPropagation(); $('#acct-menu').classList.toggle('hidden'); }
function closeMenu() { $('#acct-menu').classList.add('hidden'); }
document.addEventListener('click', e => { if (!e.target.closest('#account')) closeMenu(); });

async function handleSqlLogin() {
    const email = $('#portal-email').value.trim();
    const password = $('#portal-pass').value;
    if (!email || !password) return alert('Enter your email and password.');
    try {
        const data = await api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
        user = data.user;
        closeAuth();
        onUserAuthenticated();
        toast('Signed in to SQL account.');
    } catch (err) {
        alert(err.message);
    }
}

async function handleSqlRegister() {
    const firstName = $('#reg-firstname').value.trim();
    const lastName = $('#reg-lastname').value.trim();
    const email = $('#reg-email').value.trim();
    const phone = $('#reg-phone').value.trim();
    const password = $('#reg-pass').value;
    const role = $('#reg-role').value;
    if (!firstName || !lastName || !email || !password) {
        return alert('Please enter first name, last name, email, and password.');
    }
    try {
        const data = await api('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({ firstName, lastName, email, phone, password, role })
        });
        user = data.user;
        closeAuth();
        onUserAuthenticated();
        toast('SQL account created and signed in!');
    } catch (err) {
        alert(err.message);
    }
}

async function signOut() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    user = null;
    closeMenu();
    onUserAuthenticated();
    toast('Signed out.');
}

function renderAccount() {
    const on = !!user;
    $('#btn-signin').classList.toggle('hidden', on);
    $('#acct-wrap').classList.toggle('hidden', !on);
    if (on) {
        const pic = user.avatar_url || DEFAULT_AVATAR;
        $('#user-avatar').src = pic;
        $('#menu-avatar').src = pic;
        $('#menu-name').textContent = user.name;
        $('#menu-email').textContent = user.email;
        $('#menu-badge').textContent = `${user.role} · ${user.major || 'Global College'}`;
    }
}

function renderHello() {
    const h = new Date().getHours();
    const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    $('#hello').textContent = user ? `${greet},` : 'Welcome to';
    $('#profile-name').textContent = user ? user.name : 'Kyungsung University';
    $('#today-line').textContent = new Date().toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric'
    });
}

function openProfileModal() {
    if (!user) return openAuth();
    $('#edit-name').value = user.name || '';
    $('#edit-phone').value = user.phone || '';
    $('#edit-major').value = user.major || 'Global IT Engineering';
    $('#profile-modal').classList.remove('hidden');
}
function closeProfileModal() { $('#profile-modal').classList.add('hidden'); }

async function saveProfileDetails() {
    try {
        const data = await api('/api/profile', {
            method: 'PUT',
            body: JSON.stringify({
                name: $('#edit-name').value.trim(),
                phone: $('#edit-phone').value.trim(),
                major: $('#edit-major').value
            })
        });
        user = data.user;
        renderAccount();
        renderHello();
        closeProfileModal();
        toast('Profile saved to SQL database.');
    } catch (err) {
        alert(err.message);
    }
}

/* ============ BUILDINGS FROM SQL + DIRECT KAKAO MAP LAUNCH ============ */
async function loadBuildingsFromSql() {
    try {
        const data = await api('/api/buildings');
        buildingsList = data.buildings || [];
        if ($('#bl')) {
            $('#bl').innerHTML = buildingsList
                .map(b => `<option value="${b.id}. ${escapeHtml(b.name)}">`)
                .join('');
        }
        if ($('#bq')) {
            $('#bq').addEventListener('keydown', e => e.key === 'Enter' && goBuilding());
            $('#bq').addEventListener('change', () => {
                if ($('#bq').value.trim()) goBuilding();
            });
        }
    } catch (err) {
        console.error('Failed to load buildings from SQL:', err);
    }
}

/**
 * Opens Kakao Map directly at the given coordinates.
 * - Mobile devices: attempts kakaomap://look?p=LAT,LNG with fallback to https://map.kakao.com/link/map/NAME,LAT,LNG
 * - Desktop browsers: opens https://map.kakao.com/link/map/NAME,LAT,LNG in a new tab
 */
function getKakaoMapUrl(lat, lng, label = 'Building 30 · Geonhak Memorial Hall') {
    const cleanLat = Number(lat).toFixed(7);
    const cleanLng = Number(lng).toFixed(7);
    const safeLabel = encodeURIComponent(String(label || 'Campus Location').replace(/,/g, ' '));
    return `https://map.kakao.com/link/map/${safeLabel},${cleanLat},${cleanLng}`;
}

function getKakaoAddressSearchUrl(bldg) {
    const num = bldg.id ? `Building ${bldg.id}` : '';
    const addr = bldg.address || `부산광역시 남구 수영로 309 경성대학교 ${num}`;
    return `https://map.kakao.com/?q=${encodeURIComponent(addr)}`;
}

function renderBuildingInfoCard(bldg) {
    const card = $('#building-info-card');
    if (!card) return;
    const info = bldg || selectedPlace || BUILDING_30_COORDS;
    const lat = Number(info.lat).toFixed(7);
    const lng = Number(info.lng).toFixed(7);
    const bldgNum = info.id ? `Building #${info.id}` : 'Pin';
    const address = info.address || `부산광역시 남구 수영로 309 (대연동, 경성대학교) 제${info.id || ''}호관`;
    const mapUrl = getKakaoMapUrl(lat, lng, `${bldgNum} · ${info.name}`);
    const kakaoAddrUrl = getKakaoAddressSearchUrl({ ...info, address });
    const koTitle = info.name_ko ? ` · ${escapeHtml(info.name_ko)}` : '';
    const desc = info.description
        ? escapeHtml(info.description)
        : `Campus coordinates at ${lat}° N, ${lng}° E.`;
    const facilities = info.facilities
        ? `<div class="bldg-meta"><b>Facilities:</b> ${escapeHtml(info.facilities)}</div>`
        : '';

    card.innerHTML = `
        <div class="bldg-info-top">
            <div>
                <span class="time-pill">${escapeHtml(bldgNum)} (${escapeHtml(info.building_code || '')})</span>
                <h3 style="margin:8px 0 4px">${escapeHtml(bldgNum)} — ${escapeHtml(info.name)}${koTitle}</h3>
                <p class="muted small" style="margin:0 0 8px">${desc}</p>
                <div class="bldg-meta"><b>Address:</b> ${escapeHtml(address)}</div>
                <div class="bldg-meta"><b>Location (GPS):</b> ${lat}° N, ${lng}° E</div>
                ${facilities}
                <div class="bldg-meta">
                    <b>Kakao Map Location Link:</b>
                    <a class="bldg-link" href="${mapUrl}" target="_blank" rel="noopener">${mapUrl}</a>
                </div>
                <div class="bldg-meta">
                    <b>Kakao Map Address Search:</b>
                    <a class="bldg-link" href="${kakaoAddrUrl}" target="_blank" rel="noopener">${kakaoAddrUrl}</a>
                </div>
            </div>
            <div class="bldg-actions">
                <a class="btn-kakao bldg-kakao-btn" href="${mapUrl}" target="_blank" rel="noopener">🟡 Kakao Map Location</a>
                <button class="chip" type="button" onclick="copyLocationLink('${mapUrl}')">📋 Copy Link</button>
            </div>
        </div>
    `;
}

function copyLocationLink(url) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => toast('Location link copied!')).catch(() => toast(url));
    } else {
        toast(url);
    }
}

function openKakaoMap(lat, lng, label = 'Building 30 · Geonhak Memorial Hall') {
    const cleanLat = Number(lat).toFixed(7);
    const cleanLng = Number(lng).toFixed(7);
    const webUrl = getKakaoMapUrl(cleanLat, cleanLng, label);
    const appSchemeUrl = `kakaomap://look?p=${cleanLat},${cleanLng}`;

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
        const started = Date.now();
        window.location.href = appSchemeUrl;
        setTimeout(() => {
            if (Date.now() - started < 1800) {
                window.open(webUrl, '_blank', 'noopener');
            }
        }, 900);
    } else {
        window.open(webUrl, '_blank', 'noopener');
    }
    toast(`Opening Kakao Map (${cleanLat}, ${cleanLng})...`);
}

function openSelectedInKakao() {
    const target = selectedPlace || BUILDING_30_COORDS;
    openKakaoMap(target.lat, target.lng, target.name);
}

function init2DMap() {
    const mapEl = document.getElementById('map');
    if (!mapEl || !window.L) return;
    if (campusMap) {
        setTimeout(() => campusMap.invalidateSize(), 100);
        return;
    }

    // Center map directly on Building 30 (35.1397716, 129.0984966)
    campusMap = L.map(mapEl, {
        zoomControl: true,
        scrollWheelZoom: true,
        minZoom: 16,
        maxZoom: 19
    }).setView([BUILDING_30_COORDS.lat, BUILDING_30_COORDS.lng], 18);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 20,
        attribution: '&copy; OpenStreetMap'
    }).addTo(campusMap);

    // Plot all SQL buildings with distinct highlight for Building 30
    buildingsList.forEach(b => {
        const isBldg30 = Number(b.id) === 30;
        const marker = isBldg30
            ? L.circleMarker([b.lat, b.lng], {
                radius: 12,
                color: '#ffffff',
                weight: 3,
                fillColor: '#eab308',
                fillOpacity: 1
            }).addTo(campusMap)
            : L.marker([b.lat, b.lng]).addTo(campusMap);

        marker.bindPopup(`
            <div class="cf-map-popup">
                <b>${escapeHtml(b.name)}</b>
                <small>${b.lat.toFixed(7)}, ${b.lng.toFixed(7)}</small>
                <button type="button" onclick="openKakaoMap(${b.lat}, ${b.lng}, '${escapeHtml(b.name).replace(/'/g, "\'")}')">
                    🟡 Open in Kakao Map
                </button>
            </div>
        `);

        // Clicking a marker selects it AND opens Kakao Map directly
        marker.on('click', () => {
            selectedPlace = { ...b };
            renderBuildingInfoCard(b);
            openKakaoMap(b.lat, b.lng, b.name);
        });

        buildingMarkers[b.id] = marker;
    });

    // Clicking anywhere on the map directly opens Kakao Map at the clicked coordinates
    campusMap.on('click', (e) => {
        const { lat, lng } = e.latlng;
        selectedPlace = {
            lat,
            lng,
            name: `Kyungsung Campus Pin (${lat.toFixed(6)}, ${lng.toFixed(6)})`,
            description: 'Custom pinned location on Kyungsung University campus.'
        };
        renderBuildingInfoCard(selectedPlace);
        openKakaoMap(lat, lng, 'Kyungsung University Campus Location');
    });

    const initialBldg = buildingsList.find(b => Number(b.id) === 30) || BUILDING_30_COORDS;
    renderBuildingInfoCard(initialBldg);
    if (buildingMarkers[30]) {
        buildingMarkers[30].openPopup();
    }
    $('#gps-status').textContent = `Centered on Building 30 (${BUILDING_30_COORDS.lat}, ${BUILDING_30_COORDS.lng}). Click anywhere on the map to open Kakao Map.`;
}

function goBuilding(id, autoOpenKakao = true) {
    let targetId = id;
    if (!targetId) {
        const q = ($('#bq')?.value || '').trim().toLowerCase();
        const found = buildingsList.find(b =>
            String(b.id) === q ||
            q.startsWith(b.id + '.') ||
            (b.building_code && b.building_code.toLowerCase().includes(q)) ||
            b.name.toLowerCase().includes(q) ||
            (b.name_ko && b.name_ko.toLowerCase().includes(q))
        );
        targetId = found ? found.id : null;
    }
    const bldg = buildingsList.find(b => Number(b.id) === Number(targetId)) || BUILDING_30_COORDS;
    selectedPlace = { ...bldg };
    renderBuildingInfoCard(bldg);

    if (autoOpenKakao) {
        openKakaoMap(bldg.lat, bldg.lng, bldg.name);
    }

    switchTab('map');
    setTimeout(() => {
        init2DMap();
        if ($('#bq')) $('#bq').value = `${bldg.id}. ${bldg.name}`;
        if (campusMap) {
            campusMap.setView([bldg.lat, bldg.lng], 18);
            if (buildingMarkers[bldg.id]) buildingMarkers[bldg.id].openPopup();
        }
        $('#gps-status').textContent = `Selected: ${bldg.name} (${bldg.lat}, ${bldg.lng}) — Opened in Kakao Map.`;
    }, 150);
}

function turnOnGps() {
    if (!navigator.geolocation) return alert('Geolocation is not supported by this browser.');
    init2DMap();
    if (gpsWatchId !== null) return;
    $('#gps-status').textContent = 'Locating your GPS position...';
    gpsWatchId = navigator.geolocation.watchPosition(
        pos => {
            const { latitude: lat, longitude: lng, accuracy } = pos.coords;
            if (userLocationMarker) userLocationMarker.setLatLng([lat, lng]);
            else {
                userLocationMarker = L.circleMarker([lat, lng], {
                    radius: 8,
                    color: '#fff',
                    weight: 2,
                    fillColor: '#2563eb',
                    fillOpacity: 1
                }).addTo(campusMap).bindPopup('Your GPS Location');
            }
            $('#gps-status').textContent = `GPS active (±${Math.round(accuracy)} m). Click map to open Kakao Map.`;
        },
        err => {
            $('#gps-status').textContent = 'GPS error: ' + err.message;
        },
        { enableHighAccuracy: true }
    );
}

/* ============ SQL TIMETABLE ============ */
async function loadTimetableFromSql() {
    if (!user) return;
    try {
        const data = await api('/api/timetable');
        plan = data.plan || [];
        renderTT();
    } catch (err) {
        console.error(err);
    }
}

function renderTT() {
    const root = $('#tt-root');
    if (!root) return;
    if (!user) {
        root.innerHTML = `<div class="animated-card">
            <h3>Sign in to save your timetable</h3>
            <p class="muted">Your enrolled courses are saved automatically to your account.</p>
            <button class="btn-primary" type="button" style="max-width:240px" onclick="openAuth()">Sign in</button>
        </div>`;
        return;
    }

    const totalCredits = plan.length * 3;
    root.innerHTML = `
        <div class="tt-top">
            <div class="credit-card"><b>${totalCredits}</b> / 18 credits enrolled</div>
            <button class="chip" type="button" onclick="clearSqlPlan()">Clear all</button>
        </div>
        <div class="tt-layout">
            <div>
                <h3>Available Courses</h3>
                ${CATALOG.map(c => {
                    const added = plan.some(p => p.id === c.id);
                    return `<div class="course ${added ? 'added' : ''}">
                        <div class="row"><h4>${c.n}</h4><span class="time-pill">${c.cr} Cr</span></div>
                        <small>${c.day} · ${c.time} · ${c.room}</small>
                        <div style="margin-top:10px">
                            ${added
                                ? `<button class="btn-primary alt" type="button" onclick="removeSqlCourse('${c.id}')">Remove</button>`
                                : `<button class="btn-primary" type="button" onclick="addSqlCourse('${c.id}')">+ Add to Timetable</button>`}
                        </div>
                    </div>`;
                }).join('')}
            </div>
            <div>
                <h3>Enrolled Courses</h3>
                ${plan.length
                    ? plan.map(p => {
                        const c = CATALOG.find(x => x.id === p.id);
                        if (!c) return '';
                        return `<div class="picked">
                            <div><b>${c.n}</b><br><small>${c.day} ${c.time} · ${c.room}</small></div>
                            <button type="button" onclick="removeSqlCourse('${c.id}')">Remove</button>
                        </div>`;
                    }).join('')
                    : '<p class="muted">No courses saved yet.</p>'}
            </div>
        </div>
    `;
}

async function addSqlCourse(id) {
    try {
        const data = await api('/api/timetable', {
            method: 'POST',
            body: JSON.stringify({ course_id: id, section_index: 0 })
        });
        plan = data.plan;
        renderTT();
        toast('Course added to timetable.');
    } catch (err) {
        alert(err.message);
    }
}

async function removeSqlCourse(id) {
    try {
        const data = await api(`/api/timetable/${encodeURIComponent(id)}`, { method: 'DELETE' });
        plan = data.plan;
        renderTT();
    } catch (err) {
        alert(err.message);
    }
}

async function clearSqlPlan() {
    try {
        const data = await api('/api/timetable', { method: 'DELETE' });
        plan = data.plan;
        renderTT();
    } catch (err) {
        alert(err.message);
    }
}

/* ============ SQL LOST & FOUND & REMINDERS ============ */
async function submitLostFound() {
    if (!user) return openAuth();
    try {
        const data = await api('/api/lost-found', {
            method: 'POST',
            body: JSON.stringify({
                kind: $('#lf-kind').value,
                item: $('#lf-item').value,
                location: $('#lf-location').value,
                contact: $('#lf-contact').value,
                description: $('#lf-description').value
            })
        });
        $('#lf-item').value = $('#lf-location').value = $('#lf-contact').value = $('#lf-description').value = '';
        renderLostFoundList(data.items);
        toast('Saved to SQL database.');
    } catch (err) {
        alert(err.message);
    }
}

async function loadLostFound() {
    try {
        const data = await api('/api/lost-found');
        renderLostFoundList(data.items || []);
    } catch (_) {}
}

function renderLostFoundList(items) {
    const root = $('#lf-list');
    if (!root) return;
    root.innerHTML = items.length
        ? items.map(x => `<article class="result-card">
            <div class="row"><b>${x.kind === 'lost' ? '🔴 Lost' : '🟢 Found'} · ${escapeHtml(x.item)}</b><small>${escapeHtml(x.created_at)}</small></div>
            <p>${escapeHtml(x.description)}</p>
            <small>📍 ${escapeHtml(x.location)} · Posted by ${escapeHtml(x.owner_name)}</small>
        </article>`).join('')
        : '<p class="muted">No reports in SQL database yet.</p>';
}

async function saveCampusNotification() {
    if (!user) return openAuth();
    try {
        const data = await api('/api/notifications', {
            method: 'POST',
            body: JSON.stringify({
                title: $('#notice-title').value,
                due_date: $('#notice-date').value,
                body: $('#notice-body').value
            })
        });
        $('#notice-title').value = $('#notice-date').value = $('#notice-body').value = '';
        renderNotifications(data.notifications);
        toast('Reminder saved to SQL.');
    } catch (err) {
        alert(err.message);
    }
}

async function loadCampusNotifications() {
    if (!user) return;
    try {
        const data = await api('/api/notifications');
        renderNotifications(data.notifications || []);
    } catch (_) {}
}

function renderNotifications(rows) {
    const root = $('#notice-list');
    if (!root) return;
    root.innerHTML = rows.length
        ? rows.map(n => `<article class="result-card">
            <b>🔔 ${escapeHtml(n.title)}</b>
            <p>${escapeHtml(n.body)}</p>
            <small>${escapeHtml(n.due_date || 'No due date')}</small>
        </article>`).join('')
        : '<p class="muted">No reminders saved yet.</p>';
}

function renderMajors() {
    const root = $('#majors-container');
    if (!root) return;
    root.innerHTML = MAJORS.map(m => `<div class="animated-card">
        <span class="time-pill">130 CREDITS</span>
        <h3 style="margin:10px 0 4px">${m.name} (${m.ko})</h3>
        <p class="muted">${m.desc}</p>
    </div>`).join('');
}


/* ============ ASSIGNMENTS / COURSEWORK ============ */
let assignmentCache = [];

async function loadAssignments() {
    if (!user) return;
    try {
        const data = await api('/api/assignments');
        assignmentCache = data.assignments || [];
        renderAssignments();
    } catch (err) {
        toast(err.message);
    }
}

function renderAssignments() {
    const root = $('#assignment-list');
    const preview = $('#dashboard-assignment-preview');
    const rows = assignmentCache;
    const isProfessor = user?.role === 'professor';
    const dueSoon = rows.filter(a => new Date(a.due_at) >= new Date() && new Date(a.due_at) - Date.now() < 7 * 86400000).length;
    $('#stat-assignment') && ($('#stat-assignment').textContent = String(rows.length));
    $('#stat-due') && ($('#stat-due').textContent = String(dueSoon));
    const cards = rows.length ? rows.map(a => {
        const due = new Date(a.due_at);
        const dueLabel = Number.isNaN(due.getTime()) ? a.due_at : due.toLocaleString();
        const status = isProfessor ? `${a.submission_count || 0} submissions` : (a.submission_id ? 'Submitted' : 'Not submitted');
        return `<article class="assignment-card">
            <div class="assignment-card-top"><span class="time-pill">${escapeHtml(a.course)}</span><span class="submission-status ${a.submission_id ? 'submitted' : ''}">${escapeHtml(status)}</span></div>
            <h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.description)}</p>
            <div class="assignment-meta"><span>👩‍🏫 ${escapeHtml(a.professor_name || user.name)}</span><span>⏰ Due ${escapeHtml(dueLabel)}</span></div>
            ${isProfessor
                ? `<button class="text-action" onclick="viewSubmissions(${Number(a.id)})">View student submissions →</button>`
                : `<div class="submission-area">${a.submission_id ? `<small>Uploaded: ${escapeHtml(a.submitted_file || 'File')} · ${a.grade ? `Grade: ${escapeHtml(a.grade)}` : 'Awaiting grade'}</small>${a.feedback ? `<p class="feedback-note">Professor feedback: ${escapeHtml(a.feedback)}</p>` : ''}` : `<label class="upload-label" for="upload-${Number(a.id)}">Choose file (PDF, DOCX, PPTX, ZIP · max 6 MB)</label><input class="file-input" id="upload-${Number(a.id)}" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.txt,.jpg,.jpeg,.png"><button class="btn-primary submit-assignment" onclick="submitAssignment(${Number(a.id)})">Upload assignment</button>`}</div>`}
        </article>`;
    }).join('') : '<div class="empty-state">No assignments have been published yet.</div>';
    if (root) root.innerHTML = cards;
    if (preview) preview.innerHTML = rows.length ? rows.slice(0, 2).map(a => `<div class="preview-row"><span>📝</span><div><b>${escapeHtml(a.title)}</b><small>${escapeHtml(a.course)} · Due ${escapeHtml(new Date(a.due_at).toLocaleDateString())}</small></div><em>${isProfessor ? `${a.submission_count || 0} sent` : (a.submission_id ? 'Submitted' : 'To do')}</em></div>`).join('') : '<div class="empty-state">No assignments yet. New coursework will appear here.</div>';
}

async function createAssignment() {
    const payload = {
        title: $('#assignment-title').value.trim(),
        course: $('#assignment-course').value.trim(),
        class_group: $('#assignment-class').value.trim(),
        description: $('#assignment-description').value.trim(),
        due_at: $('#assignment-due').value
    };
    try {
        await api('/api/assignments', { method: 'POST', body: JSON.stringify(payload) });
        ['assignment-title','assignment-course','assignment-class','assignment-description','assignment-due'].forEach(id => { const el = $('#'+id); if (el) el.value = ''; });
        toast('Assignment published.');
        await loadAssignments();
    } catch (err) { toast(err.message); }
}

async function submitAssignment(id) {
    const input = $(`#upload-${id}`);
    const file = input?.files?.[0];
    if (!file) return toast('Choose a file first.');
    if (file.size > 6 * 1024 * 1024) return toast('File must be under 6 MB.');
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            await api(`/api/assignments/${id}/submissions`, {
                method: 'POST',
                body: JSON.stringify({ file_name: file.name, mime_type: file.type || 'application/octet-stream', file_data: reader.result })
            });
            toast('Assignment uploaded successfully.');
            await loadAssignments();
        } catch (err) { toast(err.message); }
    };
    reader.onerror = () => toast('Could not read this file.');
    reader.readAsDataURL(file);
}

async function viewSubmissions(assignmentId) {
    try {
        const data = await api(`/api/assignments/${assignmentId}/submissions`);
        const rows = data.submissions || [];
        const content = rows.length ? rows.map(s => `<article class="submission-row">
            <div><b>${escapeHtml(s.student_name)}</b><small>${escapeHtml(s.student_email)} · ${escapeHtml(s.file_name)} · ${escapeHtml(new Date(s.submitted_at).toLocaleString())}</small></div>
            <a class="text-action" href="${s.file_data}" download="${escapeHtml(s.file_name)}">Download</a>
            <input id="grade-${s.id}" placeholder="Grade (e.g. A / 90)" value="${escapeHtml(s.grade)}">
            <textarea id="feedback-${s.id}" placeholder="Feedback">${escapeHtml(s.feedback)}</textarea>
            <button class="btn-primary" onclick="saveFeedback(${s.id})">Save feedback</button>
        </article>`).join('') : '<div class="empty-state">No students have submitted this assignment yet.</div>';
        $('#sheet-body').innerHTML = `<h2>Student submissions</h2>${content}`;
        $('#sheet-ov').classList.remove('hidden');
    } catch (err) { toast(err.message); }
}

async function saveFeedback(id) {
    try {
        await api(`/api/submissions/${id}/feedback`, {
            method: 'PUT',
            body: JSON.stringify({ grade: $(`#grade-${id}`).value, feedback: $(`#feedback-${id}`).value })
        });
        toast('Feedback saved.');
    } catch (err) { toast(err.message); }
}


/* ============ NAVIGATION & THEME ============ */
function switchTab(name) {
    $$('.tab-pane').forEach(el => el.classList.add('hidden'));
    const target = $('#tab-' + name);
    if (target) target.classList.remove('hidden');
    $$('.dock button[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    $$('.sidebar-link[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    if (name === 'map') setTimeout(init2DMap, 120);
    if (name === 'assignments') loadAssignments();
    if (name === 'schedule') renderTT();
    if (name === 'lost-found') loadLostFound();
    if (name === 'notifications') loadCampusNotifications();
}

function applyDark(on) {
    document.body.classList.toggle('dark-mode', on);
    $('#theme-icon').textContent = on ? '☀️' : '🌙';
}
function toggleTheme() {
    const on = !document.body.classList.contains('dark-mode');
    applyDark(on);
    localStorage.setItem('cf-dark', on ? '1' : '0');
}
