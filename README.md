# Pulse · Money, Energy, Time

Mobile-first web app to manage your money, energy (meals, calories, exercise) and time (tasks, calendar).
No server and no login: everything is saved in the browser of each device (localStorage).
Use **Settings → Export backup** to move your data to another phone.

## Publish on GitHub Pages
1. Upload every file in this folder to the root of your repository (keep the `icons/` folder).
2. In the repo go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
3. After a minute the app is live at `https://<your-user>.github.io/<repo>/`.
4. On your phone open that link and use **Add to Home Screen** to install it like an app.

## Features
- **Money**: expenses and income by category, monthly balance, last 7 days chart, spend by category, bills with due dates (monthly or one-time) and a Pay button that logs the expense.
- **Energy**: meals by breakfast / lunch / dinner / snack with calories, exercise with calories burned, daily ring vs. your goal, "eat again" shortcuts, 7-day trend.
- **Time**: monthly calendar, tasks with date, time and priority, overdue list.
- **Quick add**: the center + button, category shortcuts, and **voice** (🎙️). Examples: "25 coffee", "income 500 salary", "salad 350 calories", "task call mom tomorrow". Voice works in Chrome, Edge and Safari; it opens a prefilled form so you can check before saving.
- 10 languages (English, 中文, हिन्दी, Español, Français, العربية, বাংলা, Português, Русский, اردو) with right-to-left support, any currency, dark and light theme, works offline.

## Updating
When you change files, edit `VERSION` in `sw.js` so phones pick up the new version.
