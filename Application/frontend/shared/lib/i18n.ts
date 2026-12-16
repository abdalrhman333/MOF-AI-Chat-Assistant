/**
 * A TAB'S OWN NAME IS NOT HERE. Tab labels live with the tab, in
 * usecases/registry.ts, so adding a use case means editing one file. This
 * table is for the text the shared chrome and each screen prints.
 *
 * UI text. Chrome only — every reply the user reads comes from the API.
 *
 * `en` is typed against `ar`, so a key added to one language and forgotten in
 * the other is a compile error rather than a screen that silently prints the
 * key name to whoever happens to be reading in that language.
 */
import type { Lang } from "./types";

export const AR = {
  platform: "منصة الوكيل الذكي",
  tagline: "إدارة المخاطر ومحرك الدروس المستفادة والمساعد الذكي — بتسجيل دخول واحد",
  email: "البريد الإلكتروني للعمل",
  password: "كلمة المرور",
  signin: "تسجيل الدخول",
  ssonote:
    "في بيئة الإنتاج سيتم تسجيل الدخول عبر الدخول الموحد SSO وActive Directory. هذه نسخة تجريبية.",
  project: "المشروع",
  agents: "الوكلاء",
  soon: "قريباً",
  rolelabel: "مدير مشروع",
  signout: "تسجيل الخروج",
  notifications: "الإشعارات",
  send: "إرسال",
  placeholder: "اسأل عن هذا المشروع ...",
  today: "اليوم",
  grounded: "استخلصت من وثائق هذا المشروع المرفقة",
  sources: "المصادر",
  page: "ص",
  spmrecord: "سجل المشروع في SPM",
  kbtitle: "قاعدة المعرفة",
  kbsub: "الوثائق التي يقرأها المساعد الذكي ويستعين بها في هذا المشروع.",
  all: "الكل",
  indexed: "مفهرسة",
  processing: "قيد المعالجة",
  failed: "فشلت",
  docname: "اسم الوثيقة",
  doctype: "النوع",
  docstate: "الحالة",
  kbsearch: "ابحث في الوثائق",
  lastsync: "آخر مزامنة للبيانات",
  syncunknown: "غير متوفر",
  kbshowing: "عرض {from} إلى {to} من {total}",
  kbnone: "لا توجد وثائق مطابقة.",
  prevpage: "السابق",
  nextpage: "التالي",
  pickTitle: "اختيار المشروع",
  pickBody:
    "ستُقيَّد جلستك بالمشروع الذي تختاره، وكل ما يذكره المساعد سيكون من هذا المشروع وحده.",
  pickSearch: "ابحث برمز المشروع أو باسمه",
  recent: "المستخدمة مؤخرًا",
  yours: "مشاريعك",
  pickConfirm: "تقييد الجلسة بالمشروع",
  cancel: "إلغاء",
  close: "إغلاق",
  current: "الجلسة الحالية",
  pickHint: "تظهر هنا المشاريع المسندة إليك فقط.",
  pickNone: "لا توجد مشاريع مطابقة.",
  switchWarn:
    "سيؤدي تغيير المشروع إلى إنهاء هذه المحادثة وبدء محادثة جديدة. هل تريد المتابعة؟",
  noProjects: "لا توجد مشاريع مسندة إليك.",
  pickFirst: "اختر مشروعاً أولاً.",
  loginFailed: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  tooFast: "عدد كبير من الأسئلة خلال وقت قصير. يُرجى الانتظار قليلاً ثم المحاولة مجدداً.",
  expired: "انتهت جلستك. يُرجى تسجيل الدخول مرة أخرى.",
  interrupted: "تعذّر إكمال الإجابة. يُرجى المحاولة مرة أخرى.",
  loading: "جارٍ التحميل…",
  empty: "لا توجد بيانات لعرضها.",
  errorTitle: "تعذّر إكمال العملية",
  errorBody: "حدث خطأ غير متوقع. يُرجى المحاولة مرة أخرى.",
  retry: "إعادة المحاولة",
  vRequired: "هذا الحقل مطلوب.",
  vEmail: "أدخل بريداً إلكترونياً صحيحاً.",
  try1: "أعطني نظرة عامة عن المشروع",
  try2: "ما هي أبرز المخاطر؟",
  try3: "ما الميزانية المعتمدة؟",
} as const;

