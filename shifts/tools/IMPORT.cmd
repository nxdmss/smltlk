@echo off
setlocal
cd /d "%~dp0.."
chcp 65001 >nul
title Small Talk - IMPORT
docker compose exec app node server/control.mjs import
if errorlevel 1 (
  echo Не удалось выполнить. Проверьте сообщение выше.
  pause
  exit /b 1
)
pause
