/* ============================================================
 * نظام إدارة المدرسة - تخزين محلي (localStorage)
 *
 * هندسة نظيفة:
 *   - IIFE لحماية النطاق العام من التسرّب
 *   - حالة مركزية (State) كمصدر وحيد للحقيقة
 *   - معرّفات فريدة (id) لكل سجلّ → عمليات حذف/دفع آمنة
 *   - تفويض الأحداث لتقليل المستمعات
 *   - تحديث DOM موجّه (لا إعادة رسم كاملة في كل ثانية)
 * ============================================================ */
(function () {
    "use strict";

    /* ====================
     * الثوابت
     * ==================== */
    const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;  // مدة دورة القسط
    const TIMER_TICK_MS  = 250;                        // نفحص كل 250ms (DOM يُكتب فعلياً 1×/ثانية)
    const STATS_TICK_MS  = 5000;
    const SIDEBAR_BREAK  = 768;


    /* ====================
     * الحالة المركزية + كاش مراجع DOM للأداء
     * ==================== */
    const State = {
        students:       [],
        employees:      [],
        grades:         createInitialGrades(),
        currentGrade:   null,
        currentSection: null,
        currentView:    "dashboard"
    };


    /* ====================
     * مساعدات عامة
     * ==================== */

    function uid() {
        return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    }

    function pad2(n) { return String(n).padStart(2, "0"); }
    function $(id)   { return document.getElementById(id); }
    function $$(sel) { return document.querySelectorAll(sel); }

    /** تحويل الأرقام الإنجليزية إلى الأرقام العربية الهندية (0 → ٠، 1 → ١، ...) */
    function toArabicDigits(value) {
        const map = "٠١٢٣٤٥٦٧٨٩";
        return String(value).replace(/[0-9]/g, d => map[d]);
    }

    /** تنسيق الوقت المتبقي بالعربية: "29 يوم - 23 ساعة - 59 دقيقة - 59 ثانية" */
    function formatRemainingArabic(t) {
        return `${toArabicDigits(t.days)} يوم - ${toArabicDigits(pad2(t.hours))} ساعة - ${toArabicDigits(pad2(t.minutes))} دقيقة - ${toArabicDigits(pad2(t.seconds))} ثانية`;
    }

    /** نص الوقت المنتهي بالعربية */
    const ARABIC_ZERO_TIME = "٠ يوم - ٠٠ ساعة - ٠٠ دقيقة - ٠٠ ثانية";

    function createEmptySections() {
        return { "أ": [], "ب": [], "ج": [], "د": [], "هـ": [], "و": [] };
    }

    function createInitialGrades() {
        return {
            "الأول المتوسط":  createEmptySections(),
            "الثاني المتوسط": createEmptySections(),
            "الثالث المتوسط": createEmptySections()
        };
    }

    function formatNumber(n) {
        return Number(n || 0).toLocaleString("en-US");
    }

    /* ============================================================
     * تطبيع النصوص العربية للمقارنة الموحّدة
     *   - يزيل التشكيل (الحركات) والكشيدة
     *   - يوحّد بدائل الألف (أ، إ، آ، ٱ → ا)
     *   - يوحّد الياء (ى → ي) والهمزات (ؤ، ئ → و، ي)
     *   - يوحّد التاء المربوطة (ة → ه)
     *   - يقلّص الفراغات الزائدة
     * ============================================================ */
    function normalizeArabic(str) {
        if (str == null) return "";
        return String(str)
            .trim()
            .replace(/\s+/g, " ")
            .replace(/[ً-ْٰـ]/g, "")
            .replace(/[أإآٱ]/g, "ا")
            .replace(/ى/g, "ي")
            .replace(/ؤ/g, "و")
            .replace(/ئ/g, "ي")
            .replace(/ة/g, "ه")
            .toLowerCase();
    }

    /** خرائط أسماء الحروف الكاملة → الحرف القصير */
    const SECTION_ALIASES = {
        // الحروف العربية المنفردة (بعد التطبيع)
        "ا":"ا","ب":"ب","ت":"ت","ث":"ث","ج":"ج","ح":"ح","خ":"خ","د":"د","ذ":"ذ",
        "ر":"ر","ز":"ز","س":"س","ش":"ش","ص":"ص","ض":"ض","ط":"ط","ظ":"ظ","ع":"ع",
        "غ":"غ","ف":"ف","ق":"ق","ك":"ك","ل":"ل","م":"م","ن":"ن","ه":"ه","و":"و","ي":"ي",
        // الأسماء العربية الكاملة (بعد التطبيع)
        "الف":"ا", "ألف":"ا",
        "باء":"ب", "الباء":"ب",
        "تاء":"ت", "التاء":"ت",
        "ثاء":"ث", "الثاء":"ث",
        "جيم":"ج", "الجيم":"ج",
        "حاء":"ح", "الحاء":"ح",
        "خاء":"خ", "الخاء":"خ",
        "دال":"د", "الدال":"د",
        "ذال":"ذ", "الذال":"ذ",
        "راء":"ر", "الراء":"ر",
        "زاي":"ز", "الزاي":"ز",
        "سين":"س", "السين":"س",
        "شين":"ش", "الشين":"ش",
        "صاد":"ص", "الصاد":"ص",
        "ضاد":"ض", "الضاد":"ض",
        "طاء":"ط", "الطاء":"ط",
        "ظاء":"ظ", "الظاء":"ظ",
        "عين":"ع", "العين":"ع",
        "غين":"غ", "الغين":"غ",
        "فاء":"ف", "الفاء":"ف",
        "قاف":"ق", "القاف":"ق",
        "كاف":"ك", "الكاف":"ك",
        "لام":"ل", "اللام":"ل",
        "ميم":"م", "الميم":"م",
        "نون":"ن", "النون":"ن",
        "هاء":"ه", "الهاء":"ه",
        "واو":"و", "الواو":"و",
        "ياء":"ي", "الياء":"ي",
        // الحروف اللاتينية → ما يقابلها في النظام (a→ا، b→ب، ...)
        // (toLowerCase تم تطبيقه قبلاً، فنحتاج المفاتيح بأحرف صغيرة)
        "a":"ا","b":"ب","c":"ج","d":"د","e":"ه","f":"و","g":"ج","h":"ح",
        "i":"ا","j":"ج","k":"ك","l":"ل","m":"م","n":"ن","o":"و","p":"ب",
        "q":"ق","r":"ر","s":"س","t":"ت","u":"و","v":"و","w":"و","x":"س",
        "y":"ي","z":"ز"
    };

    /** تطبيع رمز الشعبة:
     *   - يقبل "ألف" أو "أ" أو "ا" أو "B" أو "شعبة ب" — كلها تنتهي للحرف الصحيح
     *   - يحذف بادئات "شعبة" / "section" التلقائية
     */
    function normalizeSection(str) {
        let s = normalizeArabic(str);
        // إزالة بادئة "شعبه" (بعد التطبيع تصبح ة → ه) أو "section"
        s = s.replace(/^(شعبه|section)\s+/i, "").trim();
        return SECTION_ALIASES[s] || s;
    }

    /** هل تتطابق مرحلتان دراسيتان؟ (يتسامح مع فراغات وهمزات) */
    function gradeMatches(a, b) {
        return normalizeArabic(a) === normalizeArabic(b);
    }

    /** هل تتطابق شعبتان؟ (يتسامح مع الأسماء الكاملة "ألف" والقصيرة "أ") */
    function sectionMatches(a, b) {
        return normalizeSection(a) === normalizeSection(b);
    }

    /** قراءة "المرحلة" من كائن طالب (يدعم كلا الحقلين grade و class للتوافق) */
    function getGrade(student) {
        return student.grade || student.class || "";
    }

    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function setText(id, value) {
        const el = $(id);
        if (el) el.textContent = value;
    }


    /* ====================
     * طبقة التخزين عبر Firebase Firestore
     *
     * البنية في Firestore:
     *   - مجموعة students  → كل وثيقة id = الطالب
     *   - مجموعة employees → كل وثيقة id = الموظف
     *
     * الإعدادات المطلوبة (مرة واحدة):
     *   1) في console.firebase.google.com افتح مشروعك "sastem-school"
     *   2) Build → Firestore Database → Create database
     *   3) Project Settings → General → Your apps → Web app
     *      انسخ apiKey و messagingSenderId و appId وضعها في firebaseConfig أدناه
     *   4) Firestore → Rules اضبط (للتطوير):
     *        rules_version = '2';
     *        service cloud.firestore {
     *          match /databases/{database}/documents {
     *            match /{document=**} { allow read, write: if true; }
     *          }
     *        }
     *
     * إذا لم تُملأ apiKey، يرتدّ النظام تلقائياً إلى localStorage محلياً.
     * ==================== */

    const firebaseConfig = {
        apiKey:            "AIzaSyCrcsC5C-gnzg1T-pjR7yGNSBk4EZmQ5gE",
        authDomain:        "sastem-school.firebaseapp.com",
        projectId:         "sastem-school",
        storageBucket:     "sastem-school.firebasestorage.app",
        messagingSenderId: "252251767079",
        appId:             "1:252251767079:web:d60f85471dc6be85156902"
    };

    const LOCAL_STORAGE_KEY = "school_management_v1";

    let _db = null;
    let _saveTimer    = null;
    let _saveInFlight = false;
    let _savePending  = false;
    // نتذكّر معرّفات الجلسة الأخيرة لمعرفة ما يجب حذفه من Firestore
    let _lastStudentIds  = new Set();
    let _lastEmployeeIds = new Set();
    // مراجع إلغاء مستمعات onSnapshot (المزامنة الفورية متعددة الأجهزة)
    let _unsubscribers = [];

    /** هل أعدادات Firebase مكتملة وجاهزة؟ */
    function isFirebaseConfigured() {
        return typeof firebase !== "undefined"
            && firebaseConfig.apiKey
            && !firebaseConfig.apiKey.includes("REPLACE")
            && firebaseConfig.apiKey.length > 10;
    }

    /** تهيئة Firebase مرة واحدة فقط */
    function initFirebase() {
        if (_db) return _db;
        if (!isFirebaseConfigured()) return null;
        try {
            if (firebase.apps.length === 0) {
                firebase.initializeApp(firebaseConfig);
            }
            _db = firebase.firestore();
            return _db;
        } catch (e) {
            console.warn("فشل تهيئة Firebase:", e);
            return null;
        }
    }

    /** تطبيع كائن طالب من المصدر (Firestore أو localStorage) */
    function normalizeStudent(s, fallbackId) {
        if (!s || typeof s !== "object") return null;

        // === تواريخ الدفع: المنطق التالي مهم لمنع "إعادة المؤقت" بعد التحميل ===
        // 1) إن وُجد paymentDueDate صريحاً → نستخدمه كما هو (من Firestore)
        // 2) وإلا إن وُجد dueAt (الحقل القديم) → نتعامل معه كـ paymentDueDate
        // 3) وإلا (سجل ناقص جداً) → نضع dueDate = الآن + 30 يوم (مرة واحدة فقط)
        const hasDue   = typeof s.paymentDueDate === "number" && s.paymentDueDate > 0;
        const hasDueOld= typeof s.dueAt === "number" && s.dueAt > 0;
        const hasStart = typeof s.paymentStartDate === "number" && s.paymentStartDate > 0;
        const nowTs    = Date.now();
        const dueTs    = hasDue    ? s.paymentDueDate
                        : hasDueOld ? s.dueAt
                        : (nowTs + THIRTY_DAYS_MS);
        // paymentStartDate يُشتقّ من dueDate إن لم يُحفظ (للسجلات القديمة)
        const startTs  = hasStart ? s.paymentStartDate : (dueTs - THIRTY_DAYS_MS);

        const att = s.attendance && typeof s.attendance === "object"
            ? {
                present: parseInt(s.attendance.present, 10) || 0,
                absent:  parseInt(s.attendance.absent,  10) || 0
              }
            : { present: 0, absent: 0 };
        const history = Array.isArray(s.paymentHistory)
            ? s.paymentHistory.filter(h => h && typeof h === "object")
            : [];
        const behavior = typeof s.behavior === "number"
            ? Math.max(0, Math.min(100, Math.round(s.behavior)))
            : 100;
        const gradeValue = String(s.grade || s.class || "");
        return {
            id:               s.id || fallbackId || uid(),
            name:             String(s.name    || ""),
            age:              String(s.age     || ""),
            grade:            gradeValue,
            class:            gradeValue,
            section:          String(s.section || ""),
            fee:              String(s.fee     || ""),
            paymentStartDate: startTs,
            paymentDueDate:   dueTs,
            photo:            typeof s.photo === "string" ? s.photo : "",
            notes:            typeof s.notes === "string" ? s.notes : "",
            attendance:       att,
            paymentHistory:   history,
            behavior:         behavior,
            behaviorNotes:    typeof s.behaviorNotes === "string" ? s.behaviorNotes : ""
        };
    }

    function normalizeEmployee(e, fallbackId) {
        if (!e || typeof e !== "object") return null;
        return {
            id:     e.id || fallbackId || uid(),
            name:   String(e.name   || ""),
            job:    String(e.job    || ""),
            salary: String(e.salary || "")
        };
    }

    /** كتابة Firebase: batch بكل الطلاب والموظفين الحاليين + حذف المُزال */
    async function _flushSave() {
        const db = initFirebase();

        // مسار الارتداد: localStorage إن لم يكن Firebase مُعدّاً
        if (!db) {
            try {
                localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({
                    students:  State.students,
                    employees: State.employees
                }));
            } catch (e) {
                console.warn("تعذّر الحفظ محلياً", e);
            }
            return;
        }

        if (_saveInFlight) { _savePending = true; return; }
        _saveInFlight = true;
        try {
            const batch = db.batch();

            // الطلاب
            const currentStudentIds = new Set();
            for (const s of State.students) {
                currentStudentIds.add(s.id);
                batch.set(db.collection("students").doc(s.id), s);
            }
            // حذف الذين أُزيلوا منذ آخر مزامنة
            for (const id of _lastStudentIds) {
                if (!currentStudentIds.has(id)) {
                    batch.delete(db.collection("students").doc(id));
                }
            }
            _lastStudentIds = currentStudentIds;

            // الموظفون
            const currentEmployeeIds = new Set();
            for (const e of State.employees) {
                currentEmployeeIds.add(e.id);
                batch.set(db.collection("employees").doc(e.id), e);
            }
            for (const id of _lastEmployeeIds) {
                if (!currentEmployeeIds.has(id)) {
                    batch.delete(db.collection("employees").doc(id));
                }
            }
            _lastEmployeeIds = currentEmployeeIds;

            await batch.commit();
        } catch (e) {
            console.warn("فشلت كتابة Firestore:", e);
        } finally {
            _saveInFlight = false;
            if (_savePending) {
                _savePending = false;
                _flushSave();
            }
        }
    }

    /** الكتابة العامة بـ debounce 200ms لضغط الكتابات المتتالية */
    function saveData() {
        clearTimeout(_saveTimer);
        _saveTimer = setTimeout(_flushSave, 200);
    }

    /** القراءة: Firebase إن أمكن، وإلا localStorage */
    async function loadData() {
        const db = initFirebase();

        if (db) {
            // ===== مسار Firebase =====
            try {
                const [studentsSnap, employeesSnap] = await Promise.all([
                    db.collection("students").get(),
                    db.collection("employees").get()
                ]);

                State.students = studentsSnap.docs
                    .map(d => normalizeStudent(d.data(), d.id))
                    .filter(Boolean);

                State.employees = employeesSnap.docs
                    .map(d => normalizeEmployee(d.data(), d.id))
                    .filter(Boolean);

                _lastStudentIds  = new Set(State.students.map(s => s.id));
                _lastEmployeeIds = new Set(State.employees.map(e => e.id));
                return;
            } catch (e) {
                console.warn("فشل تحميل البيانات من Firestore - الارتداد إلى localStorage:", e);
                // نسقط للارتداد على localStorage في الأسطر التالية
            }
        }

        // ===== مسار localStorage (ارتداد إن لم تكن إعدادات Firebase جاهزة) =====
        try {
            const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
            if (!raw) return;
            const data = JSON.parse(raw);
            if (!data || typeof data !== "object") return;

            if (Array.isArray(data.students)) {
                State.students = data.students.map(s => normalizeStudent(s)).filter(Boolean);
            }
            if (Array.isArray(data.employees)) {
                State.employees = data.employees.map(e => normalizeEmployee(e)).filter(Boolean);
            }

            // ترحيل المراحل القديمة (legacy) إلى State.students
            const gradesObj = data.grades || data.gradesData;
            if (gradesObj && typeof gradesObj === "object") {
                Object.keys(gradesObj).forEach(grade => {
                    if (!gradesObj[grade]) return;
                    Object.keys(gradesObj[grade]).forEach(section => {
                        const list = gradesObj[grade][section];
                        if (!Array.isArray(list) || !list.length) return;
                        list.forEach(legacy => {
                            if (!legacy || typeof legacy !== "object") return;
                            if (legacy.id && State.students.some(s => s.id === legacy.id)) return;
                            State.students.push(normalizeStudent({
                                id:    legacy.id,
                                name:  legacy.name,
                                grade: grade,
                                class: grade,
                                section: section,
                                notes: legacy.birth ? `تاريخ الميلاد: ${legacy.birth}` : ""
                            }));
                        });
                    });
                });
                State.grades = createInitialGrades();
            }
        } catch (e) {
            console.warn("تعذّر قراءة localStorage", e);
        }
    }


    /* ====================
     * المزامنة الفورية متعددة الأجهزة (Firestore onSnapshot)
     *
     * كل جهاز يستمع لتغييرات المجموعات. عندما يُضيف الأدمن طالباً في
     * جهاز A، يصل التحديث فوراً للجهاز B دون إعادة تحميل.
     * نتجاهل اللقطات التي لا تزال "pending writes" محلياً لتجنّب التكرار،
     * ولا نطبّق إلا اللقطات التي وصلت من السحابة بعد التأكيد.
     * ==================== */
    function subscribeToRealtime() {
        if (!_db || _unsubscribers.length) return;

        // ===== مستمع الطلاب =====
        const unsubS = _db.collection("students").onSnapshot(snap => {
            // نطبّق كل اللقطات (سواء أكدها الخادم أم لا)
            // المقارنة الذكية لاحقاً تتجنّب إعادة الرسم بدون داعٍ
            // ملاحظة: اللقطات المخزّنة محلياً تأتي بـ fromCache: true
            //         واللقطات الواصلة من السحابة بـ fromCache: false

            const fresh = snap.docs
                .map(d => normalizeStudent(d.data(), d.id))
                .filter(Boolean);

            State.students   = fresh;
            _lastStudentIds  = new Set(fresh.map(s => s.id));

            // إعادة رسم كل الواجهات المرتبطة بالطلاب
            showStudents();
            updateStats();
            if (State.currentView === "payments") renderOverdueList();
            if (State.currentView === "reports")  renderReports();
            if (!$("page-section-detail").hidden) showIntermediateStudents();
            // لو البروفايل مفتوح، حدّثه أيضاً
            if (typeof activeProfileId !== "undefined" && activeProfileId) {
                try { renderProfile(); } catch (e) {}
            }
        }, err => console.warn("[Firestore] خطأ مزامنة الطلاب:", err));

        // ===== مستمع الموظفين =====
        const unsubE = _db.collection("employees").onSnapshot(snap => {
            if (snap.metadata.hasPendingWrites) return;

            const fresh = snap.docs
                .map(d => normalizeEmployee(d.data(), d.id))
                .filter(Boolean);

            State.employees  = fresh;
            _lastEmployeeIds = new Set(fresh.map(e => e.id));

            showEmployees();
            updateStats();
            if (State.currentView === "reports") renderReports();
        }, err => console.warn("[Firestore] خطأ مزامنة الموظفين:", err));

        _unsubscribers.push(unsubS, unsubE);
        console.info("[Firestore] المزامنة الفورية مُفعّلة بين الأجهزة");
    }

    function unsubscribeRealtime() {
        _unsubscribers.forEach(fn => { try { fn(); } catch (e) {} });
        _unsubscribers = [];
    }


    /* ====================
     * منطق المؤقت الشهري - مبني على Date.now() الفعلي
     *
     * الفكرة الأساسية:
     *   لكل طالب paymentDueDate كـ timestamp مطلق (ميلي ثانية منذ 1970).
     *   في كل ثانية نحسب: remainingTime = paymentDueDate - Date.now()
     *   هذا يضمن:
     *     - المؤقت لا يسرع ولا يبطئ (نقرأ ساعة النظام مباشرةً)
     *     - بعد إعادة التحميل، يستأنف من النقطة الصحيحة (لا تصفير)
     *     - لا قيم سالبة (نتحقق <= 0 قبل الحساب)
     *     - كل طالب مستقل بـ paymentDueDate الخاصّ به
     * ==================== */

    /** كاش لمراجع DOM لكل بطاقة - يُبنى مرة بعد كل عرض، يُسرّع التحديث الدوري */
    const cellCache = new Map();

    function rebuildCellCache() {
        cellCache.clear();
        for (const s of State.students) {
            const cell = $("fee-cell-" + s.id);
            if (!cell) continue;
            cellCache.set(s.id, {
                cell,
                timer:  cell.querySelector(".fee-timer"),
                status: cell.querySelector(".fee-status")
            });
        }
    }

    /** تقسيم ميلي الثواني المتبقية إلى أيام/ساعات/دقائق/ثوانٍ
     *
     *  Math.floor + tick سريع (250ms) = عداد سلس مهنيّ:
     *  كل ثانية حقيقية تُعرض مرة واحدة فقط، بترتيب صحيح (59→58→57)،
     *  بدون قيم تعلق وبدون قيم محذوفة. الفحص النصي قبل تحديث DOM
     *  يضمن أن DOM لا يُكتب إلا حين يتغيّر الرقم فعلاً (≈مرة/ثانية).
     *
     *  ms ≤ 0 → نُعيد أصفاراً + expired=true (لا قيم سالبة أبداً). */
    function formatRemaining(ms) {
        if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
        const totalSeconds = Math.floor(ms / 1000);
        return {
            days:    Math.floor(totalSeconds / 86400),
            hours:   Math.floor((totalSeconds % 86400) / 3600),
            minutes: Math.floor((totalSeconds % 3600) / 60),
            seconds: totalSeconds % 60,
            expired: false
        };
    }

    /** تحديث جميع البطاقات في كل tick - يستخدم الكاش لتجنّب DOM lookups */
    function tickAllTimers() {
        if (cellCache.size === 0) return;
        const now = Date.now();

        for (const student of State.students) {
            const refs = cellCache.get(student.id);
            if (!refs) continue;

            // الحساب الأساسي المطلوب: remainingTime = paymentDueDate - Date.now()
            const remainingTime = (student.paymentDueDate || 0) - now;
            const t = formatRemaining(remainingTime);

            if (t.expired) {
                // عند الصفر: توقف، أحمر، رسالة "يرجى الدفع"
                if (!refs.cell.classList.contains("expired")) {
                    refs.cell.classList.remove("active");
                    refs.cell.classList.add("expired");
                }
                if (refs.status.textContent !== "يرجى الدفع") {
                    refs.status.textContent = "يرجى الدفع";
                }
                if (refs.timer.textContent !== ARABIC_ZERO_TIME) {
                    refs.timer.textContent = ARABIC_ZERO_TIME;
                }
            } else {
                // ساري: أخضر مع الصيغة العربية "X يوم - YY ساعة - YY دقيقة - YY ثانية"
                if (!refs.cell.classList.contains("active")) {
                    refs.cell.classList.remove("expired");
                    refs.cell.classList.add("active");
                }
                if (refs.status.textContent !== "القسط ساري") {
                    refs.status.textContent = "القسط ساري";
                }
                const text = formatRemainingArabic(t);
                if (refs.timer.textContent !== text) {
                    refs.timer.textContent = text;
                }
            }
        }
    }


    /* ====================
     * إدارة الطلاب
     * ==================== */

    function addStudent() {
        const name         = $("studentName").value.trim();
        const age          = $("studentAge").value.trim();
        const studentClass = $("studentClass").value.trim();
        const section      = $("studentSection").value.trim();
        const fee          = $("studentFee").value.trim();

        if (!name || !age || !studentClass || !section || !fee) {
            alert("الرجاء تعبئة جميع الحقول!");
            return;
        }

        const duplicate = State.students.find(s =>
            s.name === name &&
            gradeMatches(getGrade(s), studentClass) &&
            sectionMatches(s.section, section));
        if (duplicate && !confirm(
            `يوجد طالب باسم "${name}" في "${studentClass} - ${section}" مسبقاً.\nهل تريد الإضافة على أي حال؟`
        )) return;

        // تسجيل تاريخ استحقاق الدفع: الآن + 30 يوم تماماً
        // تواريخ بداية ونهاية القسط — متّسقة دائماً (paymentDueDate = paymentStartDate + 30 يوم)
        const startTs = Date.now();
        State.students.push({
            id:               uid(),
            name, age,
            grade:            studentClass,    // الحقل الجديد المطلوب
            class:            studentClass,    // الحقل القديم للتوافق
            section, fee,
            paymentStartDate: startTs,
            paymentDueDate:   startTs + THIRTY_DAYS_MS,
            photo:            "",
            notes:            "",
            attendance:       { present: 0, absent: 0 },
            paymentHistory:   [],
            behavior:         100,
            behaviorNotes:    ""
        });

        ["studentName", "studentAge", "studentClass", "studentSection", "studentFee"]
            .forEach(id => { $(id).value = ""; });

        saveData();
        showStudents();
        updateStats();
        // إذا كنا في صفحة شعبة معيّنة، حدّث القائمة المُرشَّحة فوراً
        if (!$("page-section-detail").hidden) showIntermediateStudents();
        // إغلاق نافذة الإضافة بعد الحفظ بنجاح
        closeAddStudentModal();
    }

    /* ===== فتح/إغلاق نافذة إضافة طالب ===== */
    function openAddStudentModal() {
        const m = $("addStudentModal");
        if (!m) return;
        m.hidden = false;
        document.body.classList.add("modal-open");
        // التركيز على أول حقل بعد فتح المودال
        setTimeout(() => {
            const firstInput = $("studentName");
            if (firstInput) firstInput.focus();
        }, 50);
    }

    function closeAddStudentModal() {
        const m = $("addStudentModal");
        if (!m) return;
        m.hidden = true;
        // لا نُزيل modal-open إذا كان بروفايل آخر مفتوحاً
        if (!activeProfileId) document.body.classList.remove("modal-open");
    }


    /* ===== نافذة تعديل بيانات الطالب ===== */

    /** تحديث شارة قيمة السلوك بلونها الصحيح حسب القيمة */
    function _refreshEditBehaviorBadge(value) {
        const v = Math.max(0, Math.min(100, parseInt(value, 10) || 0));
        const badge = $("editBehaviorDisplay");
        if (!badge) return;
        badge.textContent = v + "%";
        badge.classList.remove("warning", "poor");
        if (v < 50)      badge.classList.add("poor");
        else if (v < 70) badge.classList.add("warning");
    }

    /** فتح نافذة التعديل وتعبئة الحقول من بيانات الطالب */
    function openEditStudentModal(id) {
        const s = State.students.find(x => x.id === id);
        if (!s) return;

        $("editStudentId").value      = s.id;
        $("editStudentName").value    = s.name || "";
        $("editStudentAge").value     = s.age  || "";
        $("editStudentClass").value   = getGrade(s);
        $("editStudentSection").value = s.section || "";
        $("editStudentFee").value     = s.fee  || "";
        const currentBehavior = typeof s.behavior === "number" ? s.behavior : 100;
        $("editStudentBehavior").value = currentBehavior;
        _refreshEditBehaviorBadge(currentBehavior);

        const m = $("editStudentModal");
        if (!m) return;
        m.hidden = false;
        document.body.classList.add("modal-open");
        setTimeout(() => $("editStudentName")?.focus(), 50);
    }

    function closeEditStudentModal() {
        const m = $("editStudentModal");
        if (!m) return;
        m.hidden = true;
        if (!activeProfileId) document.body.classList.remove("modal-open");
    }

    /** حفظ التعديلات: تحديث State + saveData + إعادة رسم كل الواجهات المرتبطة */
    function saveEditStudent() {
        const id = $("editStudentId").value;
        const s = State.students.find(x => x.id === id);
        if (!s) { closeEditStudentModal(); return; }

        const name    = $("editStudentName").value.trim();
        const age     = $("editStudentAge").value.trim();
        const grade   = $("editStudentClass").value.trim();
        const section = $("editStudentSection").value.trim();
        const fee     = $("editStudentFee").value.trim();
        const behavior = Math.max(0, Math.min(100,
            parseInt($("editStudentBehavior").value, 10) || 0));

        if (!name || !age || !grade || !section || !fee) {
            alert("الرجاء تعبئة جميع الحقول!");
            return;
        }

        // تطبيق التعديلات (مع تحديث الحقلين grade + class معاً)
        s.name     = name;
        s.age      = age;
        s.grade    = grade;
        s.class    = grade;
        s.section  = section;
        s.fee      = fee;
        s.behavior = behavior;

        // الحفظ في Firestore/localStorage + إعادة رسم كل الواجهات
        saveData();
        showStudents();
        updateStats();
        if (!$("page-section-detail").hidden) showIntermediateStudents();
        if (State.currentView === "payments") renderOverdueList();
        if (State.currentView === "reports")  renderReports();
        if (activeProfileId === id) renderProfile();

        closeEditStudentModal();
    }


    /* ===== نافذة تعديل بيانات الموظف ===== */

    function openEditEmployeeModal(id) {
        const e = State.employees.find(x => x.id === id);
        if (!e) return;

        $("editEmployeeId").value     = e.id;
        $("editEmployeeName").value   = e.name   || "";
        $("editEmployeeJob").value    = e.job    || "";
        $("editEmployeeSalary").value = e.salary || "";

        const m = $("editEmployeeModal");
        if (!m) return;
        m.hidden = false;
        document.body.classList.add("modal-open");
        setTimeout(() => $("editEmployeeName")?.focus(), 50);
    }

    function closeEditEmployeeModal() {
        const m = $("editEmployeeModal");
        if (!m) return;
        m.hidden = true;
        if (!activeProfileId) document.body.classList.remove("modal-open");
    }

    function saveEditEmployee() {
        const id = $("editEmployeeId").value;
        const emp = State.employees.find(x => x.id === id);
        if (!emp) { closeEditEmployeeModal(); return; }

        const name   = $("editEmployeeName").value.trim();
        const job    = $("editEmployeeJob").value.trim();
        const salary = $("editEmployeeSalary").value.trim();

        if (!name || !job || !salary) {
            alert("الرجاء تعبئة جميع الحقول!");
            return;
        }

        emp.name   = name;
        emp.job    = job;
        emp.salary = salary;

        // الحفظ في Firestore/localStorage + إعادة رسم كل الواجهات المرتبطة
        saveData();
        showEmployees();
        updateStats();
        if (State.currentView === "reports") renderReports();

        closeEditEmployeeModal();
    }


    function deleteStudentById(id) {
        const idx = State.students.findIndex(s => s.id === id);
        if (idx === -1) return;
        if (!confirm("هل أنت متأكد من حذف هذا الطالب؟")) return;
        State.students.splice(idx, 1);
        saveData();
        showStudents();
        updateStats();
        // تحديث قائمة الشعبة فوراً إن كانت معروضة
        if (!$("page-section-detail").hidden) showIntermediateStudents();
    }

    function markFeePaidById(id) {
        const student = State.students.find(s => s.id === id);
        if (!student) return;
        const cell = $("fee-cell-" + id);

        // عند الدفع: تاريخ بداية جديد + استحقاق جديد + إضافة دفعة لسجل الدفعات
        const apply = () => {
            const paidAt = Date.now();
            student.paymentStartDate = paidAt;
            student.paymentDueDate   = paidAt + THIRTY_DAYS_MS;
            if (!Array.isArray(student.paymentHistory)) student.paymentHistory = [];
            student.paymentHistory.push({
                paidAt: paidAt,
                amount: student.fee
            });
            saveData();
            showStudents();
            updateStats();
            // إذا كان البروفايل مفتوحاً لهذا الطالب، حدّثه
            if (activeProfileId === id) renderProfile();
        };

        if (cell) {
            cell.classList.add("paid-celebrate");
            setTimeout(apply, 500);
        } else {
            apply();
        }
    }

    function showStudents() {
        const table = $("studentsTable");
        if (!table) return;

        // تحديث شارة عدّاد الطلاب
        updateStudentsCountBadge();

        if (State.students.length === 0) {
            table.innerHTML = `<tr><td colspan="8" class="empty">لا يوجد طلاب حالياً</td></tr>`;
            cellCache.clear();
            return;
        }

        table.innerHTML = State.students.map((s, i) => {
            const behavior = typeof s.behavior === "number" ? s.behavior : 100;
            const status = getBehaviorStatus(behavior);
            return `
            <tr>
                <td>${i + 1}</td>
                <td><a class="student-name-link" data-action="profile" data-id="${escapeHtml(s.id)}">${escapeHtml(s.name)}</a></td>
                <td>${escapeHtml(s.age)}</td>
                <td>${escapeHtml(s.class)}</td>
                <td>${escapeHtml(s.section)}</td>
                <td>
                    <div class="fee-card active" id="fee-cell-${escapeHtml(s.id)}">
                        <span class="fee-amount">${escapeHtml(s.fee)} دينار</span>
                        <span class="fee-timer">جارٍ الحساب...</span>
                        <span class="fee-status">القسط ساري</span>
                        <button class="fee-paid-btn" data-action="paid" data-id="${escapeHtml(s.id)}">تم الدفع</button>
                    </div>
                </td>
                <td>
                    <div class="behavior-bar-wrap">
                        <div class="behavior-bar-meta">
                            <span class="behavior-status ${status.className}">${status.label}</span>
                            <span class="behavior-percent">${behavior}%</span>
                        </div>
                        <div class="behavior-bar">
                            <div class="behavior-bar-fill ${status.className}" style="width: ${behavior}%"></div>
                        </div>
                    </div>
                </td>
                <td>
                    <button class="edit-btn"   data-action="edit-student"   data-id="${escapeHtml(s.id)}">تعديل</button>
                    <button class="delete-btn" data-action="delete-student" data-id="${escapeHtml(s.id)}">حذف</button>
                </td>
            </tr>
            `;
        }).join("");

        // إعادة بناء كاش مراجع DOM ثم تحديث المؤقتات فوراً بقيم صحيحة
        rebuildCellCache();
        tickAllTimers();
    }


    /* ====================
     * إدارة الموظفين
     * ==================== */

    function addEmployee() {
        const name   = $("employeeName").value.trim();
        const job    = $("employeeJob").value.trim();
        const salary = $("employeeSalary").value.trim();

        if (!name || !job || !salary) {
            alert("الرجاء تعبئة جميع الحقول!");
            return;
        }

        const duplicate = State.employees.find(e => e.name === name);
        if (duplicate && !confirm(
            `يوجد موظف باسم "${name}" مسبقاً.\nهل تريد الإضافة على أي حال؟`
        )) return;

        State.employees.push({ id: uid(), name, job, salary });

        ["employeeName", "employeeJob", "employeeSalary"]
            .forEach(id => { $(id).value = ""; });

        saveData();
        showEmployees();
        updateStats();
    }

    function deleteEmployeeById(id) {
        const idx = State.employees.findIndex(e => e.id === id);
        if (idx === -1) return;
        if (!confirm("هل أنت متأكد من حذف هذا الموظف؟")) return;
        State.employees.splice(idx, 1);
        saveData();
        showEmployees();
        updateStats();
    }

    function showEmployees() {
        const table = $("employeesTable");
        if (!table) return;

        if (State.employees.length === 0) {
            table.innerHTML = `<tr><td colspan="5" class="empty">لا يوجد موظفون حالياً</td></tr>`;
            return;
        }

        table.innerHTML = State.employees.map((e, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>${escapeHtml(e.name)}</td>
                <td>${escapeHtml(e.job)}</td>
                <td><span class="salary-badge">$${escapeHtml(e.salary)}</span></td>
                <td>
                    <button class="edit-btn"   data-action="edit-employee"   data-id="${escapeHtml(e.id)}">تعديل</button>
                    <button class="delete-btn" data-action="delete-employee" data-id="${escapeHtml(e.id)}">حذف</button>
                </td>
            </tr>
        `).join("");
    }


    /* ====================
     * المراحل والشعب
     * ==================== */

    function showSectionsMenu(gradeName) {
        if (gradeName) State.currentGrade = gradeName;
        if (State.currentGrade) setText("grade-title", State.currentGrade);
        showPage("page-sections");
    }

    function openSection(sectionName) {
        if (!State.currentGrade) return;
        State.currentSection = sectionName;
        setText("section-title", State.currentGrade + " - شعبة " + sectionName);
        showPage("page-section-detail");
        showIntermediateStudents();
    }

    /** فتح المودال الرئيسي مع تعبئة الصف والشعبة من السياق الحالي */
    function openAddStudentModalForSection() {
        openAddStudentModal();
        // ملء حقلَي الصف والشعبة تلقائياً من السياق
        if (State.currentGrade)   $("studentClass").value   = State.currentGrade;
        if (State.currentSection) $("studentSection").value = State.currentSection;
        // التركيز على حقل الاسم بدلاً من الصف
        setTimeout(() => $("studentName")?.focus(), 60);
    }

    /** عرض طلاب الشعبة الحالية: يُرشّح من State.students بالصف والشعبة */
    function showIntermediateStudents() {
        const table = $("intermediateTable");
        if (!table) return;

        // المنطق المطلوب: filter() ديناميكي مع تطبيع ذكي للنصوص العربية
        // يتسامح مع: "ألف" vs "أ"، فراغات إضافية، همزات/تاء مربوطة، إلخ.
        const selectedGrade   = State.currentGrade;
        const selectedSection = State.currentSection;
        const filtered = State.students.filter(student =>
            gradeMatches(getGrade(student), selectedGrade) &&
            sectionMatches(student.section, selectedSection)
        );

        // تحديث شارة العدّاد
        const badge = $("intermediateCountBadge");
        if (badge) {
            const n = filtered.length;
            badge.textContent = n === 0 ? "لا يوجد"
                              : n === 1 ? "طالب واحد"
                              : n === 2 ? "طالبان"
                              : n <= 10 ? n + " طلاب"
                              :           n + " طالب";
        }

        if (filtered.length === 0) {
            table.innerHTML = `<tr><td colspan="6" class="empty">لا يوجد طلاب في هذه الشعبة</td></tr>`;
            return;
        }

        table.innerHTML = filtered.map((s, i) => {
            const behavior = typeof s.behavior === "number" ? s.behavior : 100;
            const status   = getBehaviorStatus(behavior);
            return `
            <tr>
                <td>${i + 1}</td>
                <td><a class="student-name-link" data-action="profile" data-id="${escapeHtml(s.id)}">${escapeHtml(s.name)}</a></td>
                <td>${escapeHtml(s.age || "—")}</td>
                <td>${escapeHtml(s.fee || "0")} دينار</td>
                <td>
                    <div class="behavior-bar-wrap">
                        <div class="behavior-bar-meta">
                            <span class="behavior-status ${status.className}">${status.label}</span>
                            <span class="behavior-percent">${behavior}%</span>
                        </div>
                        <div class="behavior-bar">
                            <div class="behavior-bar-fill ${status.className}" style="width: ${behavior}%"></div>
                        </div>
                    </div>
                </td>
                <td>
                    <button class="edit-btn"   data-action="edit-student"   data-id="${escapeHtml(s.id)}">تعديل</button>
                    <button class="delete-btn" data-action="delete-student" data-id="${escapeHtml(s.id)}">حذف</button>
                </td>
            </tr>
            `;
        }).join("");
    }


    /* ====================
     * التنقل بين الصفحات والعروض
     * ==================== */

    function showPage(pageId) {
        $$(".page").forEach(p => { p.hidden = true; });
        const page = $(pageId);
        if (page) page.hidden = false;
    }

    function setView(viewName) {
        State.currentView = viewName;
        $$(".view").forEach(el => { el.hidden = el.dataset.view !== viewName; });
        $$(".nav-item").forEach(item => {
            item.classList.toggle("active", item.dataset.view === viewName);
        });
        showPage("page-main");
        if (viewName === "payments") renderOverdueList();
        if (viewName === "reports")  renderReports();
        updateStats();
        if (window.innerWidth <= SIDEBAR_BREAK) closeSidebar();
    }

    function backToClasses()  { showPage("page-main"); setView("classes"); }
    function backFromDetail() { State.currentGrade ? showSectionsMenu() : backToClasses(); }


    /* ====================
     * الشريط الجانبي
     * ==================== */

    function toggleSidebar() {
        const sidebar = $("sidebar");
        const backdrop = $("sidebarBackdrop");
        if (!sidebar || !backdrop) return;
        if (window.innerWidth <= SIDEBAR_BREAK) {
            const open = sidebar.classList.toggle("open");
            backdrop.classList.toggle("show", open);
        } else {
            sidebar.classList.toggle("collapsed");
        }
    }

    function closeSidebar() {
        const sidebar = $("sidebar");
        const backdrop = $("sidebarBackdrop");
        if (sidebar)  sidebar.classList.remove("open");
        if (backdrop) backdrop.classList.remove("show");
    }


    /* ====================
     * الإحصاءات والتقارير
     * ==================== */

    function updateStats() {
        // المرجع الوحيد الآن: State.students (الترحيل ضمّ كل البيانات هنا)
        const totalStudents = State.students.length;

        setText("statStudents",  totalStudents);
        setText("statEmployees", State.employees.length);

        const totalRevenue = State.students.reduce(
            (sum, s) => sum + (parseInt(s.fee, 10) || 0), 0);
        setText("statRevenue",  formatNumber(totalRevenue));
        setText("statRevenue2", formatNumber(totalRevenue));

        const now = Date.now();
        const overdue = State.students.filter(s => (s.paymentDueDate || 0) - now <= 0).length;
        setText("statOverdue",  overdue);
        setText("statOverdue2", overdue);
        setText("statActive",   State.students.length - overdue);

        const avg = State.students.length
            ? Math.round(totalRevenue / State.students.length) : 0;
        setText("statAverage", formatNumber(avg));
    }

    function renderOverdueList() {
        const container = $("overdueList");
        if (!container) return;
        const now = Date.now();
        const overdue = State.students.filter(s => (s.paymentDueDate || 0) - now <= 0);

        if (overdue.length === 0) {
            container.innerHTML = `<p class="empty">لا يوجد متأخرون حالياً</p>`;
            return;
        }
        container.innerHTML = overdue.map(s => `
            <div class="overdue-item">
                <span>${escapeHtml(s.name)} - ${escapeHtml(s.class)} ${escapeHtml(s.section)}</span>
                <span class="overdue-fee">${escapeHtml(s.fee)} دينار</span>
            </div>
        `).join("");
    }

    function renderReports() {
        const dist = $("reportsDistribution");
        if (dist) {
            // الحساب الديناميكي من State.students مباشرةً (مصدر الحقيقة الوحيد)
            const KNOWN_GRADES = ["الأول المتوسط", "الثاني المتوسط", "الثالث المتوسط"];
            const rows = KNOWN_GRADES.map(grade => {
                const count = State.students.filter(s => gradeMatches(getGrade(s), grade)).length;
                return `<div class="row"><span>${escapeHtml(grade)}</span><strong>${count} طالب</strong></div>`;
            });
            // طلاب بصفوف غير معروفة (مكتوبة يدوياً في حقل "الصف")
            const otherCount = State.students.filter(s => {
                const g = getGrade(s);
                return !KNOWN_GRADES.some(kg => gradeMatches(g, kg));
            }).length;
            if (otherCount > 0) {
                rows.push(`<div class="row"><span>صفوف أخرى</span><strong>${otherCount} طالب</strong></div>`);
            }
            rows.push(`<div class="row"><span>الإجمالي</span><strong>${State.students.length} طالب</strong></div>`);
            dist.innerHTML = rows.join("");
        }
        const totalSalaries = State.employees.reduce((s, e) => s + (parseInt(e.salary, 10) || 0), 0);
        const totalFees = State.students.reduce((s, st) => s + (parseInt(st.fee, 10) || 0), 0);
        setText("reportSalaries", "$" + formatNumber(totalSalaries));
        setText("reportFees",     formatNumber(totalFees) + " دينار");
        setText("reportNet",      formatNumber(totalFees) + " دينار - $" + formatNumber(totalSalaries));
    }


    /* ====================
     * إعادة تعيين كل البيانات
     * ==================== */

    function resetAllData() {
        if (!confirm("هل أنت متأكد من حذف كل البيانات؟ لا يمكن التراجع.")) return;
        State.students       = [];
        State.employees      = [];
        State.grades         = createInitialGrades();
        State.currentGrade   = null;
        State.currentSection = null;
        saveData(); // تفريغ الجدول في D1 عبر POST /api/students/sync
        showStudents();
        showEmployees();
        updateStats();
        alert("تم حذف كل البيانات بنجاح.");
    }


    /* ====================
     * نظام بروفايل الطالب (Modal)
     * ==================== */

    let activeProfileId       = null;
    let profileEditMode       = false;
    let notesSaveTimer        = null;
    let behaviorNotesSaveTimer = null;

    /** تحديث شارة عدّاد عدد الطلاب الرئيسيين */
    function updateStudentsCountBadge() {
        const badge = $("studentsCountBadge");
        if (!badge) return;
        const n = State.students.length;
        // استخدام تصريف مناسب: طالب / طالبان / طلاب
        let label;
        if (n === 0)      label = "لا يوجد طلاب";
        else if (n === 1) label = "طالب واحد";
        else if (n === 2) label = "طالبان";
        else if (n <= 10) label = n + " طلاب";
        else              label = n + " طالب";
        badge.textContent = label;
    }

    /** تحديد حالة السلوك بناءً على النسبة (يعيد label + className للون) */
    function getBehaviorStatus(score) {
        if (score >= 90) return { label: "ممتاز",        className: "excellent" };
        if (score >= 70) return { label: "جيد",          className: "good" };
        if (score >= 50) return { label: "تحذير",        className: "warning" };
        return                  { label: "سلوك ضعيف",   className: "poor" };
    }

    function openStudentProfile(id) {
        const s = State.students.find(x => x.id === id);
        if (!s) return;
        activeProfileId = id;
        profileEditMode = false;

        // ضمان وجود الحقول الإضافية حتى للبيانات القديمة
        if (typeof s.photo  !== "string") s.photo = "";
        if (typeof s.notes  !== "string") s.notes = "";
        if (!s.attendance || typeof s.attendance !== "object") {
            s.attendance = { present: 0, absent: 0 };
        }
        if (!Array.isArray(s.paymentHistory)) s.paymentHistory = [];
        if (typeof s.behavior !== "number") s.behavior = 100;
        if (typeof s.behaviorNotes !== "string") s.behaviorNotes = "";

        renderProfile();

        const modal = $("studentProfileModal");
        if (modal) modal.hidden = false;
        document.body.classList.add("modal-open");
    }

    function closeStudentProfile() {
        const modal = $("studentProfileModal");
        if (modal) modal.hidden = true;
        document.body.classList.remove("modal-open");
        activeProfileId = null;
        profileEditMode = false;
    }

    function renderProfile() {
        const s = State.students.find(x => x.id === activeProfileId);
        if (!s) { closeStudentProfile(); return; }

        // الصورة الشخصية: إذا كانت هناك صورة، نعرضها كخلفية، وإلا حرف من الاسم
        const avatar = $("profileAvatar");
        if (avatar) {
            if (s.photo && s.photo.startsWith("data:image/")) {
                avatar.style.backgroundImage = `url("${s.photo}")`;
                avatar.textContent = "";
            } else {
                avatar.style.backgroundImage = "";
                avatar.textContent = (s.name || "?").charAt(0);
            }
        }

        // الاسم والمعلومات السريعة
        setText("profileName", s.name);
        setText("profileMeta", `${s.class} - شعبة ${s.section}`);

        // المعلومات الشخصية (display أو edit حسب الوضع)
        renderProfileInfoGrid(s);

        // بطاقة القسط (سريعة - تعرض الحالة الحالية فقط)
        renderProfilePaymentCard(s);

        // الحضور
        renderAttendance(s);

        // تقييم السلوك
        renderBehavior(s);

        // الملاحظات
        const notesEl = $("profileNotes");
        if (notesEl && notesEl.value !== s.notes) notesEl.value = s.notes;

        // سجل الدفعات
        renderPaymentHistory(s);

        // أزرار الإجراءات
        renderProfileActions();
    }

    function renderProfileInfoGrid(s) {
        const grid = $("profileInfoGrid");
        if (!grid) return;

        const fields = [
            { key: "name",    label: "الاسم",         value: s.name },
            { key: "age",     label: "العمر",         value: s.age + (profileEditMode ? "" : " سنة") },
            { key: "class",   label: "الصف",          value: s.class },
            { key: "section", label: "الشعبة",        value: s.section },
            { key: "fee",     label: "القسط الشهري", value: s.fee + (profileEditMode ? "" : " دينار") }
        ];

        if (profileEditMode) {
            grid.innerHTML = fields.map(f => `
                <div class="profile-field">
                    <label>${f.label}</label>
                    <input type="text" id="edit-${f.key}" value="${escapeHtml(profileEditMode ? s[f.key] : f.value)}">
                </div>
            `).join("");
        } else {
            grid.innerHTML = fields.map(f => `
                <div class="profile-field">
                    <label>${f.label}</label>
                    <span>${escapeHtml(f.value)}</span>
                </div>
            `).join("");
        }
    }

    function renderProfilePaymentCard(s) {
        const card = $("profilePaymentCard");
        if (!card) return;
        const t = formatRemaining((s.paymentDueDate || 0) - Date.now());
        if (t.expired) {
            card.innerHTML = `
                <div class="fee-card expired">
                    <span class="fee-amount">${escapeHtml(s.fee)} دينار</span>
                    <span class="fee-timer">${ARABIC_ZERO_TIME}</span>
                    <span class="fee-status">يرجى الدفع</span>
                </div>
            `;
        } else {
            const text = formatRemainingArabic(t);
            card.innerHTML = `
                <div class="fee-card active">
                    <span class="fee-amount">${escapeHtml(s.fee)} دينار</span>
                    <span class="fee-timer">${text}</span>
                    <span class="fee-status">القسط ساري</span>
                </div>
            `;
        }
    }

    function renderAttendance(s) {
        const total = (s.attendance.present || 0) + (s.attendance.absent || 0);
        const pct = total ? Math.round((s.attendance.present / total) * 100) : 0;
        setText("profileAttendance", pct + "%");
        setText("profilePresent", s.attendance.present);
        setText("profileAbsent",  s.attendance.absent);
        const circle = $("attendanceCircle");
        if (circle) circle.style.setProperty("--p", pct + "%");
    }

    /** عرض شريط السلوك ونص الحالة وملاحظات المعلم */
    function renderBehavior(s) {
        const score = typeof s.behavior === "number" ? s.behavior : 100;
        const status = getBehaviorStatus(score);

        // النسبة المئوية
        setText("profileBehaviorPercent", score + "%");

        // شارة الحالة (تحديث اللون والنص)
        const statusEl = $("profileBehaviorStatus");
        if (statusEl) {
            statusEl.textContent = status.label;
            statusEl.className = "behavior-status " + status.className;
        }

        // قضيب التعبئة
        const fill = $("profileBehaviorFill");
        if (fill) {
            fill.style.width = score + "%";
            fill.className = "behavior-bar-fill " + status.className;
        }

        // ملاحظات المعلم عن السلوك
        const notesEl = $("profileBehaviorNotes");
        if (notesEl && notesEl.value !== s.behaviorNotes) {
            notesEl.value = s.behaviorNotes;
        }
    }

    /** تغيير قيمة السلوك بدلتا (موجبة أو سالبة) مع تثبيت الحدود [0, 100] */
    function changeBehavior(delta) {
        const s = State.students.find(x => x.id === activeProfileId);
        if (!s) return;
        const current = typeof s.behavior === "number" ? s.behavior : 100;
        const next = Math.max(0, Math.min(100, current + delta));
        if (next === current) return;
        s.behavior = next;
        saveData();
        renderBehavior(s);
        // تحديث صف الجدول الخلفي ليبقى متزامناً
        showStudents();
    }

    function renderPaymentHistory(s) {
        const hist = $("profileHistory");
        if (!hist) return;
        if (!s.paymentHistory.length) {
            hist.innerHTML = `<p class="empty">لا توجد دفعات سابقة</p>`;
            return;
        }
        hist.innerHTML = s.paymentHistory
            .slice()
            .reverse()
            .map(h => `
                <div class="history-item">
                    <span class="history-date">${formatDateTime(h.paidAt)}</span>
                    <span class="history-amount">${escapeHtml(String(h.amount))} دينار</span>
                </div>
            `).join("");
    }

    function formatDateTime(timestamp) {
        try {
            const d = new Date(timestamp);
            const date = d.toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });
            const time = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
            return `${date} - ${time}`;
        } catch (e) {
            return new Date(timestamp).toString();
        }
    }

    function renderProfileActions() {
        const footer = $("profileActions");
        if (!footer) return;
        if (profileEditMode) {
            footer.innerHTML = `
                <button class="profile-btn-paid"   data-action="save-edit">حفظ</button>
                <button class="profile-btn-cancel" data-action="cancel-edit">إلغاء</button>
                <button class="profile-btn-delete" data-action="delete-from-profile">حذف</button>
            `;
        } else {
            footer.innerHTML = `
                <button class="profile-btn-edit"   data-action="enter-edit">تعديل</button>
                <button class="profile-btn-paid"   data-action="paid-from-profile">تم الدفع</button>
                <button class="profile-btn-delete" data-action="delete-from-profile">حذف</button>
            `;
        }
    }

    /* ===== أوامر البروفايل ===== */

    function enterProfileEditMode() {
        profileEditMode = true;
        renderProfile();
    }

    function saveProfileEdits() {
        const s = State.students.find(x => x.id === activeProfileId);
        if (!s) return;
        const newName    = $("edit-name").value.trim();
        const newAge     = $("edit-age").value.trim();
        const newClass   = $("edit-class").value.trim();
        const newSection = $("edit-section").value.trim();
        const newFee     = $("edit-fee").value.trim();
        if (!newName || !newAge || !newClass || !newSection || !newFee) {
            alert("الرجاء تعبئة جميع الحقول!");
            return;
        }
        s.name    = newName;
        s.age     = newAge;
        s.grade   = newClass;     // الحقل الجديد
        s.class   = newClass;     // التوافق مع الكود القديم
        s.section = newSection;
        s.fee     = newFee;
        profileEditMode = false;
        saveData();
        showStudents();
        updateStats();
        renderProfile();
    }

    function cancelProfileEdits() {
        profileEditMode = false;
        renderProfile();
    }

    function deleteFromProfile() {
        const id = activeProfileId;
        if (!id) return;
        // نُغلق ثم نحذف ليبدو الإجراء سلساً
        deleteStudentById(id);
        if (!State.students.find(x => x.id === id)) closeStudentProfile();
    }

    function paidFromProfile() {
        if (activeProfileId) markFeePaidById(activeProfileId);
    }

    function markPresent() {
        const s = State.students.find(x => x.id === activeProfileId);
        if (!s) return;
        s.attendance.present = (s.attendance.present || 0) + 1;
        saveData();
        renderAttendance(s);
    }

    function markAbsent() {
        const s = State.students.find(x => x.id === activeProfileId);
        if (!s) return;
        s.attendance.absent = (s.attendance.absent || 0) + 1;
        saveData();
        renderAttendance(s);
    }

    /** تصفير عدّاد الحضور والغياب لطالب البروفايل المفتوح */
    function resetAttendance() {
        const s = State.students.find(x => x.id === activeProfileId);
        if (!s) return;
        if (!confirm("هل أنت متأكد من تصفير الحضور والغياب لهذا الطالب؟")) return;
        s.attendance = { present: 0, absent: 0 };
        saveData();
        renderAttendance(s);
    }

    /* ===== الملاحظات (حفظ بتأخير قصير) ===== */
    function bindNotesAutoSave() {
        const notesEl = $("profileNotes");
        if (notesEl) {
            notesEl.addEventListener("input", e => {
                clearTimeout(notesSaveTimer);
                notesSaveTimer = setTimeout(() => {
                    const s = State.students.find(x => x.id === activeProfileId);
                    if (!s) return;
                    s.notes = e.target.value;
                    saveData();
                    const savedEl = $("notesSaved");
                    if (savedEl) {
                        savedEl.hidden = false;
                        setTimeout(() => { savedEl.hidden = true; }, 1500);
                    }
                }, 400);
            });
        }

        // حفظ تلقائي مماثل لملاحظات السلوك
        const behaviorNotesEl = $("profileBehaviorNotes");
        if (behaviorNotesEl) {
            behaviorNotesEl.addEventListener("input", e => {
                clearTimeout(behaviorNotesSaveTimer);
                behaviorNotesSaveTimer = setTimeout(() => {
                    const s = State.students.find(x => x.id === activeProfileId);
                    if (!s) return;
                    s.behaviorNotes = e.target.value;
                    saveData();
                }, 400);
            });
        }
    }

    /* ===== رفع/تغيير الصورة الشخصية ===== */
    function bindPhotoUpload() {
        const input = $("profilePhotoInput");
        if (!input) return;
        input.addEventListener("change", async e => {
            const file = e.target.files && e.target.files[0];
            if (!file || !activeProfileId) return;
            if (!file.type.startsWith("image/")) {
                alert("يرجى اختيار ملف صورة");
                return;
            }
            try {
                const dataUrl = await readAndResizeImage(file, 320);
                const s = State.students.find(x => x.id === activeProfileId);
                if (!s) return;
                s.photo = dataUrl;
                saveData();
                renderProfile();
            } catch (err) {
                alert("تعذّر تحميل الصورة: " + err.message);
            } finally {
                input.value = ""; // إعادة تعيين حتى يقبل نفس الملف لاحقاً
            }
        });
    }

    /** تصغير الصورة عبر canvas لتوفير حجم localStorage */
    function readAndResizeImage(file, maxSize) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error("فشل قراءة الملف"));
            reader.onload = ev => {
                const img = new Image();
                img.onload = () => {
                    const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
                    const w = Math.round(img.width  * scale);
                    const h = Math.round(img.height * scale);
                    const canvas = document.createElement("canvas");
                    canvas.width = w; canvas.height = h;
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL("image/jpeg", 0.85));
                };
                img.onerror = () => reject(new Error("الصورة غير صالحة"));
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    /* مزامنة المؤقت داخل البروفايل أيضاً عند tick */
    function tickProfileTimer() {
        if (!activeProfileId) return;
        const s = State.students.find(x => x.id === activeProfileId);
        if (s) renderProfilePaymentCard(s);
    }


    /* ====================
     * تفويض الأحداث (مستمع واحد فقط على body)
     * ==================== */

    function bindGlobalEvents() {
        document.body.addEventListener("click", e => {
            const target = e.target.closest("[data-action]");
            if (!target) return;
            const action = target.dataset.action;
            const id = target.dataset.id;
            switch (action) {
                case "paid":                markFeePaidById(id);                break;
                case "edit-student":        openEditStudentModal(id);           break;
                case "edit-employee":       openEditEmployeeModal(id);          break;
                case "delete-student":      deleteStudentById(id);              break;
                case "delete-employee":     deleteEmployeeById(id);             break;
                // delete-intermediate قديم - الحذف يُعالَج عبر delete-student الآن
                // أكشنات البروفايل
                case "profile":             openStudentProfile(id);             break;
                case "enter-edit":          enterProfileEditMode();             break;
                case "save-edit":           saveProfileEdits();                 break;
                case "cancel-edit":         cancelProfileEdits();               break;
                case "paid-from-profile":   paidFromProfile();                  break;
                case "delete-from-profile": deleteFromProfile();                break;
                // أزرار السلوك (+/-)
                case "behavior-up":         changeBehavior( parseInt(target.dataset.amount, 10) || 0); break;
                case "behavior-down":       changeBehavior(-parseInt(target.dataset.amount, 10) || 0); break;
            }
        });

        window.addEventListener("resize", () => {
            if (window.innerWidth > SIDEBAR_BREAK) closeSidebar();
        });

        // إغلاق أي مودال مفتوح بمفتاح Escape
        document.addEventListener("keydown", e => {
            if (e.key !== "Escape") return;
            if (activeProfileId) {
                closeStudentProfile();
            } else if (!$("editStudentModal").hidden) {
                closeEditStudentModal();
            } else if (!$("editEmployeeModal").hidden) {
                closeEditEmployeeModal();
            } else if (!$("addStudentModal").hidden) {
                closeAddStudentModal();
            }
        });

        // الحفظ التلقائي للملاحظات + رفع الصور
        bindNotesAutoSave();
        bindPhotoUpload();

        // تحديث شارة قيمة السلوك عند تحريك الشريط في نافذة التعديل
        const behaviorSlider = $("editStudentBehavior");
        if (behaviorSlider) {
            behaviorSlider.addEventListener("input", e => {
                _refreshEditBehaviorBadge(e.target.value);
            });
        }
    }


    /* ====================
     * كشف الدوال للاستخدام من onclick في HTML
     * ==================== */

    Object.assign(window, {
        addStudent,
        addEmployee,
        showSectionsMenu,
        openSection,
        setView,
        showPage,
        backToClasses,
        backFromDetail,
        toggleSidebar,
        closeSidebar,
        resetAllData,
        // البروفايل
        openStudentProfile,
        closeStudentProfile,
        markPresent,
        markAbsent,
        resetAttendance,
        // نافذة إضافة طالب
        openAddStudentModal,
        closeAddStudentModal,
        openEditStudentModal,
        closeEditStudentModal,
        saveEditStudent,
        openEditEmployeeModal,
        closeEditEmployeeModal,
        saveEditEmployee,
        openAddStudentModalForSection,
        __State: State
    });


    /* ====================
     * التهيئة عند تحميل الصفحة
     * ==================== */

    async function init() {
        bindGlobalEvents();
        setView("dashboard");

        // تحميل البيانات من Firestore (أو localStorage احتياطاً)
        try {
            await loadData();
        } catch (e) {
            console.warn("تعذّر تحميل البيانات — نواصل بحالة فارغة", e);
        }

        showStudents();
        showEmployees();
        updateStats();

        // تفعيل المزامنة الفورية بين الأجهزة (onSnapshot)
        subscribeToRealtime();

        setInterval(() => {
            tickAllTimers();
            tickProfileTimer();
        }, TIMER_TICK_MS);
        setInterval(updateStats, STATS_TICK_MS);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();


/* ============================================================
 * تأثير البطاقة المائلة (Vanilla port من React Bits TiltedCard)
 * يعمل على أي عنصر له data-tilt
 *   data-tilt-amp   = شدّة الميل بالدرجات (افتراضي 12)
 *   data-tilt-scale = نسبة التكبير عند التحويم (افتراضي 1.04)
 * ============================================================ */
(function () {
    "use strict";

    // تعطيل التأثير على الأجهزة التي تفضّل تقليل الحركة أو الأجهزة اللمسية
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTouchOnly  = window.matchMedia("(hover: none)").matches;
    if (reduceMotion || isTouchOnly) return;

    /** ربط معالج الميل على عنصر واحد */
    function attachTilt(el) {
        const amp   = parseFloat(el.dataset.tiltAmp)   || 12;
        const scale = parseFloat(el.dataset.tiltScale) || 1.04;
        let raf = 0;
        let pending = null;

        function flush() {
            raf = 0;
            if (!pending) return;
            el.style.setProperty("--tilt-rx", pending.rx + "deg");
            el.style.setProperty("--tilt-ry", pending.ry + "deg");
        }

        function onMove(e) {
            const rect = el.getBoundingClientRect();
            const ox = e.clientX - rect.left - rect.width  / 2;
            const oy = e.clientY - rect.top  - rect.height / 2;
            // RTL: نعكس Y لتبدو حركة الميل طبيعية
            const rx = (oy / (rect.height / 2)) * -amp;
            const ry = (ox / (rect.width  / 2)) *  amp;
            pending = { rx, ry };
            if (!raf) raf = requestAnimationFrame(flush);
        }

        function onEnter() {
            el.classList.add("tilt-active");
            el.style.setProperty("--tilt-s", scale);
        }

        function onLeave() {
            // إعادة القيم للحالة الافتراضية مع انتقال ناعم
            el.style.setProperty("--tilt-rx", "0deg");
            el.style.setProperty("--tilt-ry", "0deg");
            el.style.setProperty("--tilt-s", "1");
            // إزالة الكلاس بعد اكتمال انتقال الرجوع
            setTimeout(() => el.classList.remove("tilt-active"), 450);
        }

        el.addEventListener("mousemove",  onMove);
        el.addEventListener("mouseenter", onEnter);
        el.addEventListener("mouseleave", onLeave);
    }

    function init() {
        document.querySelectorAll("[data-tilt]").forEach(attachTilt);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();


/* ============================================================
 * StaggeredMenu (Vanilla port من React Bits)
 * يستخدم GSAP لطبقات متتالية + تتسرّب العناصر
 * ============================================================ */
(function () {
    "use strict";
    if (typeof gsap === "undefined") {
        console.warn("GSAP غير مُحمَّل - تم تخطّي القائمة المتدرّجة");
        return;
    }

    const wrapper   = document.getElementById("smWrapper");
    const panel     = document.getElementById("smPanel");
    const toggleBtn = document.getElementById("smToggle");
    const triggerText = document.getElementById("smTriggerText");
    if (!wrapper || !panel || !toggleBtn) return;

    const prelayers = Array.from(wrapper.querySelectorAll(".sm-prelayer"));
    const position  = wrapper.dataset.position || "right";
    const offscreen = position === "left" ? -100 : 100;

    let isOpen = false;
    let busy   = false;
    let openTl = null;
    let closeTween = null;

    /** حالة بداية: اللوحة والطبقات خارج الشاشة */
    function setupInitialState() {
        gsap.set([panel, ...prelayers], { xPercent: offscreen, opacity: 1 });
        const itemEls = panel.querySelectorAll(".sm-panel-itemLabel");
        if (itemEls.length) gsap.set(itemEls, { yPercent: 140, rotate: 10 });
        const numberEls = panel.querySelectorAll(".sm-panel-list[data-numbering] .sm-panel-item");
        if (numberEls.length) gsap.set(numberEls, { "--sm-num-opacity": 0 });
    }

    /** بناء timeline الفتح: طبقات → لوحة → عناصر → أرقام */
    function buildOpenTimeline() {
        if (openTl) openTl.kill();
        if (closeTween) closeTween.kill();

        const itemEls   = Array.from(panel.querySelectorAll(".sm-panel-itemLabel"));
        const numberEls = Array.from(panel.querySelectorAll(".sm-panel-list[data-numbering] .sm-panel-item"));

        if (itemEls.length)   gsap.set(itemEls,   { yPercent: 140, rotate: 10 });
        if (numberEls.length) gsap.set(numberEls, { "--sm-num-opacity": 0 });

        const tl = gsap.timeline({ paused: true });

        // 1) الطبقات الملوّنة تتسرّب أولاً
        prelayers.forEach((el, i) => {
            tl.fromTo(el,
                { xPercent: offscreen },
                { xPercent: 0, duration: 0.5, ease: "power4.out" },
                i * 0.07
            );
        });

        // 2) اللوحة الرئيسية
        const lastTime = prelayers.length ? (prelayers.length - 1) * 0.07 : 0;
        const panelStart = lastTime + (prelayers.length ? 0.08 : 0);
        const panelDur = 0.65;
        tl.fromTo(panel,
            { xPercent: offscreen },
            { xPercent: 0, duration: panelDur, ease: "power4.out" },
            panelStart
        );

        // 3) العناصر تطلع من الأسفل
        if (itemEls.length) {
            const itemsStart = panelStart + panelDur * 0.15;
            tl.to(itemEls, {
                yPercent: 0,
                rotate: 0,
                duration: 1,
                ease: "power4.out",
                stagger: { each: 0.1, from: "start" }
            }, itemsStart);

            // 4) الأرقام الترتيبية تظهر تدريجياً
            if (numberEls.length) {
                tl.to(numberEls, {
                    duration: 0.6,
                    ease: "power2.out",
                    "--sm-num-opacity": 1,
                    stagger: { each: 0.08 }
                }, itemsStart + 0.1);
            }
        }

        return tl;
    }

    function playOpen() {
        if (busy) return;
        busy = true;
        openTl = buildOpenTimeline();
        openTl.eventCallback("onComplete", () => { busy = false; });
        openTl.play(0);
    }

    function playClose() {
        if (openTl) { openTl.kill(); openTl = null; }
        if (closeTween) closeTween.kill();

        closeTween = gsap.to([...prelayers, panel], {
            xPercent: offscreen,
            duration: 0.32,
            ease: "power3.in",
            overwrite: "auto",
            onComplete: () => {
                const itemEls = panel.querySelectorAll(".sm-panel-itemLabel");
                if (itemEls.length) gsap.set(itemEls, { yPercent: 140, rotate: 10 });
                const numberEls = panel.querySelectorAll(".sm-panel-list[data-numbering] .sm-panel-item");
                if (numberEls.length) gsap.set(numberEls, { "--sm-num-opacity": 0 });
                busy = false;
            }
        });
    }

    function setOpen(state) {
        if (state === isOpen) return;
        isOpen = state;
        if (state) {
            wrapper.dataset.open = "true";
            toggleBtn.classList.add("sm-toggle-active");
            toggleBtn.setAttribute("aria-expanded", "true");
            panel.setAttribute("aria-hidden", "false");
            if (triggerText) triggerText.textContent = "إغلاق";
            playOpen();
        } else {
            delete wrapper.dataset.open;
            toggleBtn.classList.remove("sm-toggle-active");
            toggleBtn.setAttribute("aria-expanded", "false");
            panel.setAttribute("aria-hidden", "true");
            if (triggerText) triggerText.textContent = "قائمة";
            playClose();
        }
    }

    function close() { setOpen(false); }
    function toggle() { setOpen(!isOpen); }

    // التهيئة
    setupInitialState();

    // النقر على زر التشغيل
    toggleBtn.addEventListener("click", toggle);

    // النقر على عنصر القائمة → ينقّل العرض ويُغلق القائمة
    panel.querySelectorAll(".sm-panel-item[data-view]").forEach(item => {
        item.addEventListener("click", e => {
            e.preventDefault();
            const view = item.dataset.view;
            if (view && typeof window.setView === "function") {
                window.setView(view);
            }
            close();
        });
    });

    // النقر خارج اللوحة يُغلقها
    document.addEventListener("mousedown", e => {
        if (!isOpen) return;
        if (panel.contains(e.target) || toggleBtn.contains(e.target)) return;
        close();
    });

    // Escape يُغلق
    document.addEventListener("keydown", e => {
        if (e.key === "Escape" && isOpen) close();
    });
})();
