@echo off
title Instalador - Acompanhamento de Processos
if not exist "%~dp0instalador\instalar.ps1" (
  echo.
  echo ERRO: descompacte o arquivo .zip antes de executar o instalador.
  echo Clique com o botao direito no .zip, escolha "Extrair tudo" e rode o INSTALAR-WINDOWS.bat da pasta extraida.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1"
if errorlevel 1 pause
