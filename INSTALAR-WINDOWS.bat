@echo off
title Instalador - Acompanhamento de Processos
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1"
if errorlevel 1 pause
