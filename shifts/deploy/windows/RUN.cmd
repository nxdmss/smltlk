@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
set "ST_BASH="
for %%G in ("%ProgramFiles%\Git\bin\bash.exe" "%LOCALAPPDATA%\Programs\Git\bin\bash.exe" "%ProgramFiles(x86)%\Git\bin\bash.exe") do if exist "%%~fG" set "ST_BASH=%%~fG"
if not defined ST_BASH for /f "delims=" %%G in ('git.exe --exec-path 2^>nul') do if exist "%%G\..\..\..\bin\bash.exe" set "ST_BASH=%%G\..\..\..\bin\bash.exe"
if not defined ST_BASH (
  echo Git for Windows is required.
  exit /b 31
)
if "%~1"=="probe" exit /b 0
"%ST_BASH%" --noprofile --norc ./poll.sh %1
exit /b %errorlevel%