export type TextKey = keyof typeof AR;

export const EN: Record<TextKey, string> = {
  platform: "Smart Agent Platform",
  tagline:
    "Risk management, lessons engine and the smart assistant — with a single sign-in",
  email: "Work email",
  password: "Password",
  signin: "Sign in",
  ssonote:
    "In production, sign-in goes through SSO and Active Directory. This is a demo build.",
  project: "Project",
  agents: "Agents",
  soon: "Soon",
  rolelabel: "Project manager",
  signout: "Sign out",
  notifications: "Notifications",
  send: "Send",
  placeholder: "Ask about this project ...",
  today: "Today",
  grounded: "Drawn from this project's documents",
  sources: "Sources",
  page: "p.",
  spmrecord: "SPM project record",
  kbtitle: "Knowledge base",
  kbsub:
    "The documents the assistant reads and grounds its answers in for this project.",
  all: "All",
  indexed: "Indexed",
  processing: "Processing",
  failed: "Failed",
  docname: "Document",
  doctype: "Type",
  docstate: "Status",
  kbsearch: "Search documents",
  lastsync: "Last data sync",
  syncunknown: "Unavailable",
  kbshowing: "Showing {from} to {to} of {total}",
  kbnone: "No matching documents.",
  prevpage: "Previous",
  nextpage: "Next",
  pickTitle: "Select a project",
  pickBody:
    "Your session locks to the project you choose. Everything the assistant says will come from that project alone.",
  pickSearch: "Search by project code or name",
  recent: "Recently used",
  yours: "Your projects",
  pickConfirm: "Lock session to project",
  cancel: "Cancel",
  close: "Close",
  current: "Current session",
  pickHint: "Only projects assigned to you appear here.",
  pickNone: "No matching projects.",
  switchWarn:
    "Changing project will end this conversation and start a new one. Continue?",
  noProjects: "You have no assigned projects.",
  pickFirst: "Choose a project first.",
  loginFailed: "That email or password is not correct.",
  tooFast: "That is a lot of questions at once. Please wait a moment and try again.",
  expired: "Your session has ended. Please sign in again.",
  interrupted: "That answer could not be completed. Please try again.",
  loading: "Loading…",
  empty: "Nothing to show.",
  errorTitle: "That did not work",
  errorBody: "Something went wrong. Please try again.",
  retry: "Try again",
  vRequired: "This field is required.",
  vEmail: "Enter a valid email address.",
  try1: "Give me an overview of this project",
  try2: "What are the top risks?",
  try3: "What is the approved budget?",
};

const TABLE: Record<Lang, Record<TextKey, string>> = { ar: AR, en: EN };

export function translate(lang: Lang, key: TextKey): string {
  return TABLE[lang][key] ?? key;
}

/**
 * Document types arrive as the pipeline's English labels
 * (pipeline/doc_type_labels.json). A type not listed here is shown as it
 * arrives rather than hidden — a new label must never make a document
 * disappear from the page.
 */
export const DOC_TYPES_AR: Record<string, string> = {
  "Budget/Financial Report": "تقرير الميزانية المالي",
  "Business Requirements Document": "وثيقة متطلبات الأعمال",
  "Handover Document": "وثيقة التسليم",
  "Lessons Learned": "الدروس المستفادة",
  "Meeting Minutes": "محضر اجتماع",
  "Project Charter": "ميثاق المشروع",
  "Project Charter Template (Generic)": "نموذج ميثاق المشروع",
  "Risk Management Plan Template (Generic)": "نموذج خطة إدارة المخاطر",
  "Risk Register": "سجل المخاطر",
  "Software Design Document": "وثيقة تصميم البرمجيات",
  "Status Dashboard Export": "تقرير لوحة الحالة",
  "Technical Methodology": "المنهجية الفنية",
  "Technical Proposal": "العرض الفني",
  "Weekly Status Report": "تقرير الحالة الأسبوعي",
  Unclassified: "غير مصنفة",
};

export function docTypeLabel(lang: Lang, label: string | null | undefined): string {
  if (lang === "ar" && label && DOC_TYPES_AR[label]) return DOC_TYPES_AR[label];
  return label || "—";
}
