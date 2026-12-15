@echo off
setlocal
REM Starts the experiment server on THIS computer and opens the start page in the browser.
REM The other lab computer opens the address printed in this window ("other computer: ...").
REM Close this window to stop the server. Not needed on the real server (do not upload).
cd /d "%~dp0"
REM Check the server's own imports without binding a port or opening a browser.
REM Only a zero exit code counts as success, including for Windows loader errors.
set "PYTHON_ARGS="
py -3 -B local_server.py --help >nul 2>nul && (
    set "PYTHON_EXE=py"
    set "PYTHON_ARGS=-3"
    goto :start_server
)
REM Prefer a normal PATH installation. Defer the possible Windows Store alias
REM until after the system-wide Python bundled with LibreOffice, if installed.
for %%P in (python.exe) do set "PATH_PYTHON=%%~$PATH:P"
set "STORE_PYTHON="
if /i "%PATH_PYTHON%"=="%LOCALAPPDATA%\Microsoft\WindowsApps\python.exe" (
    set "STORE_PYTHON=%PATH_PYTHON%"
    set "PATH_PYTHON="
)
for %%P in ("%PATH_PYTHON%" "%ProgramFiles%\LibreOffice\program\python.exe" "%STORE_PYTHON%") do (
    if not "%%~P"=="" if exist "%%~P" (
        "%%~P" -B local_server.py --help >nul 2>nul && (
            set "PYTHON_EXE=%%~P"
            goto :start_server
        )
    )
)
REM uv-managed Python is not necessarily on PATH. Check its default Windows location.
for /d %%D in ("%APPDATA%\uv\python\cpython-3.*-windows-x86_64-none") do (
    if exist "%%~fD\python.exe" (
        "%%~fD\python.exe" -B local_server.py --help >nul 2>nul && (
            set "PYTHON_EXE=%%~fD\python.exe"
            goto :start_server
        )
    )
)
echo No Python 3 interpreter could load local_server.py.
echo Check that the server file is present and Python is allowed to run on this computer.
pause
exit /b 1

:start_server
REM The server opens the browser only after it has successfully bound to the port.
echo Starting the experiment with "%PYTHON_EXE%" %PYTHON_ARGS%
"%PYTHON_EXE%" %PYTHON_ARGS% -B local_server.py 8000 --open
set "SERVER_EXIT=%ERRORLEVEL%"
echo.
if not "%SERVER_EXIT%"=="0" echo The server could not run. Please check the error above.
pause
exit /b %SERVER_EXIT%
