@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24 or newer to open Score.
 pause
 exit /b 1
)
node.exe score.mjs launch
if errorlevel 1 pause
