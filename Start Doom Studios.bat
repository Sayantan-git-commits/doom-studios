@echo off
title Doom Studios
cd /d "%~dp0"
where python >nul 2>nul || (echo Python is needed. & pause & exit /b 1)
echo Doom Studios: http://127.0.0.1:8770/    Close this window to stop it.
start "" /min cmd /c "timeout /t 6 /nobreak >nul & start http://127.0.0.1:8770/"
python -X utf8 studio_server.py
pause
