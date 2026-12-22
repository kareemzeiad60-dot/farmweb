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
    
  });
  patterns.push(
    [/^Overdue by (\d+) days?$/, (m) => `متأخر بمقدار ${days(m[1])}`],
    [/^(\d+) overdue$/, (m) => `${m[1]} متأخر`],
    [/^(\d+) due today$/, (m) => `${m[1]} مستحق اليوم`],
    [/^(\d+) coming up$/, (m) => `${m[1]} قادم`],
  );
})();

// ---- Plans: free keeps records in the browser, paid syncs them to the account ----
Object.assign(window.FIELDWISE_AR.texts, {
  "See plans": "عرض الخطط", "Plan": "الخطة",
  "Paid: records sync to your account": "مدفوعة: السجلات تتزامن مع حسابك",
  "Free: records stay in this browser": "مجانية: السجلات تبقى في هذا المتصفح",
  "Teams are part of the paid plan": "الفريق جزء من الخطة المدفوعة",
  "On the free plan the records of {} stay in this browser for one person. The paid plan syncs them to your account and lets you invite managers, workers and viewers.": "في الخطة المجانية تبقى سجلات {1} في هذا المتصفح لشخص واحد. الخطة المدفوعة تزامنها مع حسابك وتتيح لك دعوة مديرين وعمال ومشاهدين.",
  "Assigning tasks to people is a paid feature": "إسناد المهام للأشخاص ميزة مدفوعة",
  "On the free plan your records stay in this browser for one person. Cloud sync and teams are part of the paid plan.": "في الخطة المجانية تبقى سجلاتك في هذا المتصفح لشخص واحد. المزامنة السحابية والفريق جزء من الخطة المدفوعة.",
  "On the free plan your records are saved in this browser only. Download a backup file now and then. Cloud sync and teams are part of the paid plan.": "في الخطة المجانية تُحفظ سجلاتك في هذا المتصفح فقط. نزّل ملف نسخة احتياطية من وقت لآخر. المزامنة السحابية والفريق جزء من الخطة المدفوعة.",
  "Browser workspace": "مساحة عمل في المتصفح",
  "Cloud copies, and cloud sync for your records, are part of the paid plan.": "النسخ السحابية والمزامنة السحابية لسجلاتك جزء من الخطة المدفوعة.",
  "Records from your account were copied to this browser. They are no longer synced.": "تم نسخ السجلات من حسابك إلى هذا المتصفح. لم تعد تتزامن.",
  "Could not copy the farm records from the account.": "تعذّر نسخ سجلات المزرعة من الحساب.",
});

// ---- Excel export: farm details, finance summary, reminders, team ----
Object.assign(window.FIELDWISE_AR.texts, {
  "Farm details": "بيانات المزرعة", "Detail": "البند", "Value": "القيمة", "Address": "العنوان", 
  "Work hours": "ساعات العمل", "Weekly hours": "ساعات العمل الأسبوعية", "Hidden modules": "الوحدات المخفية",
  "Local preview (no account)": "نسخة محلية (بدون حساب)", "Paid plan": "الخطة المدفوعة", "Free plan": "الخطة المجانية",
  "In your account (cloud)": "في حسابك (السحابة)", "Exported by": "صدّره", "Exported on": "تاريخ التصدير",
  "Finance summary": "ملخص المالية", "Item": "البند", "Total income": "إجمالي الإيرادات", "Total expenses": "إجمالي المصروفات", "Net": "الصافي",
  "Service records": "سجلات الصيانة", "Total service cost": "إجمالي تكلفة الصيانة", "Updated": "آخر تحديث",
  "Invitation pending": "دعوة قيد الانتظار", "Crops": "المحاصيل",
});

