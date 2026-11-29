import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// Every user-facing string lives here, in English and Arabic.
const D = {
  en: {
    brand: 'Waqt Alared',
    nav: { features: 'Features', how: 'How it works', compare: 'Compare', faq: 'FAQ', start: 'Start a room' },
    hero: {
      badge: 'Free · No account · No ads',
      title1: 'Watch together.', title2: 'Perfectly in sync.',
      sub: 'Open a room, send the link, and everyone sees the same moment of the same video. Chat, react and build a queue while you watch.',
      create: 'Create your room', creating: 'Creating…', or: 'or join with a code', code: 'Room code', join: 'Join',
      note: 'Works with YouTube links and direct video or audio files.',
      demoTitle: 'Friday movie night', demoLive: 'In sync',
    },
    stats: [
      { n: 0, label: 'sign-ups needed' }, { n: 1, label: 'link to share' },
      { n: 2, label: 'languages, with full RTL' }, { n: 0, label: 'ads or trackers' },
    ],
    problem: {
      title: 'One screen, many people, three things that matter',
      sub: 'Watching with friends should feel like sitting on the same sofa, wherever everyone is.',
      cards: [
        { h: 'Sync', p: 'Play, pause and seek reach everyone together. Late joiners jump straight to the right moment.' },
        { h: 'Talk', p: 'A live chat and floating reactions sit right next to the video, so nobody needs another app.' },
        { h: 'Share', p: 'Anyone can add to the queue. Lock the room when you want only the host in control.' },
      ],
    },
    how: {
      title: 'Three steps, from nothing to watching',
      sub: 'Tap a step to see what happens.',
      steps: [
        { h: 'Create a room', p: 'One click makes a private room with its own short code. You become the host, and you do not need an account.', t: 'Room ready' },
        { h: 'Share the link', p: 'Send the invite link or the 6-letter code. Friends open it, pick a name and land in the same room.', t: 'Invite sent' },
        { h: 'Watch together', p: 'Paste a YouTube link or a direct video file. Everything you do on the player happens for everyone.', t: 'Now playing' },
      ],
    },
    features: {
      title: 'Everything a watch party needs',
      sub: 'Small, fast and made to feel good on a phone as well as a laptop.',
      items: [
        { h: 'Synchronized player', p: 'Play, pause, seek and speed are shared. Drift is corrected automatically.' },
        { h: 'Shared queue', p: 'Add, reorder and skip. The next video starts by itself when one ends.' },
        { h: 'Live chat', p: 'Chat with join and leave notices, plus an unread badge when you are looking elsewhere.' },
        { h: 'Floating reactions', p: 'Send 🔥 😂 ❤️ 👏 and watch them float over the video for everybody.' },
        { h: 'Host controls', p: 'Lock the room so only the host controls playback, or hand the crown to someone else.' },
        { h: 'Arabic and English', p: 'A fully mirrored right-to-left layout, not just translated text.' },
      ],
    },
    compare: {
      title: 'Why Waqt Alared feels lighter',
      sub: 'A general comparison with typical watch-party tools.',
      cols: ['What you get', 'Waqt Alared', 'Typical tools'],
      rows: [
        ['Account to start', 'Not needed', 'Often required'],
        ['Advertising', 'None', 'Common on free tiers'],
        ['Arabic RTL interface', 'Built in', 'Rarely'],
        ['Run it yourself', 'Yes, one file server', 'No'],
        ['Netflix / Disney+ sync', 'Not supported', 'Some need extensions'],
      ],
    },
    limits: {
      title: 'Honest limits',
      p: 'Streaming services such as Netflix and Disney+ cannot be embedded, so they are not supported. Sync depends on each person’s connection. Rooms live in the server’s memory and disappear after an hour of being empty.',
    },
    faq: {
      title: 'Questions, answered',
      items: [
        { q: 'Do my friends need an account?', a: 'No. They open the link, choose a name and join. Nothing to install.' },
        { q: 'Which videos work?', a: 'YouTube links (watch, short, youtu.be) and direct links to video files (MP4, WebM) or audio files (MP3, M4A, OGG).' },
        { q: 'Can I stop others from controlling the video?', a: 'Yes. The host can lock the room, then only the host controls playback and the queue.' },
        { q: 'Why does the page say “Demo mode”?', a: 'When the sync server is not running, rooms only sync between tabs of the same browser. Start the server (npm start) to share with other devices.' },
        { q: 'Is my room private?', a: 'Rooms have random codes and are not listed anywhere, but anyone with the link can join. Share it only with people you want there.' },
      ],
    },
    cta: { title: 'Your next movie night starts in one click', btn: 'Create your room' },
    footer: { made: 'Built for shared moments.', rights: 'Waqt Alared' },
    join: {
      title: 'Join the room', sub: 'Pick a name so your friends know who is who.', name: 'Your name', ph: 'e.g. Ahmed',
      btn: 'Enter room', full: 'This room is full.', guest: 'Guest',
    },
    room: {
      code: 'Room', copy: 'Copy invite link', copied: 'Link copied', leave: 'Leave', locked: 'Locked: host controls', unlocked: 'Everyone controls',
      lock: 'Lock room', unlock: 'Unlock room', live: 'Live', demo: 'Demo mode', reconnecting: 'Reconnecting…',
      demoHint: 'Demo mode: rooms sync between tabs of this browser. Run the server to share with other devices.',
      empty: 'Nothing playing yet', emptySub: 'Paste a YouTube link or a video file below to begin.',
      add: 'Add', addPh: 'Paste a YouTube link or video/audio file URL', bad: 'That link is not supported. Use YouTube or a direct .mp4 / .webm / .mp3 link.',
      samples: 'Try a sample', tap: 'Tap to join playback', tapSub: 'Your browser needs one tap before it can play sound.',
      chat: 'Chat', queue: 'Queue', people: 'People', msgPh: 'Say something…', send: 'Send',
      joined: 'joined', left: 'left', you: 'you', host: 'Host', makeHost: 'Make host',
      queueEmpty: 'The queue is empty.', by: 'added by', playNow: 'Play now', remove: 'Remove', up: 'Move up', down: 'Move down',
      speed: 'Speed', fullscreen: 'Fullscreen', mute: 'Mute', unmute: 'Unmute', play: 'Play', pause: 'Pause', next: 'Next', prev: 'Previous',
      readonly: 'Only the host can control playback in this room.', playing: 'Now playing', react: 'React',
      edit: 'Change name',
      share: 'Share screen', stopShare: 'Stop sharing', sharing: 'is sharing their screen', yourShare: 'You are sharing your screen',
      connecting: 'Connecting to the screen…', shareFail: 'Could not connect to the shared screen.', retry: 'Try again', connState: 'Connection', shareFailRelay: 'Your network blocks direct connections. The site owner needs to enable the relay server (TURN) — see the README.',
      shareHint: 'Tip: share a Chrome tab and tick “Share tab audio” to include sound.',
      voice: 'Voice chat', joinVoice: 'Join voice', leaveVoice: 'Leave voice', voiceFull: 'Voice is full', voiceSettings: 'Voice settings',
      callTitle: 'Voice Call', callLive: 'Active Call', inCall: 'in call', joinCall: 'Join Call', endCall: 'Leave', callHint: 'Talk with voice while watching and chatting',
      headphones: 'Talk with friends while you watch. Use headphones to avoid echo.', pttOn: 'Push to talk is on: hold V to speak.',
      micDenied: 'Microphone is blocked. Allow it from the lock icon next to the address bar, then try again.', noMic: 'No microphone was found.', micError: 'Could not start the microphone.',
      mic: 'Microphone', defaultMic: 'Default microphone', micTest: 'Microphone level', ptt: 'Push to talk (hold V)', duck: 'Lower the video while people talk', volume: 'Volume',
    },
  },
  ar: {
    brand: 'وقت العرض',
    nav: { features: 'المزايا', how: 'كيف يعمل', compare: 'المقارنة', faq: 'الأسئلة', start: 'ابدأ غرفة' },
    hero: {
      badge: 'مجاني · بلا حساب · بلا إعلانات',
      title1: 'شاهدوا معاً.', title2: 'في اللحظة نفسها.',
      sub: 'افتح غرفة وأرسل الرابط، ليشاهد الجميع اللقطة نفسها من الفيديو نفسه. تحدّثوا وتفاعلوا وأضيفوا إلى قائمة التشغيل أثناء المشاهدة.',
      create: 'أنشئ غرفتك', creating: 'جارٍ الإنشاء…', or: 'أو انضم برمز الغرفة', code: 'رمز الغرفة', join: 'انضم',
      note: 'يدعم روابط يوتيوب وملفات الفيديو والصوت المباشرة.',
      demoTitle: 'سهرة أفلام الجمعة', demoLive: 'متزامن',
    },
    stats: [
      { n: 0, label: 'تسجيل مطلوب' }, { n: 1, label: 'رابط للمشاركة' },
      { n: 2, label: 'لغتان مع دعم كامل لليمين لليسار' }, { n: 0, label: 'إعلانات أو متتبعات' },
    ],
    problem: {
      title: 'شاشة واحدة، أشخاص كثيرون، ثلاثة أشياء مهمة',
      sub: 'المشاهدة مع الأصدقاء يجب أن تشبه الجلوس على الأريكة نفسها، أينما كان كل واحد.',
      cards: [
        { h: 'التزامن', p: 'التشغيل والإيقاف والتقديم تصل إلى الجميع معاً. ومن ينضم متأخراً ينتقل مباشرة إلى اللحظة الصحيحة.' },
        { h: 'الحديث', p: 'دردشة مباشرة وتفاعلات عائمة بجانب الفيديو، فلا حاجة إلى تطبيق آخر.' },
        { h: 'المشاركة', p: 'يستطيع الجميع الإضافة إلى القائمة، وتستطيع قفل الغرفة ليبقى التحكم للمضيف وحده.' },
      ],
    },
    how: {
      title: 'ثلاث خطوات من لا شيء إلى المشاهدة',
      sub: 'اضغط على أي خطوة لترى ما يحدث.',
      steps: [
        { h: 'أنشئ غرفة', p: 'نقرة واحدة تصنع غرفة خاصة برمز قصير. تصبح أنت المضيف دون حاجة إلى حساب.', t: 'الغرفة جاهزة' },
        { h: 'شارك الرابط', p: 'أرسل رابط الدعوة أو الرمز المكوّن من 6 أحرف. يفتحه أصدقاؤك ويختارون اسماً ويدخلون الغرفة نفسها.', t: 'أُرسلت الدعوة' },
        { h: 'شاهدوا معاً', p: 'الصق رابط يوتيوب أو ملف فيديو مباشر. كل ما تفعله في المشغّل يحدث عند الجميع.', t: 'يعمل الآن' },
      ],
    },
    features: {
      title: 'كل ما تحتاجه جلسة المشاهدة',
      sub: 'صغير وسريع ومريح على الهاتف كما هو على الحاسوب.',
      items: [
        { h: 'مشغّل متزامن', p: 'التشغيل والإيقاف والتقديم والسرعة مشتركة، ويُصحَّح أي انحراف تلقائياً.' },
        { h: 'قائمة تشغيل مشتركة', p: 'أضف وأعد الترتيب وتخطَّ. ويبدأ الفيديو التالي تلقائياً حين ينتهي السابق.' },
        { h: 'دردشة مباشرة', p: 'دردشة مع إشعارات الدخول والخروج، وشارة للرسائل غير المقروءة.' },
        { h: 'تفاعلات عائمة', p: 'أرسل 🔥 😂 ❤️ 👏 وشاهدها تطفو فوق الفيديو عند الجميع.' },
        { h: 'تحكم المضيف', p: 'اقفل الغرفة ليتحكم المضيف وحده في التشغيل، أو سلّم الإدارة لشخص آخر.' },
        { h: 'العربية والإنجليزية', p: 'واجهة معكوسة بالكامل من اليمين لليسار، وليست مجرد نص مترجم.' },
      ],
    },
    compare: {
      title: 'لماذا يبدو وقت العرض أخف',
      sub: 'مقارنة عامة مع أدوات المشاهدة الجماعية المعتادة.',
      cols: ['ما تحصل عليه', 'وقت العرض', 'الأدوات المعتادة'],
      rows: [
        ['حساب للبدء', 'غير مطلوب', 'يُطلب غالباً'],
        ['الإعلانات', 'لا توجد', 'شائعة في الباقات المجانية'],
        ['واجهة عربية RTL', 'مدمجة', 'نادراً'],
        ['تشغيله بنفسك', 'نعم، خادم من ملف واحد', 'لا'],
        ['تزامن نتفلكس وديزني+', 'غير مدعوم', 'بعضها يحتاج إضافات'],
      ],
    },
    limits: {
      title: 'حدود صريحة',
      p: 'خدمات البث مثل نتفلكس وديزني+ لا يمكن تضمينها، لذلك لا ندعمها. ويعتمد التزامن على اتصال كل شخص. والغرف تُحفظ في ذاكرة الخادم وتُحذف بعد ساعة من خلوّها.',
    },
    faq: {
      title: 'أسئلة وأجوبتها',
      items: [
        { q: 'هل يحتاج أصدقائي إلى حساب؟', a: 'لا. يفتحون الرابط ويختارون اسماً وينضمون. ولا شيء للتثبيت.' },
        { q: 'ما الفيديوهات المدعومة؟', a: 'روابط يوتيوب (عادية وقصيرة وyoutu.be) وروابط ملفات الفيديو المباشرة (MP4 وWebM) أو الصوت (MP3 وM4A وOGG).' },
        { q: 'هل أستطيع منع الآخرين من التحكم؟', a: 'نعم. يستطيع المضيف قفل الغرفة، فيتحكم وحده في التشغيل والقائمة.' },
        { q: 'لماذا تظهر عبارة «وضع تجريبي»؟', a: 'حين لا يعمل خادم التزامن، تتزامن الغرف بين تبويبات المتصفح نفسه فقط. شغّل الخادم (npm start) للمشاركة مع أجهزة أخرى.' },
        { q: 'هل غرفتي خاصة؟', a: 'للغرف رموز عشوائية ولا تُعرض في أي قائمة، لكن يستطيع أي شخص يملك الرابط الدخول. شاركه مع من تريد فقط.' },
      ],
    },
    cta: { title: 'سهرتك القادمة تبدأ بنقرة واحدة', btn: 'أنشئ غرفتك' },
    footer: { made: 'صُنع للحظات المشتركة.', rights: 'وقت العرض' },
    join: {
      title: 'انضم إلى الغرفة', sub: 'اختر اسماً ليعرف أصدقاؤك من أنت.', name: 'اسمك', ph: 'مثال: أحمد',
      btn: 'ادخل الغرفة', full: 'هذه الغرفة ممتلئة.', guest: 'ضيف',
    },
    room: {
      code: 'الغرفة', copy: 'انسخ رابط الدعوة', copied: 'تم نسخ الرابط', leave: 'مغادرة', locked: 'مقفلة: المضيف يتحكم', unlocked: 'الجميع يتحكمون',
      lock: 'قفل الغرفة', unlock: 'فتح الغرفة', live: 'مباشر', demo: 'وضع تجريبي', reconnecting: 'جارٍ إعادة الاتصال…',
      demoHint: 'وضع تجريبي: تتزامن الغرف بين تبويبات هذا المتصفح. شغّل الخادم للمشاركة مع أجهزة أخرى.',
      empty: 'لا شيء يُعرض بعد', emptySub: 'الصق رابط يوتيوب أو ملف فيديو بالأسفل للبدء.',
      add: 'إضافة', addPh: 'الصق رابط يوتيوب أو رابط ملف فيديو/صوت', bad: 'هذا الرابط غير مدعوم. استخدم يوتيوب أو رابط .mp4 / .webm / .mp3 مباشر.',
      samples: 'جرّب مثالاً', tap: 'اضغط للانضمام إلى التشغيل', tapSub: 'يحتاج المتصفح إلى ضغطة واحدة قبل تشغيل الصوت.',
      chat: 'الدردشة', queue: 'القائمة', people: 'الأشخاص', msgPh: 'اكتب شيئاً…', send: 'إرسال',
      joined: 'انضم', left: 'غادر', you: 'أنت', host: 'المضيف', makeHost: 'اجعله المضيف',
      queueEmpty: 'القائمة فارغة.', by: 'أضافه', playNow: 'شغّل الآن', remove: 'إزالة', up: 'أعلى', down: 'أسفل',
      speed: 'السرعة', fullscreen: 'ملء الشاشة', mute: 'كتم', unmute: 'إلغاء الكتم', play: 'تشغيل', pause: 'إيقاف مؤقت', next: 'التالي', prev: 'السابق',
      readonly: 'المضيف وحده يتحكم في التشغيل في هذه الغرفة.', playing: 'يعمل الآن', react: 'تفاعل',
      edit: 'تغيير الاسم',
      share: 'شارك الشاشة', stopShare: 'إيقاف المشاركة', sharing: 'يشارك شاشته', yourShare: 'أنت تشارك شاشتك',
      connecting: 'جارٍ الاتصال بالشاشة…', shareFail: 'تعذّر الاتصال بالشاشة المشتركة.', retry: 'حاول مجدداً', connState: 'حالة الاتصال', shareFailRelay: 'شبكتك تمنع الاتصال المباشر. يحتاج صاحب الموقع إلى تفعيل الخادم الوسيط (TURN) — راجع ملف README.',
      shareHint: 'نصيحة: شارك تبويب Chrome وفعّل «مشاركة صوت التبويب» ليصل الصوت.',
      voice: 'الدردشة الصوتية', joinVoice: 'انضم للصوت', leaveVoice: 'غادر الصوت', voiceFull: 'الصوت ممتلئ', voiceSettings: 'إعدادات الصوت',
      callTitle: 'مكالمة صوتية', callLive: 'مكالمة جارية', inCall: 'في المكالمة', joinCall: 'انضمام للمكالمة', endCall: 'مغادرة', callHint: 'تحدث بالصوت مع أصدقائك أثناء المشاهدة والدردشة',
      headphones: 'تحدّث مع أصدقائك أثناء المشاهدة. استخدم سماعات الرأس لتجنّب الصدى.', pttOn: 'الضغط للتحدث مفعّل: اضغط مطولاً على V لتتكلم.',
      micDenied: 'الميكروفون محظور. اسمح به من أيقونة القفل بجانب شريط العنوان ثم حاول مجدداً.', noMic: 'لم يتم العثور على ميكروفون.', micError: 'تعذّر تشغيل الميكروفون.',
      mic: 'الميكروفون', defaultMic: 'الميكروفون الافتراضي', micTest: 'مستوى الميكروفون', ptt: 'الضغط للتحدث (اضغط مطولاً على V)', duck: 'اخفض صوت الفيديو أثناء الكلام', volume: 'مستوى الصوت',
    },
  },
};

const Ctx = createContext(null);
const safe = (fn, d) => { try { return fn(); } catch { return d; } };

export function LangProvider({ children }) {
  const [lang, setLang] = useState(() => safe(() => localStorage.getItem('waqt-lang'), null) || (navigator.language?.startsWith('ar') ? 'ar' : 'en'));
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = lang === 'ar' ? 'وقت العرض — شاهدوا معاً' : 'Waqt Alared — Watch together';
    safe(() => localStorage.setItem('waqt-lang', lang));
  }, [lang]);
  const toggle = useCallback(() => setLang((l) => (l === 'en' ? 'ar' : 'en')), []);
  const value = useMemo(() => ({ lang, t: D[lang], toggle, rtl: lang === 'ar' }), [lang, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
export const store = {
  get: (k) => safe(() => localStorage.getItem(k), null),
  set: (k, v) => safe(() => localStorage.setItem(k, v)),
};
