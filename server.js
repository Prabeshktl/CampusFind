require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { OAuth2Client } = require('google-auth-library');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'campusfind-dev-secret-change-me';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

app.use(express.json({ limit: '12mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// --- SQLite Database Setup ---
const dbPath = path.join(__dirname, 'campusfind.db');
const db = new sqlite3.Database(dbPath);

function run(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) reject(err);
            else resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}
function get(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
}
function all(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
}

function issueSessionCookie(res, user) {
    const token = jwt.sign({ uid: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('cf_session', token, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000
    });
}

async function authMiddleware(req, res, next) {
    const token = req.cookies?.cf_session;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const user = await get(
            'SELECT id, name, email, phone, major, role, avatar_url FROM users WHERE id = ?',
            [decoded.uid]
        );
        if (!user) return res.status(401).json({ error: 'User not found' });
        req.user = user;
        next();
    } catch (_) {
        res.status(401).json({ error: 'Invalid or expired session' });
    }
}

async function initDatabase() {
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await new Promise((resolve, reject) => {
        db.exec(schema, (err) => (err ? reject(err) : resolve()));
    });

    const baseAddr = '부산광역시 남구 수영로 309 (대연동, 경성대학교)';
    const buildings = [
        [1, 'Bldg 01', 'Building No.1 · Hansung', '한성관 (1호관)', 'admin', 35.14045, 129.09720, 'Administrative & academic offices.', `${baseAddr} 제1호관 (한성관)`, 'Main administrative offices'],
        [2, 'Bldg 02', 'Building No.2 · Natural Sciences', '자연관 (2호관)', 'academic', 35.14115, 129.09745, 'Natural sciences classrooms and labs.', `${baseAddr} 제2호관 (자연관)`, 'Science laboratories'],
        [3, 'Bldg 03', 'Building No.3 · Arts & Concert Hall', '예술관 / 콘서트홀 (3호관)', 'arts', 35.14165, 129.09790, 'Arts studios and campus concert hall.', `${baseAddr} 제3호관 (예술관/콘서트홀)`, 'Concert Hall, studios'],
        [4, 'Bldg 04', 'Building No.4 · Commerce', '상경관 (4호관)', 'academic', 35.14090, 129.09680, 'College of Business & Economics.', `${baseAddr} 제4호관 (상경관)`, 'Business lecture rooms'],
        [5, 'Bldg 05', 'Building No.5 · Social Sciences', '사회관 (5호관)', 'academic', 35.14140, 129.09695, 'Social sciences classrooms.', `${baseAddr} 제5호관 (사회관)`, 'Seminar rooms'],
        [6, 'Bldg 06', 'Building No.6 · Humanities', '인문관 (6호관)', 'academic', 35.14195, 129.09740, 'Humanities & language studies.', `${baseAddr} 제6호관 (인문관)`, 'Language labs'],
        [7, 'Bldg 07', 'Building No.7 · Engineering I', '공대1호관 (7호관)', 'academic', 35.14225, 129.09810, 'Global IT Engineering & Computer Labs.', `${baseAddr} 제7호관 (공대1호관)`, 'AI Center, Room 302, Room 304'],
        [8, 'Bldg 08', 'Building No.8 · Engineering II', '공대2호관 (8호관)', 'academic', 35.14265, 129.09855, 'Mechanical Design & Robotics Labs.', `${baseAddr} 제8호관 (공대2호관)`, 'CAD/CAM & Mechatronics Labs'],
        [9, 'Bldg 09', 'Building No.9 · Pharmacy & Science', '약학관 (9호관)', 'academic', 35.14290, 129.09785, 'Pharmacy research and laboratories.', `${baseAddr} 제9호관 (약학관)`, 'Pharmacy research facilities'],
        [10, 'Bldg 10', 'Building No.10 · Industry-University Cooperation', '산학협력관 (10호관)', 'admin', 35.14180, 129.09910, 'Industry-university research hubs.', `${baseAddr} 제10호관 (산학협력관)`, 'Startup incubation'],
        [11, 'Bldg 11', 'Building No.11 · Nightingale', '나이팅게일관 (11호관)', 'academic', 35.14130, 129.09945, 'Nursing & Data Labs.', `${baseAddr} 제11호관 (나이팅게일관)`, 'Data Lab 2'],
        [12, 'Bldg 12', 'Building No.12 · Multimedia', '멀티미디어관 (12호관)', 'academic', 35.14085, 129.09920, 'Digital media production & labs.', `${baseAddr} 제12호관 (멀티미디어관)`, 'Media Lab 1'],
        [16, 'Bldg 16', 'Building No.16 · Student Union I', '제1학생회관 (16호관)', 'living', 35.14035, 129.09835, 'Student cafeteria, clubs, and lounges.', `${baseAddr} 제16호관 (제1학생회관)`, 'Cafeteria, student clubs'],
        [17, 'Bldg 17', 'Building No.17 · Student Union II', '제2학생회관 (17호관)', 'living', 35.14015, 129.09895, 'Student welfare and hospitality rooms.', `${baseAddr} 제17호관 (제2학생회관)`, 'Hospitality classrooms'],
        [27, 'Bldg 27', 'Building No.27 · Central Library', '중앙도서관 (27호관)', 'academic', 35.14155, 129.09865, 'Main university library and silent study halls.', `${baseAddr} 제27호관 (중앙도서관)`, 'Silent Zone, Group Study Rooms'],
        [30, 'Bldg 30', 'Building 30 · Geonhak Memorial Hall (건학기념관)', '건학기념관 (30호관)', 'admin', 35.1397716, 129.0984966, 'Building 30 (Geonhak Memorial Hall / THE GENESIS / International Programs Office). Exact coordinates: 35.1397716° N, 129.0984966° E.', `${baseAddr} 제30호관 (건학기념관)`, 'International Programs Office, Global College Support, Auditorium']
    ];

    await new Promise((resolve) => {
        db.run("ALTER TABLE buildings ADD COLUMN address TEXT DEFAULT '부산광역시 남구 수영로 309 (대연동, 경성대학교)'", () => resolve());
    });

    for (const b of buildings) {
        await run(
            `INSERT INTO buildings (id, building_code, name, name_ko, category, lat, lng, description, address, facilities)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               building_code=excluded.building_code,
               name=excluded.name,
               name_ko=excluded.name_ko,
               category=excluded.category,
               lat=excluded.lat,
               lng=excluded.lng,
               description=excluded.description,
               address=excluded.address,
               facilities=excluded.facilities`,
            b
        );
    }
}

app.get('/api/config', (req, res) => {
    res.json({ googleClientId: GOOGLE_CLIENT_ID });
});

app.get('/api/buildings', async (req, res) => {
    try {
        const rows = await all('SELECT * FROM buildings ORDER BY id ASC');
        res.json({ buildings: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/auth/me', async (req, res) => {
    const token = req.cookies?.cf_session;
    if (!token) return res.json({ user: null });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const user = await get(
            'SELECT id, name, email, phone, major, role, avatar_url FROM users WHERE id = ?',
            [decoded.uid]
        );
        res.json({ user: user || null });
    } catch (_) {
        res.json({ user: null });
    }
});

app.post('/api/auth/google', async (req, res) => {
    try {
        const { idToken } = req.body;
        if (!idToken) return res.status(400).json({ error: 'Missing Google ID token' });
        if (!googleClient) {
            return res.status(500).json({ error: 'GOOGLE_CLIENT_ID is not set in .env on the server.' });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken,
            audience: GOOGLE_CLIENT_ID
        });
        const payload = ticket.getPayload();
        if (!payload || !payload.email || !payload.email_verified) {
            return res.status(400).json({ error: 'Google account email is not verified.' });
        }

        const googleSub = payload.sub;
        const email = payload.email.toLowerCase();
        const name = payload.name || email.split('@')[0];
        const avatar = payload.picture || '';

        let user = await get('SELECT * FROM users WHERE google_sub = ? OR email = ?', [googleSub, email]);
        if (!user) {
            const ins = await run(
                'INSERT INTO users (google_sub, name, email, role, avatar_url) VALUES (?, ?, ?, ?, ?)',
                [googleSub, name, email, 'student', avatar]
            );
            user = await get('SELECT * FROM users WHERE id = ?', [ins.lastID]);
        } else {
            await run(
                'UPDATE users SET google_sub = ?, name = ?, avatar_url = COALESCE(NULLIF(?, ""), avatar_url), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [googleSub, name, avatar, user.id]
            );
            user = await get('SELECT * FROM users WHERE id = ?', [user.id]);
        }

        issueSessionCookie(res, user);
        res.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                major: user.major,
                role: user.role,
                avatar_url: user.avatar_url
            }
        });
    } catch (err) {
        console.error('Google auth error:', err);
        res.status(401).json({ error: 'Google token verification failed: ' + err.message });
    }
});

