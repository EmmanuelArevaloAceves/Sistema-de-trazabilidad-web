@echo off
cd /d "%~dp0backend"
echo Instalando dependencias si hacen falta...
if not exist node_modules npm install
echo Iniciando backend en http://127.0.0.1:3000
npm run dev
pause
