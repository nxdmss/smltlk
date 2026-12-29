@echo off
setlocal
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; Unregister-ScheduledTask -TaskName 'SmallTalk-GitHub-2min' -Confirm:$false"
if errorlevel 1 (
  echo Could not remove task.
) else (
  echo AUTO UPDATE OFF. The site stays online.
)
pause
