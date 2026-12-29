@echo off
setlocal
cd /d "%~dp0.."
chcp 65001 >nul
title Small Talk - RESTORE
docker compose stop app
if errorlevel 1 exit /b 1
docker compose build app
if errorlevel 1 exit /b 1
docker compose run --rm --no-deps app node server/control.mjs restore
if errorlevel 1 (
  echo Не удалось выполнить. Проверьте сообщение выше.
  pause
  exit /b 1
)
pause
