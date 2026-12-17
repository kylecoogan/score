@echo off
setlocal
node.exe "%~dp0score.mjs" %*
exit /b %errorlevel%
