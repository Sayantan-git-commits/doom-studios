@echo off
setlocal
cd /d "%~dp0"
title Doom Studios on Oracle
echo.
echo   Doom Studios on your Oracle server
echo   1 = put it there, or update it
echo   2 = bring a backup to this laptop
echo.
set /p WHAT="Choose 1 or 2: "
set /p IP="Public IP of the server: "
set /p KEY="Path of the private key file (drag it here): "
set KEY=%KEY:"=%
if not exist "%KEY%" (echo The key file was not found.& pause& exit /b 1)
set TO=ubuntu@%IP%
if "%WHAT%"=="2" goto backup

echo.& echo Sending the Studio (only what is committed in git)...
git archive --format=tar.gz -o "%TEMP%\doom-studio.tar.gz" HEAD || (pause& exit /b 1)
scp -i "%KEY%" "%TEMP%\doom-studio.tar.gz" %TO%:doom-studio.tar.gz || (echo The server did not accept the connection.& pause& exit /b 1)
del "%TEMP%\doom-studio.tar.gz"
ssh -t -i "%KEY%" %TO% "mkdir -p doom-new && tar xzf doom-studio.tar.gz -C doom-new && rm doom-studio.tar.gz && if [ -f doom/deploy/.env ]; then mv doom/deploy/.env doom-new/deploy/.env; fi && rm -rf doom-old && if [ -d doom ]; then mv doom doom-old; fi && mv doom-new doom && bash doom/deploy/setup.sh"
pause
exit /b

:backup
ssh -t -i "%KEY%" %TO% "sudo bash doom/deploy/backup.sh && sudo sh -c 'cp $(ls -1t /var/backups/doom/doom-*.tar.gz | head -1) /home/ubuntu/doom-backup.tar.gz && chown ubuntu /home/ubuntu/doom-backup.tar.gz'" || (pause& exit /b 1)
if not exist "%USERPROFILE%\Documents\Doom backups" mkdir "%USERPROFILE%\Documents\Doom backups"
scp -i "%KEY%" %TO%:doom-backup.tar.gz "%USERPROFILE%\Documents\Doom backups\doom-%DATE:/=-%.tar.gz" && ssh -i "%KEY%" %TO% "rm doom-backup.tar.gz"
echo Saved in Documents\Doom backups
pause
