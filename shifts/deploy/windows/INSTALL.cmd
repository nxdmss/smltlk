@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
title Small Talk - Auto Update
cd /d "%~dp0"
set "ST_HOME=%LOCALAPPDATA%\SmallTalk-Updater"
if not exist "domain.txt" goto config
if not exist "Build.Dockerfile" goto config
if not exist "RUN.cmd" goto config
if not exist "poll.sh" goto config
docker.exe info >nul 2>nul
if errorlevel 1 goto engine
call RUN.cmd probe
if errorlevel 1 (
  echo Для обновлений нужен Git for Windows. Устанавливаю через WinGet.
  winget.exe install --id Git.Git -e --source winget
  if errorlevel 1 goto git
  call RUN.cmd probe
  if errorlevel 1 goto git
)
if not exist "%ST_HOME%" mkdir "%ST_HOME%"
if not exist "%ST_HOME%" goto fail
for %%F in (RUN.cmd poll.sh Build.Dockerfile domain.txt) do (
  copy /y "%%F" "%ST_HOME%\%%F" >nul
  if errorlevel 1 goto fail
)
echo Устанавливаю текущую версию из GitHub...
call "%ST_HOME%\RUN.cmd" manual
if errorlevel 1 goto fail
echo Включаю проверку раз в две минуты...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'; $a=New-ScheduledTaskAction -Execute $p -WorkingDirectory $env:ST_HOME -Argument '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command .\RUN.cmd auto; exit $LASTEXITCODE'; $t=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 2); $s=New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries; $u=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited; Register-ScheduledTask -TaskName 'SmallTalk-GitHub-2min' -Action $a -Trigger $t -Settings $s -Principal $u -Description 'Small Talk shifts from nxdmss/smltlk main' -Force | Out-Null; if ((Get-ScheduledTask -TaskName 'SmallTalk-GitHub-2min').State -eq 'Disabled'){throw 'Task disabled'}"
if errorlevel 1 goto task
echo.
echo AUTO UPDATE ON   main / shifts   2 min
echo Готово. Это окно можно закрыть.
pause
exit /b 0
:task
echo Сайт обновлён. Не получилось создать задачу Windows. Повтори INSTALL.cmd от имени администратора под тем же пользователем.
goto fail
:git
echo Установи Git с https://git-scm.com/download/win и запусти INSTALL.cmd снова.
goto fail
:config
echo Распакуй архив целиком. В нём должны быть domain.txt и Build.Dockerfile.
goto fail
:engine
echo Открой Docker Desktop и дождись запуска Small Talk.
:fail
echo Установка не завершена. Проверь сообщение выше.
pause
exit /b 1
