#!/bin/sh
# ליל חקירה - הפעלה ב-macOS בלחיצה כפולה. עטיפה דקה סביב scripts/start.mjs.
cd "$(dirname "$0")" || exit 1
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
export PATH
if ! command -v node >/dev/null 2>&1; then
  echo "לא נמצא Node.js במחשב. מורידים את גרסת LTS מהאתר https://nodejs.org/ , מתקינים, ומפעילים שוב."
  echo "Node.js was not found. Install the LTS version from https://nodejs.org/ and run this again."
  printf "Enter לסגירה / Press Enter to close "
  read -r _
  exit 1
fi
node scripts/start.mjs "$@"
code=$?
if [ "$code" -ne 0 ]; then
  echo "המשחק נסגר עם תקלה (קוד $code). פרטים: data/launcher.log"
  echo "The game stopped with an error (code $code). See data/launcher.log"
  printf "Enter לסגירה / Press Enter to close "
  read -r _
fi
exit "$code"
