/* ============================================================
 * Cloudflare Worker - واجهة برمجية لنظام إدارة المدرسة
 * يخدم:
 *   - الملفات الثابتة (index.html, style.css, script.js)
 *   - REST API لطلاب/مواد/درجات/مراحل دراسية مدعومة بـ D1
 * ============================================================ */

const JSON_HEADERS = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
};

function json(data, status = 200) {
    return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function notFound() {
    return json({ error: "not_found" }, 404);
}

function badRequest(msg) {
    return json({ error: "bad_request", message: msg }, 400);
}

function serverError(err) {
    return json({ error: "server_error", message: String(err && err.message || err) }, 500);
}

/* ------------------------------------------------------------
 * تحويل صفوف D1 ↔ شكل JSON الذي يتوقّعه الواجهة الأمامية
 * ------------------------------------------------------------ */
function rowToStudent(row) {
    let history = [];
    try { history = JSON.parse(row.payment_history || "[]"); } catch { history = []; }
    return {
        id:              row.id,
        name:            row.name || "",
        age:             row.age || "",
        grade:           row.grade_name || "",
        class:           row.grade_name || "",
        section:         row.section || "",
        fee:             row.fee || "",
        paymentDueDate:  row.payment_due_date,
        photo:           row.photo || "",
        notes:           row.notes || "",
        attendance: {
            present: row.attendance_present | 0,
            absent:  row.attendance_absent  | 0
        },
        paymentHistory:  history,
        behavior:        row.behavior | 0,
        behaviorNotes:   row.behavior_notes || ""
    };
}

function studentToBind(s) {
    const grade   = String(s.grade || s.class || "");
    const section = String(s.section || "");
    const att     = s.attendance || {};
    return {
        id:              String(s.id),
        name:            String(s.name || ""),
        age:             String(s.age || ""),
        grade_name:      grade,
        section,
        fee:             String(s.fee || ""),
        payment_due_date: Number(s.paymentDueDate) || null,
        photo:           String(s.photo || ""),
        notes:           String(s.notes || ""),
        attendance_present: Number(att.present) | 0,
        attendance_absent:  Number(att.absent)  | 0,
        behavior:        Number(s.behavior) || 100,
        behavior_notes:  String(s.behaviorNotes || ""),
        payment_history: JSON.stringify(Array.isArray(s.paymentHistory) ? s.paymentHistory : [])
    };
}

/* ------------------------------------------------------------
 * المسارات: students
 * ------------------------------------------------------------ */
async function listStudents(env) {
    const { results } = await env.DB.prepare(
        "SELECT * FROM students ORDER BY name"
    ).all();
    return json({ students: results.map(rowToStudent) });
}

async function upsertStudent(env, s) {
    const b = studentToBind(s);
    await env.DB.prepare(`
        INSERT INTO students (
            id, name, age, grade_name, section, fee, payment_due_date,
            photo, notes, attendance_present, attendance_absent,
            behavior, behavior_notes, payment_history, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, strftime('%s','now')*1000)
        ON CONFLICT(id) DO UPDATE SET
            name=excluded.name,
            age=excluded.age,
            grade_name=excluded.grade_name,
            section=excluded.section,
            fee=excluded.fee,
            payment_due_date=excluded.payment_due_date,
            photo=excluded.photo,
            notes=excluded.notes,
            attendance_present=excluded.attendance_present,
            attendance_absent=excluded.attendance_absent,
            behavior=excluded.behavior,
            behavior_notes=excluded.behavior_notes,
            payment_history=excluded.payment_history,
            updated_at=strftime('%s','now')*1000
    `).bind(
        b.id, b.name, b.age, b.grade_name, b.section, b.fee, b.payment_due_date,
        b.photo, b.notes, b.attendance_present, b.attendance_absent,
        b.behavior, b.behavior_notes, b.payment_history
    ).run();
}

async function createStudent(env, body) {
    if (!body || !body.id || !body.name) return badRequest("id and name required");
    await upsertStudent(env, body);
    return json({ ok: true, id: body.id }, 201);
}

async function updateStudent(env, id, body) {
    body.id = id;
    await upsertStudent(env, body);
    return json({ ok: true });
}

async function deleteStudent(env, id) {
    await env.DB.prepare("DELETE FROM students WHERE id = ?").bind(id).run();
    return json({ ok: true });
}

/**
 * مزامنة شاملة: استبدال كل الطلاب بالقائمة المرسلة.
 * يستخدمها script.js كبديل مباشر لـ saveData(localStorage).
 */
async function syncStudents(env, list) {
    if (!Array.isArray(list)) return badRequest("students must be an array");
    const stmts = [env.DB.prepare("DELETE FROM students")];
    for (const s of list) {
        if (!s || !s.id) continue;
        const b = studentToBind(s);
        stmts.push(env.DB.prepare(`
            INSERT INTO students (
                id, name, age, grade_name, section, fee, payment_due_date,
                photo, notes, attendance_present, attendance_absent,
                behavior, behavior_notes, payment_history
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        `).bind(
            b.id, b.name, b.age, b.grade_name, b.section, b.fee, b.payment_due_date,
            b.photo, b.notes, b.attendance_present, b.attendance_absent,
            b.behavior, b.behavior_notes, b.payment_history
        ));
    }
    await env.DB.batch(stmts);
    return json({ ok: true, count: list.length });
}

/* ------------------------------------------------------------
 * المسارات: courses
 * ------------------------------------------------------------ */
async function listCourses(env) {
    const { results } = await env.DB.prepare(`
        SELECT c.id, c.name, c.code, c.class_level_id,
               cl.grade_name, cl.section
        FROM courses c
        LEFT JOIN class_levels cl ON cl.id = c.class_level_id
        ORDER BY c.name
    `).all();
    return json({ courses: results });
}

async function createCourse(env, body) {
    if (!body || !body.name) return badRequest("name required");
    const r = await env.DB.prepare(
        "INSERT INTO courses (name, code, class_level_id) VALUES (?,?,?)"
    ).bind(body.name, body.code || null, body.class_level_id || null).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
}

async function deleteCourse(env, id) {
    await env.DB.prepare("DELETE FROM courses WHERE id = ?").bind(id).run();
    return json({ ok: true });
}

/* ------------------------------------------------------------
 * المسارات: marks
 * ------------------------------------------------------------ */
async function listMarks(env, url) {
    const studentId = url.searchParams.get("student_id");
    const courseId  = url.searchParams.get("course_id");
    let sql = `
        SELECT m.id, m.student_id, m.course_id, m.term, m.score, m.max_score,
               s.name AS student_name, c.name AS course_name
        FROM marks m
        JOIN students s ON s.id = m.student_id
        JOIN courses  c ON c.id = m.course_id
    `;
    const where = [];
    const binds = [];
    if (studentId) { where.push("m.student_id = ?"); binds.push(studentId); }
    if (courseId)  { where.push("m.course_id = ?");  binds.push(courseId); }
    if (where.length) sql += " WHERE " + where.join(" AND ");
    sql += " ORDER BY c.name, m.term";
    const { results } = await env.DB.prepare(sql).bind(...binds).all();
    return json({ marks: results });
}

async function upsertMark(env, body) {
    if (!body || !body.student_id || !body.course_id || !body.term || body.score == null) {
        return badRequest("student_id, course_id, term, score required");
    }
    await env.DB.prepare(`
        INSERT INTO marks (student_id, course_id, term, score, max_score)
        VALUES (?,?,?,?,?)
        ON CONFLICT(student_id, course_id, term) DO UPDATE SET
            score = excluded.score,
            max_score = excluded.max_score,
            recorded_at = strftime('%s','now')*1000
    `).bind(
        body.student_id, body.course_id, body.term,
        Number(body.score), Number(body.max_score) || 100
    ).run();
    return json({ ok: true });
}

async function deleteMark(env, id) {
    await env.DB.prepare("DELETE FROM marks WHERE id = ?").bind(id).run();
    return json({ ok: true });
}

/* ------------------------------------------------------------
 * المسارات: class_levels
 * ------------------------------------------------------------ */
async function listClassLevels(env) {
    const { results } = await env.DB.prepare(
        "SELECT id, grade_name, section FROM class_levels ORDER BY id"
    ).all();
    return json({ class_levels: results });
}

/* ------------------------------------------------------------
 * الموجِّه
 * ------------------------------------------------------------ */
async function handleApi(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/?/, "");
    const method = request.method;

    try {
        // students
        if (path === "students" && method === "GET")  return await listStudents(env);
        if (path === "students" && method === "POST") return await createStudent(env, await request.json());
        if (path === "students/sync" && method === "POST")
            return await syncStudents(env, (await request.json()).students);

        let m = path.match(/^students\/([^/]+)$/);
        if (m && method === "PUT")    return await updateStudent(env, m[1], await request.json());
        if (m && method === "DELETE") return await deleteStudent(env, m[1]);

        // courses
        if (path === "courses" && method === "GET")  return await listCourses(env);
        if (path === "courses" && method === "POST") return await createCourse(env, await request.json());
        m = path.match(/^courses\/(\d+)$/);
        if (m && method === "DELETE") return await deleteCourse(env, m[1]);

        // marks
        if (path === "marks" && method === "GET")  return await listMarks(env, url);
        if (path === "marks" && method === "POST") return await upsertMark(env, await request.json());
        m = path.match(/^marks\/(\d+)$/);
        if (m && method === "DELETE") return await deleteMark(env, m[1]);

        // class_levels
        if (path === "class-levels" && method === "GET") return await listClassLevels(env);

        return notFound();
    } catch (err) {
        return serverError(err);
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname.startsWith("/api/")) return handleApi(request, env);
        return env.ASSETS.fetch(request);
    }
};
