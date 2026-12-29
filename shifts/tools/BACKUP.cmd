@echo off
setlocal
cd /d "%~dp0.."
chcp 65001 >nul
title Small Talk - BACKUP
docker compose exec -T app node server/control.mjs backup
if errorlevel 1 (
  echo Не удалось выполнить. Проверьте сообщение выше.
  pause
  exit /b 1
)
pause
