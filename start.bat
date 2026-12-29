@echo off
cd /d "%~dp0"
set PYTHON_EXE=C:\Users\gagia\AppData\Local\Programs\Python\Python312\python.exe
if not exist "%PYTHON_EXE%" set PYTHON_EXE=python
echo Starting Gloss Harbor Detail Co. Weekend Booking System...
start "" http://127.0.0.1:8080/
"%PYTHON_EXE%" app.py
pause