app.post('/api/auth/register', async (req, res) => {
    try {
        const { firstName, lastName, email, phone, password, role } = req.body;
        if (!firstName || !lastName || !email || !password) {
            return res.status(400).json({ error: 'First name, last name, email, and password are required.' });
        }
        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters.' });
        }
        const accountRole = role === 'professor' ? 'professor' : 'student';
        const normalizedEmail = email.trim().toLowerCase();
        const existing = await get('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
        if (existing) {
            return res.status(409).json({ error: 'An account with this email already exists.' });
        }

        const hash = await bcrypt.hash(password, 10);
        const fullName = `${firstName.trim()} ${lastName.trim()}`;

        const ins = await run(
            'INSERT INTO users (name, email, phone, role, password_hash) VALUES (?, ?, ?, ?, ?)',
            [fullName, normalizedEmail, (phone || '').trim(), accountRole, hash]
        );
        const user = await get(
            'SELECT id, name, email, phone, major, role, avatar_url FROM users WHERE id = ?',
            [ins.lastID]
        );
        issueSessionCookie(res, user);
        res.json({ user });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required.' });
        }
        const user = await get('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
        if (!user || !user.password_hash) {
            return res.status(401).json({ error: 'Invalid email or password (or sign in with Google).' });
        }
        const ok = await bcrypt.compare(password, user.password_hash);
        if (!ok) return res.status(401).json({ error: 'Invalid email or password.' });

        issueSessionCookie(res, user);
        res.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                major: user.major,
                role: user.role,
                avatar_url: user.avatar_url
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/logout', (req, res) => {
    res.clearCookie('cf_session');
    res.json({ ok: true });
});

app.put('/api/profile', authMiddleware, async (req, res) => {
    try {
        const { name, phone, major, avatar_url } = req.body;
        await run(
            `UPDATE users SET
               name = COALESCE(NULLIF(?, ''), name),
               phone = COALESCE(?, phone),
               major = COALESCE(NULLIF(?, ''), major),
               avatar_url = COALESCE(?, avatar_url),
               updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [name || '', phone ?? req.user.phone, major || '', avatar_url ?? req.user.avatar_url, req.user.id]
        );
        const updated = await get(
            'SELECT id, name, email, phone, major, role, avatar_url FROM users WHERE id = ?',
            [req.user.id]
        );
        res.json({ user: updated });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


app.get('/api/assignments', authMiddleware, async (req, res) => {
    try {
        const rows = req.user.role === 'professor'
            ? await all(`SELECT a.*, u.name AS professor_name,
                         (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id=a.id) AS submission_count
                         FROM assignments a JOIN users u ON u.id=a.professor_id
                         WHERE a.professor_id=? ORDER BY a.due_at ASC`, [req.user.id])
            : await all(`SELECT a.*, u.name AS professor_name,
                         s.id AS submission_id, s.file_name AS submitted_file, s.submitted_at,
                         s.grade, s.feedback
                         FROM assignments a JOIN users u ON u.id=a.professor_id
                         LEFT JOIN assignment_submissions s ON s.assignment_id=a.id AND s.student_id=?
                         ORDER BY a.due_at ASC`, [req.user.id]);
        res.json({ assignments: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/assignments', authMiddleware, async (req, res) => {
    if (req.user.role !== 'professor') return res.status(403).json({ error: 'Only professor accounts can publish assignments.' });
    try {
        const { title, course, class_group, description, due_at } = req.body;
        if (!title || !course || !description || !due_at) {
            return res.status(400).json({ error: 'Title, course, instructions and deadline are required.' });
        }
        const result = await run(
            'INSERT INTO assignments (professor_id,title,course,class_group,description,due_at) VALUES (?,?,?,?,?,?)',
            [req.user.id, title.trim(), course.trim(), (class_group || '').trim(), description.trim(), due_at]
        );
        const assignment = await get('SELECT * FROM assignments WHERE id=?', [result.lastID]);
        res.json({ assignment });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/assignments/:id/submissions', authMiddleware, async (req, res) => {
    if (req.user.role !== 'student') return res.status(403).json({ error: 'Only student accounts can submit coursework.' });
    try {
        const assignment = await get('SELECT id,due_at FROM assignments WHERE id=?', [req.params.id]);
        if (!assignment) return res.status(404).json({ error: 'Assignment not found.' });
        const { file_name, mime_type, file_data } = req.body;
        if (!file_name || !mime_type || !file_data || !String(file_data).startsWith('data:')) {
            return res.status(400).json({ error: 'Choose a file to upload.' });
        }
        if (String(file_data).length > 9_000_000) return res.status(413).json({ error: 'File is too large. Please upload a file under 6 MB.' });
        await run(
            `INSERT INTO assignment_submissions (assignment_id,student_id,file_name,mime_type,file_data)
             VALUES (?,?,?,?,?)
             ON CONFLICT(assignment_id,student_id) DO UPDATE SET
             file_name=excluded.file_name,mime_type=excluded.mime_type,file_data=excluded.file_data,submitted_at=CURRENT_TIMESTAMP`,
            [assignment.id, req.user.id, file_name, mime_type, file_data]
        );
        res.json({ ok: true, message: 'Assignment submitted successfully.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/assignments/:id/submissions', authMiddleware, async (req, res) => {
    if (req.user.role !== 'professor') return res.status(403).json({ error: 'Professor access required.' });
    try {
        const owner = await get('SELECT id FROM assignments WHERE id=? AND professor_id=?', [req.params.id, req.user.id]);
        if (!owner) return res.status(404).json({ error: 'Assignment not found.' });
        const rows = await all(`SELECT s.id,s.file_name,s.mime_type,s.file_data,s.submitted_at,s.grade,s.feedback,u.name AS student_name,u.email AS student_email
                                FROM assignment_submissions s JOIN users u ON u.id=s.student_id
                                WHERE s.assignment_id=? ORDER BY s.submitted_at DESC`, [req.params.id]);
        res.json({ submissions: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/submissions/:id/feedback', authMiddleware, async (req, res) => {
    if (req.user.role !== 'professor') return res.status(403).json({ error: 'Professor access required.' });
    try {
        const { grade, feedback } = req.body;
        const result = await run(`UPDATE assignment_submissions SET grade=?,feedback=?
                                  WHERE id=? AND assignment_id IN (SELECT id FROM assignments WHERE professor_id=?)`,
                                 [String(grade || '').trim(), String(feedback || '').trim(), req.params.id, req.user.id]);
        if (!result.changes) return res.status(404).json({ error: 'Submission not found.' });
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/timetable', authMiddleware, async (req, res) => {
    const rows = await all(
        'SELECT course_id AS id, section_index AS si FROM timetable_entries WHERE user_id = ? ORDER BY id ASC',
        [req.user.id]
    );
    res.json({ plan: rows });
});

app.post('/api/timetable', authMiddleware, async (req, res) => {
    try {
        const { course_id, section_index } = req.body;
        await run(
            `INSERT INTO timetable_entries (user_id, course_id, section_index)
             VALUES (?, ?, ?)
             ON CONFLICT(user_id, course_id) DO UPDATE SET section_index = excluded.section_index`,
            [req.user.id, course_id, Number(section_index || 0)]
        );
        const rows = await all(
            'SELECT course_id AS id, section_index AS si FROM timetable_entries WHERE user_id = ? ORDER BY id ASC',
            [req.user.id]
        );
        res.json({ plan: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/timetable/:courseId', authMiddleware, async (req, res) => {
    await run('DELETE FROM timetable_entries WHERE user_id = ? AND course_id = ?', [
        req.user.id,
        req.params.courseId
    ]);
    const rows = await all(
        'SELECT course_id AS id, section_index AS si FROM timetable_entries WHERE user_id = ? ORDER BY id ASC',
        [req.user.id]
    );
    res.json({ plan: rows });
});

app.delete('/api/timetable', authMiddleware, async (req, res) => {
    await run('DELETE FROM timetable_entries WHERE user_id = ?', [req.user.id]);
    res.json({ plan: [] });
});

app.get('/api/lost-found', async (req, res) => {
    const rows = await all(
        `SELECT lf.*, u.name AS owner_name
         FROM lost_found lf
         JOIN users u ON u.id = lf.user_id
         ORDER BY lf.created_at DESC LIMIT 40`
    );
    res.json({ items: rows });
});

app.post('/api/lost-found', authMiddleware, async (req, res) => {
    try {
        const { kind, item, location, description, contact } = req.body;
        if (!item || !description) return res.status(400).json({ error: 'Item and description required.' });
        await run(
            'INSERT INTO lost_found (user_id, kind, item, location, description, contact) VALUES (?, ?, ?, ?, ?, ?)',
            [req.user.id, kind === 'found' ? 'found' : 'lost', item.trim(), (location || '').trim(), description.trim(), (contact || '').trim()]
        );
        const rows = await all(
            `SELECT lf.*, u.name AS owner_name
             FROM lost_found lf
             JOIN users u ON u.id = lf.user_id
             ORDER BY lf.created_at DESC LIMIT 40`
        );
        res.json({ items: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/notifications', authMiddleware, async (req, res) => {
    const rows = await all(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
        [req.user.id]
    );
    res.json({ notifications: rows });
});

app.post('/api/notifications', authMiddleware, async (req, res) => {
    const { title, body, due_date } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required.' });
    await run(
        'INSERT INTO notifications (user_id, title, body, due_date) VALUES (?, ?, ?, ?)',
        [req.user.id, title.trim(), (body || '').trim(), due_date || '']
    );
    const rows = await all(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
        [req.user.id]
    );
    res.json({ notifications: rows });
});

initDatabase()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`CampusFind SQL Server running at http://localhost:${PORT}`);
        });
    })
    .catch((err) => {
        console.error('Failed to initialize SQL database:', err);
        process.exit(1);
    });
