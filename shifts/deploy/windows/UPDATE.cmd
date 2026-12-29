@echo off
setlocal
if not exist "%LOCALAPPDATA%\SmallTalk-Updater\RUN.cmd" (
  echo Run INSTALL.cmd first.
  pause
  exit /b 1
)
call "%LOCALAPPDATA%\SmallTalk-Updater\RUN.cmd" manual
if errorlevel 1 echo Update failed. See above.
pause
