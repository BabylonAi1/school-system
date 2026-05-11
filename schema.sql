-- ============================================================
-- نظام إدارة المدرسة - مخطط قاعدة بيانات Cloudflare D1
-- ============================================================

PRAGMA foreign_keys = ON;

-- ------------------------------------------------------------
-- المراحل الدراسية والشُّعب (class_levels)
-- مثال: "الأول المتوسط" / "أ"
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS class_levels (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    grade_name  TEXT NOT NULL,
    section     TEXT NOT NULL,
    UNIQUE (grade_name, section)
);

-- ------------------------------------------------------------
-- الطلاب (students)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS students (
    id                 TEXT PRIMARY KEY,
    name               TEXT NOT NULL,
    age                TEXT,
    class_level_id     INTEGER REFERENCES class_levels(id) ON DELETE SET NULL,
    grade_name         TEXT NOT NULL,
    section            TEXT NOT NULL,
    fee                TEXT,
    payment_due_date   INTEGER,
    photo              TEXT,
    notes              TEXT,
    attendance_present INTEGER NOT NULL DEFAULT 0,
    attendance_absent  INTEGER NOT NULL DEFAULT 0,
    behavior           INTEGER NOT NULL DEFAULT 100,
    behavior_notes     TEXT,
    payment_history    TEXT NOT NULL DEFAULT '[]',
    created_at         INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    updated_at         INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE INDEX IF NOT EXISTS idx_students_grade_section
    ON students (grade_name, section);

-- ------------------------------------------------------------
-- المواد الدراسية (courses)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS courses (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    code            TEXT UNIQUE,
    class_level_id  INTEGER REFERENCES class_levels(id) ON DELETE CASCADE,
    created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

-- ------------------------------------------------------------
-- الدرجات/العلامات (marks): علامة طالب في مادة لفصل دراسي معيّن
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS marks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    term        TEXT NOT NULL,
    score       REAL NOT NULL CHECK (score >= 0 AND score <= 100),
    max_score   REAL NOT NULL DEFAULT 100,
    recorded_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    UNIQUE (student_id, course_id, term)
);

CREATE INDEX IF NOT EXISTS idx_marks_student ON marks (student_id);
CREATE INDEX IF NOT EXISTS idx_marks_course  ON marks (course_id);

-- ------------------------------------------------------------
-- بيانات أوّليّة للمراحل الدراسية والشُّعب
-- ------------------------------------------------------------
INSERT OR IGNORE INTO class_levels (grade_name, section) VALUES
    ('الأول المتوسط',  'أ'),
    ('الأول المتوسط',  'ب'),
    ('الأول المتوسط',  'ج'),
    ('الأول المتوسط',  'د'),
    ('الأول المتوسط',  'هـ'),
    ('الأول المتوسط',  'و'),
    ('الثاني المتوسط', 'أ'),
    ('الثاني المتوسط', 'ب'),
    ('الثاني المتوسط', 'ج'),
    ('الثاني المتوسط', 'د'),
    ('الثاني المتوسط', 'هـ'),
    ('الثاني المتوسط', 'و'),
    ('الثالث المتوسط', 'أ'),
    ('الثالث المتوسط', 'ب'),
    ('الثالث المتوسط', 'ج'),
    ('الثالث المتوسط', 'د'),
    ('الثالث المتوسط', 'هـ'),
    ('الثالث المتوسط', 'و');
