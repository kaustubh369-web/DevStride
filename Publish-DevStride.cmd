@echo off
setlocal
cd /d "%~dp0" || exit /b 1
title Publish DevStride
node tools\windows\publish.mjs %*
set "result=%errorlevel%"
if not "%result%"=="0" echo Publishing stopped. Read the message above.
if "%~1"=="" pause
exit /b %result%
