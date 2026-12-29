@echo off
setlocal
cd /d "%~dp0.."
chcp 65001 >nul
title Small Talk - OFFLINE
docker compose stop app
if errorlevel 1 (
  echo Не удалось выполнить. Проверьте сообщение выше.
  pause
  exit /b 1
)
pause
