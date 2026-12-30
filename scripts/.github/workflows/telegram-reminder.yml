name: Telegram Report Reminder

on:
  schedule:
    # 01:00 UTC = 08:00 sáng giờ Việt Nam (UTC+7) mỗi ngày
    - cron: "0 1 * * *"
  workflow_dispatch: # Cho phép bấm chạy thử thủ công trên GitHub

jobs:
  send-reminder:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Send Telegram due-date reminder
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_ANON_KEY }}
          TELEGRAM_BOT_TOKEN: ${{ secrets.TELEGRAM_BOT_TOKEN }}
          TELEGRAM_CHAT_ID: ${{ secrets.TELEGRAM_CHAT_ID }}
          DAYS_BEFORE: "3"
          INCLUDE_OVERDUE: "true"
        run: node scripts/telegram-reminder.mjs
