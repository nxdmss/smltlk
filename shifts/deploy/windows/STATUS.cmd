@echo off
setlocal
cd /d "%LOCALAPPDATA%\SmallTalk-Updater" || exit /b 1
powershell.exe -NoProfile -NonInteractive -Command "Get-ScheduledTask -TaskName 'SmallTalk-GitHub-2min' | Get-ScheduledTaskInfo | Format-List -Property @('LastRunTime','LastTaskResult','NextRunTime')"
echo Last check
if exist last-check.txt type last-check.txt
echo Deployed commit
if exist deployed.txt type deployed.txt
curl.exe --noproxy "*" -fsS --max-time 5 http://127.0.0.1:18084/health
echo.
if exist auto.log powershell.exe -NoProfile -NonInteractive -Command "Get-Content -LiteralPath 'auto.log' -Tail 10"
pause
