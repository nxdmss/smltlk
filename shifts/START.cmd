@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title Small Talk - start
if not exist "compose.yaml" goto fail
if not exist "backups" mkdir backups
if not exist "import" mkdir import
if exist ".\smalltalk-roster.json" if not exist ".\import\smalltalk-roster.json" copy /Y ".\smalltalk-roster.json" ".\import\smalltalk-roster.json" >nul
docker info >nul 2>nul
if errorlevel 1 goto engine
docker compose version
if errorlevel 1 goto engine
docker compose build app
if errorlevel 1 goto fail
docker compose run --rm --no-deps app node server/control.mjs setup
if errorlevel 1 goto fail
docker compose up -d --no-deps --wait --wait-timeout 90 app
if errorlevel 1 goto fail
echo Готово. Введите свой трёхзначный код.
start "" "http://127.0.0.1:18084/"
exit /b 0
:engine
echo Откройте Docker Desktop, дождитесь запуска и повторите.
pause
exit /b 1
:fail
echo Запуск остановлен. Проверьте вывод Docker.
pause
exit /b 1
