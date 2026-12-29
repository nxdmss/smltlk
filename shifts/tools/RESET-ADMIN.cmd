@echo off
setlocal
cd /d "%~dp0.."
chcp 65001 >nul
title Small Talk - RESET-ADMIN
docker compose exec app node server/control.mjs reset
if errorlevel 1 (
  echo Не удалось выполнить. Проверьте сообщение выше.
  pause
  exit /b 1
)
pause
