@echo off
rem Wrapper di verifica compatto per Windows (stesso schema di avvia.cmd).
rem Uso: scripts\verifica.cmd [backend | frontend | static | tutto]
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0verifica.ps1" %*
