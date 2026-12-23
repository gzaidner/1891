# דוחות כ"א יומיים – גדוד 1891

אפליקציית ווב (PWA, RTL) שמקבלת את הקובץ הגולמי היומי ומפיקה שבצ"ק ודמ"ח באקסל.
עובדת בדפדפן בנייד ובמחשב, ואפשר להוסיף אותה למסך הבית.

## איך זה בנוי
- **האתר**: React + Vite, מתפרסם ל-GitHub Pages אוטומטית בכל push ל-`main` (`.github/workflows/deploy.yml`).
- **העיבוד**: קריאת הגולמי והפקת האקסל (ExcelJS) נעשים בתוך הדפדפן. שום קובץ לא נשלח לשרת.
- **נתונים משותפים**: Firebase Firestore (מאסטר, הגדרות, מיפויים, היסטוריה).
- **כניסה**: חשבון Google בלבד. רק כתובות שברשימת המורשים (`access/main`) נכנסות. מנהלים עורכים את הרשימה בלשונית "משתמשים".

## שלושה עמודים
- `./` – **דוחות כ"א יומיים** (האפליקציה הזו).
- `./shavtzak.html` – **שבצק** בית/בסיס.
- `./shifts.html` – **משמרות**: לוח שיבוצים ומערך משימות 24/7.
- `./admin.html` – **ניהול** (למנהלים): מורשים, תפקידים, כניסות אחרונות (`visits/<email>`, נרשם מהשבצק, המשמרות והניהול) וסיכום הנתונים.

השבצק והמשמרות הועברו מ-claude.ai (`web/public/pages/`). הם עוברים דרך אותה כניסה ואותה רשימת מורשים,
והגשר ב-`web/src/embed.js` מספק להם את ה-API שנכתבו עבורו (`claude.use("db")`) מתוך ה-Firestore של האפליקציה,
עם קידומת משלהם לאוספים (`sz_…`, `board_…`, `tasks_…`). ההגדרות של מערך משימות 24/7 משותפות לכולם (`tasks_plan/main`).
ייבוא חד-פעמי של הנתונים מ-Claude: כפתור "ייבוא מ-Claude" בראש כל אחד משני העמודים (למנהלים).

## הגדרה
1. `web/src/firebase-config.js`: ערכי ה-Web app מ-Firebase (ציבוריים מטבעם; ההגנה בכללים).
2. `firestore.rules`: להחליף את `OWNER_EMAIL` בכתובת של בעל האפליקציה ולהדביק ב-Firebase console ← Firestore ← Rules.
3. Firebase ← Authentication: להפעיל Google, ולהוסיף את דומיין ה-Pages ל-Authorized domains.

## פיתוח
```bash
npm ci
npm run dev      # בלי firebase-config מלא האפליקציה רצה במצב מקומי (localStorage)
npm run build
```
בדיקה מול האמולטורים של Firebase: `VITE_EMULATOR=1 npm run build` ו-`firebase emulators:start --only auth,firestore`.

## פרטיות
הנתונים כוללים מספרי זהות. אין להעלות קבצי אקסל/CSV למאגר (חסומים ב-.gitignore).
