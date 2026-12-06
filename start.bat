@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Spoustim AI Sensitivity, Zoom ^& FOV Finder na http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
py server.py 8765
pause
