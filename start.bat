@echo off
rem Local run: http://localhost:8784/
cd /d "%~dp0"
python -m http.server 8784