// ---- Plan and billing ----
(() => {
  const { texts, patterns, days } = window.FIELDWISE_AR;
  Object.assign(texts, {
    "Plan and billing": "الخطة والدفع", "Upgrade, renew and see payments": "رقّ خطتك وجدّدها واطّلع على المدفوعات",
    "ACCOUNT": "الحساب", "PRICES": "الأسعار", "HISTORY": "السجل", "MONTHLY": "شهري", "YEARLY": "سنوي", "per month": "في الشهر", "per year": "في السنة",
    "Paid plan": "الخطة المدفوعة", "Free plan": "الخطة المجانية", "Payments": "المدفوعات", "Date": "التاريخ", "Period": "المدة", "Amount": "المبلغ",
    "Paid": "مدفوع", "Waiting": "بانتظار الدفع", "Failed": "فشلت", "1 year": "سنة واحدة", "1 month": "شهر واحد", "No payments yet.": "لا توجد مدفوعات بعد.",
    "Loading payments…": "جارٍ تحميل المدفوعات…", "Sign in to choose a plan": "سجّل الدخول لاختيار خطة",
    "A plan belongs to a farm in your account. Sign in and open your farm to upgrade.": "الخطة تخص مزرعة في حسابك. سجّل الدخول وافتح مزرعتك للترقية.",
    "This farm has a paid plan with no end date. Your records sync to your account.": "هذه المزرعة لها خطة مدفوعة بلا تاريخ انتهاء. تتزامن سجلاتك مع حسابك.",
    "Your paid plan runs until": "خطتك المدفوعة سارية حتى",
    "Paid periods do not renew by themselves. Pay again before the end date to keep syncing.": "الفترات المدفوعة لا تتجدد تلقائيًا. ادفع مرة أخرى قبل تاريخ الانتهاء لتستمر المزامنة.",
    "Your paid plan ended on": "انتهت خطتك المدفوعة في",
    "The records stay in this browser and in your account; new changes are saved in this browser only.": "تبقى السجلات في هذا المتصفح وفي حسابك؛ والتغييرات الجديدة تُحفظ في هذا المتصفح فقط.",
    "Your records are saved in this browser only. A paid plan syncs them to your account and adds teams and cloud backup copies.": "سجلاتك محفوظة في هذا المتصفح فقط. الخطة المدفوعة تزامنها مع حسابك وتضيف الفرق والنسخ الاحتياطية السحابية.",
    "Your records saved to your account and available on every device": "سجلاتك محفوظة في حسابك ومتاحة على كل الأجهزة",
    "Teams: invite managers, workers and viewers": "الفريق: ادعُ مديرين وعمالًا ومشاهدين", "Cloud backup copies": "نسخ احتياطية سحابية",
    "Extend your paid plan": "مدّد خطتك المدفوعة", "Upgrade this farm": "رقّ هذه المزرعة",
    "Pay for one month at a time.": "ادفع لشهر واحد في كل مرة.", "Pay for 1 month": "ادفع لمدة شهر", "Pay for 1 year": "ادفع لمدة سنة",
    "Add 1 month": "أضف شهرًا", "Add 1 year": "أضف سنة", "Only the farm owner can pay for the plan.": "يمكن لمالك المزرعة فقط دفع قيمة الخطة.",
    "Payment is made on Paymob's secure page with a card or a mobile wallet. Fieldwise never sees your card number. Paid periods do not renew by themselves.": "يتم الدفع على صفحة Paymob الآمنة بالبطاقة أو المحفظة الإلكترونية. فيلدوايز لا يرى رقم بطاقتك أبدًا. الفترات المدفوعة لا تتجدد تلقائيًا.",
    "Checking your payment… this can take a few seconds.": "جارٍ التحقق من الدفع… قد يستغرق ذلك بضع ثوانٍ.",
    "Save {} compared with paying monthly.": "وفّر {1} مقارنة بالدفع الشهري.",
    "Billing is not set up in the database yet. Run supabase/migrations/008_billing.sql in the Supabase SQL editor.": "الدفع غير مُعدّ في قاعدة البيانات بعد. شغّل الملف supabase/migrations/008_billing.sql في محرر SQL.",
    "Payments could not be read.": "تعذّرت قراءة المدفوعات.",
    "Payments are not set up yet. Please try again later.": "الدفع غير مُعدّ بعد. حاول مرة أخرى لاحقًا.",
    "This farm already has a paid plan with no end date.": "هذه المزرعة لها خطة مدفوعة بلا تاريخ انتهاء بالفعل.",
    "The payment service could not start the payment. Please try again.": "تعذّر على خدمة الدفع بدء العملية. حاول مرة أخرى.",
    "Sign in again to pay.": "سجّل الدخول مرة أخرى للدفع.", "Sign in to pay for the plan.": "سجّل الدخول لدفع قيمة الخطة.",
    "Payments are not available right now. Please try again later.": "الدفع غير متاح حاليًا. حاول مرة أخرى لاحقًا.",
    "Could not start the payment.": "تعذّر بدء الدفع.", "Could not check the payment.": "تعذّر التحقق من الدفع.",
    "Your paid plan is active. Your records now sync to your account.": "خطتك المدفوعة مفعّلة. تتزامن سجلاتك الآن مع حسابك.",
    "We have not received the payment confirmation yet. It can take a few minutes; the plan updates by itself.": "لم يصلنا تأكيد الدفع بعد. قد يستغرق دقائق، وتتحدث الخطة تلقائيًا.",
    "Upload the {} record(s) kept in this browser to your account? Records with the same id are replaced by the browser's copy.": "رفع {1} سجل محفوظ في هذا المتصفح إلى حسابك؟ السجلات التي لها نفس المعرّف تُستبدل بنسخة المتصفح.",
    "Your records are now saved to your account.": "سجلاتك الآن محفوظة في حسابك.", "Paid plan ends": "انتهاء الخطة المدفوعة",
  });
  patterns.push([/^\((\d+) days? left\)\.$/, (m) => `(متبقي ${days(m[1])}).`]);
})();

// ---- Lists show 100 rows at a time ----
Object.assign(window.FIELDWISE_AR.texts, {
  "Showing {} of {}": "عرض {1} من {2}", "Show {} more": "عرض {1} أخرى",
});

// ---- Holidays follow the farm's country ----
Object.assign(window.FIELDWISE_AR.texts, { "{} public holidays": "الإجازات الرسمية في {1}" });

// ---- Dashboard figures ----
Object.assign(window.FIELDWISE_AR.texts, {
  "Net this month": "صافي هذا الشهر", "Income minus expenses": "الإيرادات ناقص المصروفات", "Nothing overdue": "لا شيء متأخر",
  "Active crops": "المحاصيل الحالية", "Not yet harvested": "لم تُحصد بعد", "Registered livestock": "الحيوانات المسجّلة",
  "Income and expenses": "الإيرادات والمصروفات", "Expenses": "المصروفات", "Task progress": "تقدّم المهام",
});

// ---- Dashboard ----
Object.assign(window.FIELDWISE_AR.texts, {
  "Farm summary": "ملخص المزرعة", "Active crops": "المحاصيل النشطة", "FINANCE": "المالية", "TASKS": "المهام",
  "Income and expenses": "الإيرادات والمصروفات", "View all": "عرض الكل", "Income this month": "إيرادات هذا الشهر",
  "Expenses this month": "مصروفات هذا الشهر", "Task progress": "تقدّم المهام", "No tasks yet.": "لا توجد مهام بعد.",
});

Object.assign(window.FIELDWISE_AR.texts, { "Sowing periods": "فترات الزراعة", "People on the farm": "العاملون في المزرعة" });
