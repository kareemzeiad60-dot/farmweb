// More Arabic text: dashboard shortcuts, empty states, form buttons and generic "a · b" lines.
Object.assign(window.FIELDWISE_AR.texts, {
  "SHORTCUTS": "اختصارات", "Common tasks": "مهام شائعة", "About & policies": "حول التطبيق والسياسات",
  "Add a field": "إضافة حقل", "Register livestock": "تسجيل ثروة حيوانية", "Log a transaction": "تسجيل معاملة", "Record income or spending": "سجّل إيرادًا أو مصروفًا",
  "Inspect a hive": "فحص خلية", "Save a colony check-up": "احفظ فحص طائفة", "Plan leave": "تخطيط إجازة", "Manage team availability": "إدارة توفر الفريق",
  "＋ New task": "＋ مهمة جديدة", "GET STARTED": "ابدأ من هنا", "No Records Found": "لا توجد سجلات",
  "Your records are saved in this browser only.": "سجلاتك محفوظة في هذا المتصفح فقط.",
  "A file keeps your farm safe if the browser's data is cleared or you change computers.": "الملف يحفظ مزرعتك إذا مُسحت بيانات المتصفح أو غيّرت الجهاز.",
  "/ NEW": "/ جديد", "/ EDIT": "/ تعديل", "hours": "ساعات", "hours/week": "ساعات/أسبوع",
  "＋ Add {}": "＋ إضافة {1|bare}", "Add {}": "إضافة {1|bare}", "Create {}": "إنشاء {1|bare}", "No {} Yet": "لا توجد سجلات في {1} بعد",
  "Create your first {} to start building this section.": "أنشئ أول {1|bare} لبدء بناء هذا القسم.",
  "{} · {}": "{1} · {2}", "{} / {}": "{1} / {2}",
});

// ---- Reminders ----
(() => {
  const { texts, patterns, days } = window.FIELDWISE_AR;
  Object.assign(texts, {
    "Reminders": "التذكيرات", "REMINDERS": "التذكيرات", "Needs your attention": "تحتاج إلى اهتمامك", "See all": "عرض الكل", "Coming up": "قادمة",
    "overdue": "متأخرة", "due today": "مستحقة اليوم", "coming up": "قادمة",
    "You are all caught up": "لا شيء متأخر",
    "Nothing is overdue or due soon. Task due dates, equipment services, warranties, expected harvests and planting seasons appear here.": "لا يوجد شيء متأخر أو مستحق قريبًا. تظهر هنا مواعيد المهام وصيانة المعدات والضمانات والحصاد المتوقع ومواسم الزراعة.",
    "What is overdue or coming up in {}.": "ما هو متأخر أو قادم في {1}.",
    "How you are reminded": "طريقة التذكير", "Look ahead": "التذكير مسبقًا بـ", "Show a notification on this device": "إظهار إشعار على هذا الجهاز",
    "This browser does not support notifications.": "هذا المتصفح لا يدعم الإشعارات.",
    "Notifications are blocked for this site. Allow them in the browser's site settings.": "الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات الموقع في المتصفح.",
    "You get one summary a day while Fieldwise is open. Reminders also show here and on the dashboard.": "تصلك رسالة ملخص واحدة يوميًا أثناء فتح فيلدوايز. وتظهر التذكيرات أيضًا هنا وفي لوحة التحكم.",
    "Notifications are off.": "تم إيقاف الإشعارات.",
    "Notifications are on. You get one summary a day while Fieldwise is open.": "تم تفعيل الإشعارات. تصلك رسالة ملخص واحدة يوميًا أثناء فتح فيلدوايز.",
    "Notifications were not allowed. Allow them in the browser's site settings.": "لم يتم السماح بالإشعارات. اسمح بها من إعدادات الموقع في المتصفح.",
    "Equipment service": "صيانة معدة", "Warranty ends": "انتهاء الضمان", "Planting season starts": "بداية موسم الزراعة",
    "Fieldwise · {}": "فيلدوايز · {1}", "Reminders, {} to review": "التذكيرات، {1} للمراجعة",
    "Could not save the reminder settings.": "تعذّر حفظ إعدادات التذكير.", "Could not show the notification.": "تعذّر إظهار الإشعار.",
    "Ashmoun, Menofia · EG": "أشمون، المنوفية · EG",
  });
  patterns.push(
    [/^Overdue by (\d+) days?$/, (m) => `متأخر بمقدار ${days(m[1])}`],
    [/^(\d+) overdue$/, (m) => `${m[1]} متأخر`],
    [/^(\d+) due today$/, (m) => `${m[1]} مستحق اليوم`],
    [/^(\d+) coming up$/, (m) => `${m[1]} قادم`],
  );
})();
